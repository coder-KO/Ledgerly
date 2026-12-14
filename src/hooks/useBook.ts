import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { displayName, money } from '../lib/format'
import { errorMessage, supabase } from '../lib/supabase'
import type { Book, Invite, Label, Member, Profile, Role, Transaction } from '../lib/types'
import { useAuth } from './useAuth'

const num = (t: Transaction): Transaction => ({ ...t, amount: Number(t.amount) })

/** Everything a book screen needs, kept live with Supabase Realtime. */
export function useBook(bookId: string) {
  const { session } = useAuth()
  const me = session?.user.id
  const [book, setBook] = useState<Book | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [txns, setTxns] = useState<Transaction[]>([])
  const [labels, setLabels] = useState<Label[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading')
  const [online, setOnline] = useState<Set<string>>(new Set())
  const [live, setLive] = useState(false)
  const [flash, setFlash] = useState<Set<string>>(new Set())
  const membersRef = useRef<Member[]>([])
  membersRef.current = members
  const currencyRef = useRef('INR')
  currencyRef.current = book?.currency ?? 'INR'

  const myRole: Role | null = members.find((m) => m.user_id === me)?.role ?? null

  const loadMembers = useCallback(async () => {
    const { data } = await supabase
      .from('book_members')
      .select('book_id,user_id,role,created_at,profile:profiles(id,email,full_name)')
      .eq('book_id', bookId)
      .order('created_at')
    setMembers((data as unknown as Member[]) ?? [])
    const inv = await supabase.from('book_invites').select('*').eq('book_id', bookId).order('created_at')
    setInvites((inv.data as Invite[]) ?? [])
  }, [bookId])

  const loadTxns = useCallback(async () => {
    const all: Transaction[] = []
    const page = 1000
    for (let from = 0; ; from += page) {
      const { data, error } = await supabase
        .from('transactions')
        .select('*')
        .eq('book_id', bookId)
        .order('txn_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, from + page - 1)
      if (error) { toast.error(errorMessage(error)); break }
      all.push(...(data as Transaction[]).map(num))
      if (!data || data.length < page) break
    }
    setTxns(all)
  }, [bookId])

  const loadLabels = useCallback(async () => {
    const { data } = await supabase.from('book_labels').select('*').eq('book_id', bookId)
    setLabels((data as Label[]) ?? [])
  }, [bookId])

  const loadBook = useCallback(async () => {
    const { data } = await supabase.from('books').select('*').eq('id', bookId).maybeSingle()
    setBook(data as Book | null)
    return data
  }, [bookId])

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    Promise.all([loadBook(), loadMembers(), loadTxns(), loadLabels()]).then(([b]) => {
      if (!cancelled) setStatus(b ? 'ready' : 'missing')
    })
    return () => { cancelled = true }
  }, [loadBook, loadMembers, loadTxns, loadLabels])

  const markFlash = (id: string) => {
    setFlash((s) => new Set(s).add(id))
    setTimeout(() => setFlash((s) => { const n = new Set(s); n.delete(id); return n }), 1700)
  }

  // Realtime: transactions, membership, book settings + presence
  useEffect(() => {
    if (!me) return
    const nameOf = (uid: string | null) =>
      displayName(membersRef.current.find((m) => m.user_id === uid)?.profile)

    const ch = supabase.channel(`book:${bookId}`, { config: { presence: { key: me } } })
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'transactions', filter: `book_id=eq.${bookId}` }, (p) => {
      if (p.eventType === 'DELETE') {
        const id = (p.old as { id: string }).id
        setTxns((list) => list.filter((t) => t.id !== id))
        return
      }
      const row = num(p.new as Transaction)
      setTxns((list) => {
        const i = list.findIndex((t) => t.id === row.id)
        if (i === -1) return [row, ...list]
        const next = list.slice()
        next[i] = row
        return next
      })
      markFlash(row.id)
      const actor = p.eventType === 'INSERT' ? row.created_by : row.updated_by
      if (actor && actor !== me) {
        const verb = p.eventType === 'INSERT' ? 'added' : 'updated'
        toast(`${nameOf(actor)} ${verb} ${row.type === 'in' ? 'cash in' : 'cash out'}`, {
          description: `${row.description ?? row.party ?? 'Transaction'} · ${money(row.amount, currencyRef.current)}`,
        })
      }
    })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'book_members', filter: `book_id=eq.${bookId}` }, () => loadMembers())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'book_labels', filter: `book_id=eq.${bookId}` }, () => loadLabels())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'books', filter: `id=eq.${bookId}` }, (p) => setBook(p.new as Book))
      .on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(ch.presenceState()))))
      .subscribe(async (s) => {
        setLive(s === 'SUBSCRIBED')
        if (s === 'SUBSCRIBED') await ch.track({ at: Date.now() })
      })

    // Catch up on anything missed while the tab slept or the socket dropped.
    const onVisible = () => { if (document.visibilityState === 'visible') { loadTxns(); loadLabels() } }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(ch)
    }
  }, [bookId, me, loadMembers, loadTxns, loadLabels])

  const profiles = useMemo(() => {
    const m = new Map<string, Profile>()
    members.forEach((x) => x.profile && m.set(x.user_id, x.profile))
    return m
  }, [members])

  /** Apply a local change immediately (realtime will confirm it). */
  const upsertLocal = useCallback((row: Transaction) => {
    const r = num(row)
    setTxns((list) => {
      const i = list.findIndex((t) => t.id === r.id)
      if (i === -1) return [r, ...list]
      const next = list.slice()
      next[i] = r
      return next
    })
    markFlash(r.id)
  }, [])
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })
  const parties = useMemo(() => labels.filter((l) => l.kind === 'party').map((l) => l.name).sort(byName), [labels])
  const categories = useMemo(() => labels.filter((l) => l.kind === 'category').map((l) => l.name).sort(byName), [labels])

  const removeLocal = useCallback((id: string) => setTxns((l) => l.filter((t) => t.id !== id)), [])

  return {
    book, setBook, members, invites, txns, labels, parties, categories, reloadLabels: loadLabels, status, myRole, me, online, live, flash, profiles,
    reloadMembers: loadMembers, upsertLocal, removeLocal,
    canEdit: myRole === 'owner' || myRole === 'editor',
    isOwner: myRole === 'owner',
  }
}

export type BookState = ReturnType<typeof useBook>
