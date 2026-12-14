import clsx from 'clsx'
import { format } from 'date-fns'
import { ArrowUpRight, BookOpen, Eye, EyeOff, Plus, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import TopBar from '../components/TopBar'
import { Avatar, Badge, Button, Dialog, Field, Input, Spinner } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { ago, colorFor, displayName, money } from '../lib/format'
import { errorMessage, supabase } from '../lib/supabase'
import type { BookSummary, Profile, TxnLog } from '../lib/types'

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY', 'NPR', 'LKR', 'BDT']

type HomeBook = BookSummary & { entry_count: number; month_in: number; month_out: number; members: Profile[] }
type FeedItem = TxnLog & { book: { name: string; currency: string } | null }

const MASK = '••••••'

function greeting() {
  const h = new Date().getHours()
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export default function BooksPage() {
  const { profile, session } = useAuth()
  const me = session?.user.id
  const [books, setBooks] = useState<HomeBook[] | null>(null)
  const [feed, setFeed] = useState<FeedItem[] | null>(null)
  const [extraPeople, setExtraPeople] = useState<Map<string, Profile>>(new Map())
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    // GET so the service worker can keep a copy for offline use
    const { data, error } = await supabase.rpc('list_my_books', undefined, { get: true })
    if (error && navigator.onLine) toast.error(errorMessage(error))
    if (error && !navigator.onLine) return setBooks((b) => b ?? [])
    setBooks((data as HomeBook[]) ?? [])
  }, [])

  const loadFeed = useCallback(async () => {
    const { data } = await supabase
      .from('transaction_logs')
      .select('*, book:books(name,currency)')
      .order('created_at', { ascending: false })
      .limit(12)
    setFeed((data as FeedItem[]) ?? [])
  }, [])

  useEffect(() => {
    load()
    loadFeed()
    const ch = supabase
      .channel('home')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'book_members' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'books' }, load)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transaction_logs' }, loadFeed)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [load, loadFeed])

  // Everyone I share a book with (names for the activity feed)
  const people = useMemo(() => {
    const m = new Map<string, Profile>(extraPeople)
    books?.forEach((b) => b.members.forEach((p) => m.set(p.id, p)))
    return m
  }, [books, extraPeople])

  useEffect(() => {
    const missing = [...new Set((feed ?? []).map((f) => f.actor_id).filter((id): id is string => !!id && !people.has(id)))]
    if (!missing.length) return
    supabase.from('profiles').select('id,email,full_name').in('id', missing).then(({ data }) => {
      if (data?.length) setExtraPeople((prev) => { const n = new Map(prev); (data as Profile[]).forEach((p) => n.set(p.id, p)); return n })
    })
  }, [feed, people])

  const allShown = !!books?.length && books.every((b) => revealed.has(b.id))
  const toggle = (id: string) => setRevealed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggleAll = () => setRevealed(allShown ? new Set() : new Set(books?.map((b) => b.id)))

  const stats = useMemo(() => {
    if (!books) return null
    const coMembers = new Set<string>()
    let entries = 0
    books.forEach((b) => { entries += b.entry_count; b.members.forEach((p) => p.id !== me && coMembers.add(p.id)) })
    const sharedWith = Math.max(coMembers.size, 0)
    return { books: books.length, entries, sharedWith }
  }, [books, me])

  return (
    <div className="min-h-dvh">
      <TopBar />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl bg-zinc-900 px-6 py-7 text-white sm:px-8 sm:py-9">
          <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-lime-400/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-28 left-1/3 size-64 rounded-full bg-emerald-500/10 blur-3xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-sm text-white/50">{format(new Date(), 'EEEE, d MMMM')}</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                {greeting()}, {displayName(profile).split(' ')[0]}
              </h1>
              {stats && stats.books > 0 && (
                <div className="mt-5 flex flex-wrap gap-2 text-sm">
                  <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/10"><b className="font-semibold">{stats.books}</b> <span className="text-white/60">book{stats.books === 1 ? '' : 's'}</span></span>
                  <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/10"><b className="font-semibold">{stats.entries}</b> <span className="text-white/60">entries</span></span>
                  <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/10">
                    {stats.sharedWith ? <><b className="font-semibold">{stats.sharedWith}</b> <span className="text-white/60">{stats.sharedWith === 1 ? 'person' : 'people'} sharing with you</span></> : <span className="text-white/60">Not shared yet</span>}
                  </span>
                </div>
              )}
            </div>
            <div className="flex gap-2">
              {!!books?.length && (
                <button onClick={toggleAll} className="inline-flex h-10 items-center gap-2 rounded-xl bg-white/10 px-3.5 text-sm font-medium ring-1 ring-white/15 transition hover:bg-white/15">
                  {allShown ? <EyeOff size={16} /> : <Eye size={16} />} {allShown ? 'Hide amounts' : 'Show amounts'}
                </button>
              )}
              <button onClick={() => setCreating(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-lime-300 px-4 text-sm font-semibold text-zinc-900 transition hover:bg-lime-200">
                <Plus size={16} /> New book
              </button>
            </div>
          </div>
        </section>

        {!books ? (
          <div className="grid place-items-center py-24"><Spinner /></div>
        ) : books.length === 0 ? (
          <div className="anim-pop mx-auto mt-10 max-w-md rounded-3xl border border-dashed border-zinc-300 bg-white px-8 py-12 text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-lime-100 text-lime-700"><BookOpen /></div>
            <h2 className="mt-5 text-lg font-semibold">Create your first book</h2>
            <p className="mt-1 text-sm text-zinc-500">A book is a shared ledger — for your home, a trip, a project or a shop.</p>
            <Button variant="primary" className="mt-6" onClick={() => setCreating(true)}><Plus size={16} /> New book</Button>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <section>
              <h2 className="mb-3 text-sm font-medium text-zinc-500">Your books</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {books.map((b, i) => (
                  <BookCard key={b.id} b={b} me={me} index={i} shown={revealed.has(b.id)} onToggle={() => toggle(b.id)} />
                ))}
                <button
                  onClick={() => setCreating(true)}
                  className="grid min-h-44 place-items-center rounded-2xl border border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-zinc-400 hover:bg-white hover:text-zinc-900"
                >
                  <span className="inline-flex items-center gap-2"><Plus size={16} /> New book</span>
                </button>
              </div>
            </section>

            <aside>
              <h2 className="mb-3 text-sm font-medium text-zinc-500">Recent activity</h2>
              <div className="rounded-2xl bg-white p-2 ring-1 ring-zinc-200/80">
                {!feed ? (
                  <div className="grid place-items-center py-10"><Spinner /></div>
                ) : feed.length === 0 ? (
                  <div className="px-4 py-10 text-center">
                    <Sparkles className="mx-auto text-zinc-300" />
                    <p className="mt-2 text-sm text-zinc-500">Changes from all your books will show up here.</p>
                  </div>
                ) : (
                  <ul>
                    {feed.map((f) => <FeedRow key={f.id} f={f} actor={people.get(f.actor_id ?? '')} me={me} shown={revealed.has(f.book_id)} />)}
                  </ul>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>
      <CreateBookDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}

function BookCard({ b, me, index, shown, onToggle }: { b: HomeBook; me?: string; index: number; shown: boolean; onToggle: () => void }) {
  const tin = Number(b.total_in), tout = Number(b.total_out), bal = tin - tout
  const color = colorFor(b.id)
  const others = b.members.filter((p) => p.id !== me)
  const amount = (v: number) => (shown ? money(v, b.currency) : MASK)
  return (
    <Link
      to={`/books/${b.id}`}
      className="anim-pop group relative flex flex-col overflow-hidden rounded-2xl bg-white p-4 ring-1 ring-zinc-200/80 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-zinc-200/60"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <span className="pointer-events-none absolute -top-10 -right-10 size-28 rounded-full opacity-[.12] blur-2xl" style={{ background: color }} />
      <div className="relative flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl text-base font-semibold" style={{ background: color + '1f', color }}>
          {b.name.trim()[0]?.toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-semibold">{b.name}</h3>
            {b.role !== 'owner' && <Badge>{b.role}</Badge>}
          </div>
          <p className="text-xs text-zinc-500">
            {b.entry_count} {b.entry_count === 1 ? 'entry' : 'entries'}{b.last_activity && <> · {ago(b.last_activity)}</>}
          </p>
        </div>
        <ArrowUpRight size={16} className="text-zinc-300 transition group-hover:text-zinc-900" />
      </div>

      <div className="relative mt-5 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-zinc-500">Balance</div>
          <div className={clsx('num truncate text-2xl font-semibold', !shown ? 'text-zinc-300' : bal < 0 ? 'text-rose-600' : 'text-zinc-900')}>{amount(bal)}</div>
        </div>
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle() }}
          aria-label={shown ? 'Hide amounts' : 'Show amounts'}
          title={shown ? 'Hide amounts' : 'Show amounts'}
          className="grid size-9 shrink-0 place-items-center rounded-xl text-zinc-400 ring-1 ring-zinc-200 transition hover:bg-zinc-50 hover:text-zinc-900"
        >
          {shown ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      <div className="relative mt-2 flex gap-4 text-xs">
        <span className="num text-emerald-600"><span className="text-zinc-400">In </span>{amount(tin)}</span>
        <span className="num text-rose-600"><span className="text-zinc-400">Out </span>{amount(tout)}</span>
      </div>

      <div className="relative mt-4 flex items-center justify-between border-t border-zinc-100 pt-3">
        <span className="flex -space-x-1.5">
          {b.members.slice(0, 4).map((p) => <Avatar key={p.id} profile={p} size={22} ring />)}
        </span>
        <span className="text-xs text-zinc-400">
          {others.length === 0 ? 'Only you' : b.member_count === 2 ? `With ${displayName(others[0]).split(' ')[0]}` : `${b.member_count} members`}
        </span>
      </div>
    </Link>
  )
}

function FeedRow({ f, actor, me, shown }: { f: FeedItem; actor?: Profile; me?: string; shown: boolean }) {
  const s = f.snapshot
  const who = f.actor_id === me ? 'You' : actor ? displayName(actor).split(' ')[0] : 'Someone'
  const verb = { created: 'added', updated: 'edited', deleted: 'deleted' }[f.action]
  const what = s.description || s.party || (s.type === 'in' ? 'cash in' : 'cash out')
  return (
    <li>
      <Link to={`/books/${f.book_id}`} className="flex items-start gap-3 rounded-xl px-2.5 py-2.5 transition hover:bg-zinc-50">
        <Avatar profile={actor ?? { id: f.actor_id ?? '', email: '?', full_name: who }} size={28} />
        <div className="min-w-0 flex-1 text-sm">
          <p className="truncate text-zinc-600">
            <span className="font-medium text-zinc-900">{who}</span> <span className={clsx(f.action === 'deleted' && 'text-rose-600')}>{verb}</span> {what}
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
            <span className="truncate rounded bg-zinc-100 px-1.5 text-zinc-500">{f.book?.name ?? 'Book'}</span>
            <span className="shrink-0">· {ago(f.created_at)}</span>
          </p>
        </div>
        <span className={clsx('num shrink-0 pt-0.5 text-sm font-medium', !shown ? 'text-zinc-300' : s.type === 'in' ? 'text-emerald-600' : 'text-rose-600')}>
          {shown ? (s.type === 'in' ? '+' : '−') + money(Number(s.amount ?? 0), f.book?.currency) : MASK}
        </span>
      </Link>
    </li>
  )
}

function CreateBookDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [busy, setBusy] = useState(false)
  async function create(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { data, error } = await supabase.rpc('create_book', { p_name: name, p_currency: currency })
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    setName('')
    onClose()
    nav(`/books/${(data as { id: string }).id}`)
  }
  return (
    <Dialog open={open} onClose={onClose} title="New book" description="You can invite people after creating it.">
      <form onSubmit={create} className="space-y-4">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Household, Goa trip, Shop" required maxLength={80} autoFocus />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {['Household', 'Personal', 'Trip', 'Business', 'Office'].map((s) => (
            <button type="button" key={s} onClick={() => setName(s)} className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-600 hover:bg-zinc-200">{s}</button>
          ))}
        </div>
        <Field label="Currency">
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11 w-full rounded-xl bg-white px-3 ring-1 ring-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900">
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Button variant="primary" size="lg" className="w-full" loading={busy}>Create book</Button>
      </form>
    </Dialog>
  )
}
