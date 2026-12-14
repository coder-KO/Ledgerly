import clsx from 'clsx'
import { Copy, Mail, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import type { BookState } from '../hooks/useBook'
import { displayName } from '../lib/format'
import { errorMessage, supabase } from '../lib/supabase'
import type { Label, Role, TxnLog } from '../lib/types'
import { CURRENCIES } from '../pages/Books'
import { LogEntry } from './History'
import { Avatar, Badge, Button, Dialog, Field, IconButton, Input, Spinner } from './ui'

const roleHelp: Record<Role, string> = {
  owner: 'Full access, manages members',
  editor: 'Can add and edit transactions',
  viewer: 'Can only view and export',
}

export function MembersDialog({ state, open, onClose }: { state: BookState; open: boolean; onClose: () => void }) {
  const { book, members, invites, isOwner, me, online, reloadMembers } = state
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('editor')
  const [busy, setBusy] = useState(false)

  async function invite(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { data, error } = await supabase.rpc('invite_member', { p_book: book!.id, p_email: email, p_role: role })
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    if (data === 'added') toast.success(`${email} now has access`)
    else toast.success('Invite saved', { description: `${email} gets access as soon as they sign up with this email. Share the app link with them.` })
    setEmail('')
    reloadMembers()
  }

  async function call(fn: string, args: Record<string, unknown>, ok: string) {
    const { error } = await supabase.rpc(fn, args)
    if (error) return toast.error(errorMessage(error))
    toast.success(ok)
    reloadMembers()
  }

  async function cancelInvite(id: string) {
    const { error } = await supabase.from('book_invites').delete().eq('id', id)
    if (error) return toast.error(errorMessage(error))
    reloadMembers()
  }

  return (
    <Dialog open={open} onClose={onClose} title="Members" description="Everyone here sees changes live." wide>
      {isOwner && (
        <form onSubmit={invite} className="mb-6 space-y-2">
          <div className="flex gap-2">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Add by email" required className="flex-1" />
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="h-11 rounded-xl bg-white px-2 text-sm ring-1 ring-zinc-200 outline-none" aria-label="Role">
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </select>
            <Button variant="primary" className="h-11" loading={busy}>Add</Button>
          </div>
          <p className="text-xs text-zinc-400">{roleHelp[role]}. People without an account get access when they sign up.</p>
        </form>
      )}

      <ul className="divide-y divide-zinc-100">
        {members.map((m) => (
          <li key={m.user_id} className="flex items-center gap-3 py-3">
            <Avatar profile={m.profile} size={36} online={online.has(m.user_id)} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">
                {displayName(m.profile)} {m.user_id === me && <span className="font-normal text-zinc-400">(you)</span>}
              </div>
              <div className="truncate text-xs text-zinc-500">{m.profile?.email}</div>
            </div>
            {isOwner && m.user_id !== me ? (
              <>
                <select
                  value={m.role}
                  onChange={(e) => call('set_member_role', { p_book: book!.id, p_user: m.user_id, p_role: e.target.value }, 'Role updated')}
                  className="h-8 rounded-lg bg-white px-1.5 text-xs ring-1 ring-zinc-200 outline-none"
                  aria-label="Role"
                >
                  <option value="owner">Owner</option>
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  aria-label="Remove member"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                  onClick={() => confirm(`Remove ${displayName(m.profile)} from this book?`) && call('remove_member', { p_book: book!.id, p_user: m.user_id }, 'Member removed')}
                >
                  <Trash2 size={15} />
                </button>
              </>
            ) : (
              <Badge tone={m.role === 'owner' ? 'amber' : 'zinc'}>{m.role}</Badge>
            )}
          </li>
        ))}
        {invites.map((i) => (
          <li key={i.id} className="flex items-center gap-3 py-3">
            <span className="grid size-9 place-items-center rounded-full bg-zinc-100 text-zinc-400"><Mail size={16} /></span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{i.email}</div>
              <div className="text-xs text-zinc-400">Waiting for sign-up · {i.role}</div>
            </div>
            <button className="text-xs text-zinc-400 hover:text-rose-600" onClick={() => cancelInvite(i.id)}>Cancel</button>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex flex-wrap gap-2 border-t border-zinc-100 pt-4">
        <Button size="sm" onClick={() => { navigator.clipboard.writeText(location.href); toast.success('Link copied — members can open it after signing in') }}>
          <Copy size={14} /> Copy book link
        </Button>
        {!isOwner && (
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto text-rose-600 hover:bg-rose-50"
            onClick={async () => {
              if (!confirm('Leave this book? You will lose access.')) return
              const { error } = await supabase.rpc('remove_member', { p_book: book!.id, p_user: me })
              if (error) return toast.error(errorMessage(error))
              nav('/')
            }}
          >
            Leave book
          </Button>
        )}
      </div>
    </Dialog>
  )
}

export function ActivityDialog({ state, open, onClose }: { state: BookState; open: boolean; onClose: () => void }) {
  const bookId = state.book?.id
  const [logs, setLogs] = useState<TxnLog[] | null>(null)
  const [limit, setLimit] = useState(50)

  useEffect(() => {
    if (!open || !bookId) return
    let off = false
    const load = () =>
      supabase.from('transaction_logs').select('*').eq('book_id', bookId).order('created_at', { ascending: false }).limit(limit)
        .then(({ data }) => { if (!off) setLogs((data as TxnLog[]) ?? []) })
    load()
    const ch = supabase
      .channel(`activity:${bookId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transaction_logs', filter: `book_id=eq.${bookId}` }, load)
      .subscribe()
    return () => { off = true; supabase.removeChannel(ch) }
  }, [open, bookId, limit])

  return (
    <Dialog open={open} onClose={onClose} side title="Activity" description="Every add, edit and delete in this book.">
      {!logs ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : logs.length === 0 ? (
        <p className="py-10 text-center text-sm text-zinc-500">No activity yet.</p>
      ) : (
        <>
          <ol>{logs.map((l) => <LogEntry key={l.id} log={l} state={state} showSubject />)}</ol>
          {logs.length >= limit && (
            <Button variant="ghost" size="sm" className="mt-4 w-full" onClick={() => setLimit((l) => l + 50)}>Load more</Button>
          )}
        </>
      )}
    </Dialog>
  )
}

export function SettingsDialog({ state, open, onClose }: { state: BookState; open: boolean; onClose: () => void }) {
  const { book, setBook } = state
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open && book) { setName(book.name); setCurrency(book.currency) } }, [open, book])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { data, error } = await supabase.from('books').update({ name: name.trim(), currency }).eq('id', book!.id).select().single()
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    setBook(data)
    toast.success('Book updated')
    onClose()
  }

  async function destroy() {
    const typed = prompt(`This permanently deletes "${book!.name}" and all its transactions for everyone. Type the book name to confirm.`)
    if (typed?.trim() !== book!.name) return typed != null && toast.error('Name did not match')
    const { error } = await supabase.from('books').delete().eq('id', book!.id)
    if (error) return toast.error(errorMessage(error))
    toast.success('Book deleted')
    nav('/')
  }

  return (
    <Dialog open={open} onClose={onClose} title="Book settings">
      <form onSubmit={save} className="space-y-4">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></Field>
        <Field label="Currency">
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11 w-full rounded-xl bg-white px-3 ring-1 ring-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900">
            {[...new Set([currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Button variant="primary" className="w-full" loading={busy}>Save</Button>
      </form>
      <div className="mt-8 rounded-2xl bg-rose-50/60 p-4 ring-1 ring-rose-100">
        <div className="text-sm font-medium text-rose-700">Delete book</div>
        <p className="mt-1 text-xs text-rose-600/80">Removes the book, its transactions and history for all members. This can't be undone.</p>
        <Button size="sm" variant="danger" className="mt-3" onClick={destroy}><Trash2 size={14} /> Delete book</Button>
      </div>
    </Dialog>
  )
}

export function LabelsDialog({ state, open, onClose }: { state: BookState; open: boolean; onClose: () => void }) {
  const { book, labels, txns, canEdit, reloadLabels } = state
  const [kind, setKind] = useState<Label['kind']>('category')
  const [name, setName] = useState('')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const noun = kind === 'party' ? 'party' : 'category'

  const uses = useMemo(() => {
    const m = new Map<string, number>()
    for (const t of txns) {
      const v = (kind === 'party' ? t.party : t.category)?.toLowerCase()
      if (v) m.set(v, (m.get(v) ?? 0) + 1)
    }
    return m
  }, [txns, kind])

  const list = labels
    .filter((l) => l.kind === kind && l.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    setBusy(true)
    const { error } = await supabase.from('book_labels').insert({ book_id: book!.id, kind, name: n })
    setBusy(false)
    if (error) return toast.error(error.code === '23505' ? `"${n}" already exists` : errorMessage(error))
    setName('')
    reloadLabels()
  }

  async function rename() {
    if (!editing) return
    const { error } = await supabase.rpc('rename_label', { p_id: editing.id, p_name: editing.name })
    if (error) return toast.error(errorMessage(error))
    setEditing(null)
    reloadLabels()
    toast.success('Renamed')
  }

  async function remove(l: Label) {
    const n = uses.get(l.name.toLowerCase()) ?? 0
    const msg = n ? `Delete "${l.name}"? It will be removed from ${n} transaction${n === 1 ? '' : 's'} (recorded in their history).` : `Delete "${l.name}"?`
    if (!confirm(msg)) return
    const { error } = await supabase.rpc('delete_label', { p_id: l.id })
    if (error) return toast.error(errorMessage(error))
    reloadLabels()
  }

  return (
    <Dialog open={open} onClose={onClose} side title="Parties & categories" description="Shared by everyone in this book.">
      <div className="mb-4 grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-sm">
        {(['category', 'party'] as const).map((k) => (
          <button key={k} onClick={() => { setKind(k); setEditing(null); setQ('') }} className={clsx('rounded-lg py-1.5 font-medium transition', kind === k ? 'bg-white shadow-sm' : 'text-zinc-500')}>
            {k === 'category' ? 'Categories' : 'Parties'} <span className="text-zinc-400">{labels.filter((l) => l.kind === k).length}</span>
          </button>
        ))}
      </div>

      {canEdit && (
        <form onSubmit={add} className="mb-3 flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'party' ? 'New party, e.g. Fresh Mart' : 'New category, e.g. Groceries'} maxLength={120} className="h-10" />
          <Button variant="primary" className="h-10" loading={busy}><Plus size={15} /> Add</Button>
        </form>
      )}
      {labels.filter((l) => l.kind === kind).length > 8 && (
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${kind === 'party' ? 'parties' : 'categories'}`} className="mb-2 h-9 text-sm" />
      )}

      {list.length === 0 ? (
        <p className="py-10 text-center text-sm text-zinc-400">
          {q ? 'No matches.' : `No ${kind === 'party' ? 'parties' : 'categories'} yet.${canEdit ? ' Add one above, or just type a new name when adding a transaction.' : ''}`}
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {list.map((l) => (
            <li key={l.id} className="group flex items-center gap-2 py-1.5">
              {editing?.id === l.id ? (
                <form onSubmit={(e) => { e.preventDefault(); rename() }} className="flex flex-1 gap-1.5">
                  <Input autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="h-9 text-sm" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setEditing(null))} />
                  <Button size="sm" variant="primary" className="h-9">Save</Button>
                  <Button size="sm" type="button" variant="ghost" className="h-9" onClick={() => setEditing(null)}>Cancel</Button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate py-1.5 text-sm">{l.name}</span>
                  <span className="text-xs text-zinc-400">{uses.get(l.name.toLowerCase()) ?? 0} used</span>
                  {canEdit && (
                    <span className="flex opacity-60 transition group-hover:opacity-100">
                      <IconButton label={`Rename ${noun}`} className="size-8" onClick={() => setEditing({ id: l.id, name: l.name })}><Pencil size={14} /></IconButton>
                      <IconButton label={`Delete ${noun}`} className="size-8 hover:bg-rose-50 hover:text-rose-600" onClick={() => remove(l)}><Trash2 size={14} /></IconButton>
                    </span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
