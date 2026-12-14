import clsx from 'clsx'
import { format } from 'date-fns'
import { BookOpen, Eye, EyeOff, Plus, Search, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import TopBar from '../components/TopBar'
import { Avatar, Badge, Button, Dialog, Field, Input, Spinner } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { ago, colorFor, dayLabel, displayName, money, moneyShort } from '../lib/format'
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
  const [showTotals, setShowTotals] = useState(false)
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    // GET so the service worker can keep a copy for offline use
    const { data, error } = await supabase.rpc('list_my_books', undefined, { get: true })
    if (error && navigator.onLine) toast.error(errorMessage(error))
    if (error && !navigator.onLine) return setBooks((b) => b ?? [])
    setBooks(((data as HomeBook[]) ?? []).map((b) => ({ ...b, total_in: Number(b.total_in), total_out: Number(b.total_out), month_in: Number(b.month_in), month_out: Number(b.month_out) })))
  }, [])

  const loadFeed = useCallback(async () => {
    const { data } = await supabase
      .from('transaction_logs')
      .select('*, book:books(name,currency)')
      .order('created_at', { ascending: false })
      .limit(15)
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

  const toggle = (id: string) => setRevealed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggleAll = () => {
    const next = !showTotals
    setShowTotals(next)
    setRevealed(next ? new Set(books?.map((b) => b.id)) : new Set())
  }

  // Totals in the currency most of my books use; others are noted, not converted.
  const overview = useMemo(() => {
    if (!books?.length) return null
    const count = new Map<string, number>()
    books.forEach((b) => count.set(b.currency, (count.get(b.currency) ?? 0) + 1))
    const currency = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0]
    const mine = books.filter((b) => b.currency === currency)
    const sum = (f: (b: HomeBook) => number) => mine.reduce((s, b) => s + f(b), 0)
    const co = new Set<string>()
    books.forEach((b) => b.members.forEach((p) => p.id !== me && co.add(p.id)))
    return {
      currency,
      others: books.length - mine.length,
      net: sum((b) => b.total_in - b.total_out),
      monthIn: sum((b) => b.month_in),
      monthOut: sum((b) => b.month_out),
      entries: books.reduce((s, b) => s + b.entry_count, 0),
      people: co.size,
    }
  }, [books, me])

  const visibleBooks = useMemo(
    () => (books ?? []).filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase())),
    [books, q],
  )

  return (
    <div className="min-h-dvh">
      <TopBar />
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-zinc-400 uppercase">{format(new Date(), 'EEEE, d MMMM')}</p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{greeting()}, {displayName(profile).split(' ')[0]}</h1>
          </div>
          <div className="flex gap-2">
            {!!books?.length && (
              <Button size="sm" className="h-9" onClick={toggleAll}>
                {showTotals ? <EyeOff size={15} /> : <Eye size={15} />} {showTotals ? 'Hide amounts' : 'Show amounts'}
              </Button>
            )}
            <Button variant="primary" size="sm" className="h-9" onClick={() => setCreating(true)}><Plus size={15} /> New book</Button>
          </div>
        </div>

        {/* Overview */}
        {overview && (
          <section className="mt-5 grid grid-cols-2 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200/80 lg:grid-cols-4">
            <Kpi label={`Net balance · ${overview.currency}`} hint={overview.others ? `excl. ${overview.others} book${overview.others === 1 ? '' : 's'} in other currencies` : `across ${books!.length} book${books!.length === 1 ? '' : 's'}`}>
              <span className={clsx(!showTotals ? 'text-zinc-300' : overview.net < 0 ? 'text-rose-600' : 'text-zinc-900')}>
                {showTotals ? money(overview.net, overview.currency) : MASK}
              </span>
            </Kpi>
            <Kpi label="In this month" hint={format(new Date(), 'MMMM')} className="border-l border-zinc-100">
              <span className={showTotals ? 'text-emerald-600' : 'text-zinc-300'}>{showTotals ? money(overview.monthIn, overview.currency) : MASK}</span>
            </Kpi>
            <Kpi label="Out this month" hint={<FlowBar tin={overview.monthIn} tout={overview.monthOut} shown={showTotals} />} className="border-t border-zinc-100 lg:border-t-0 lg:border-l">
              <span className={showTotals ? 'text-rose-600' : 'text-zinc-300'}>{showTotals ? money(overview.monthOut, overview.currency) : MASK}</span>
            </Kpi>
            <Kpi label="Activity" hint={overview.people ? `shared with ${overview.people} ${overview.people === 1 ? 'person' : 'people'}` : 'not shared yet'} className="border-t border-l border-zinc-100 lg:border-t-0">
              {overview.entries} <span className="text-sm font-normal text-zinc-400">entries</span>
            </Kpi>
          </section>
        )}

        {!books ? (
          <div className="grid place-items-center py-24"><Spinner /></div>
        ) : books.length === 0 ? (
          <div className="anim-pop mx-auto mt-10 max-w-md rounded-2xl border border-dashed border-zinc-300 bg-white px-8 py-12 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-xl bg-lime-100 text-lime-700"><BookOpen size={22} /></div>
            <h2 className="mt-4 text-lg font-semibold">Create your first book</h2>
            <p className="mt-1 text-sm text-zinc-500">A book is a shared ledger — for your home, a trip, a project or a shop.</p>
            <Button variant="primary" className="mt-5" onClick={() => setCreating(true)}><Plus size={16} /> New book</Button>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <section>
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Books <span className="font-normal text-zinc-400">{books.length}</span></h2>
                {books.length > 6 && (
                  <div className="relative w-48">
                    <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-zinc-400" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a book" className="h-8 w-full rounded-lg bg-white pr-2 pl-8 text-sm ring-1 ring-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900" />
                  </div>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visibleBooks.map((b, i) => (
                  <BookCard key={b.id} b={b} me={me} index={i} shown={revealed.has(b.id)} onToggle={() => toggle(b.id)} />
                ))}
                {!q && (
                  <button
                    onClick={() => setCreating(true)}
                    className="flex min-h-[118px] items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-zinc-400 hover:bg-white hover:text-zinc-900"
                  >
                    <Plus size={16} /> New book
                  </button>
                )}
              </div>
              {q && !visibleBooks.length && <p className="py-8 text-center text-sm text-zinc-400">No books match “{q}”.</p>}
            </section>

            <aside className="xl:sticky xl:top-20 xl:self-start">
              <h2 className="mb-2.5 text-sm font-semibold">Recent activity</h2>
              <div className="rounded-2xl bg-white ring-1 ring-zinc-200/80">
                {!feed ? (
                  <div className="grid place-items-center py-10"><Spinner /></div>
                ) : feed.length === 0 ? (
                  <div className="px-4 py-10 text-center">
                    <Sparkles className="mx-auto text-zinc-300" size={20} />
                    <p className="mt-2 text-sm text-zinc-500">Changes from all your books show up here.</p>
                  </div>
                ) : (
                  <ActivityList feed={feed} people={people} me={me} revealed={revealed} />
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

function Kpi({ label, hint, children, className }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={clsx('min-w-0 px-4 py-3.5', className)}>
      <div className="truncate text-xs text-zinc-500">{label}</div>
      <div className="num mt-1 truncate text-xl font-semibold sm:text-[22px]">{children}</div>
      <div className="mt-1 truncate text-[11px] text-zinc-400">{hint}</div>
    </div>
  )
}

/** Thin in-vs-out bar for the month. */
function FlowBar({ tin, tout, shown }: { tin: number; tout: number; shown: boolean }) {
  const total = tin + tout
  if (!shown || !total) return <span>{shown ? 'no entries yet' : 'in vs out'}</span>
  const pct = Math.round((tin / total) * 100)
  return (
    <span className="flex items-center gap-2">
      <span className="flex h-1.5 w-24 overflow-hidden rounded-full bg-rose-500">
        <span className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </span>
      {tout > tin ? 'spending more than earning' : 'earning more than spending'}
    </span>
  )
}

function BookCard({ b, me, index, shown, onToggle }: { b: HomeBook; me?: string; index: number; shown: boolean; onToggle: () => void }) {
  const bal = b.total_in - b.total_out
  const color = colorFor(b.id)
  const others = b.members.filter((p) => p.id !== me)
  const amt = (v: number) => (shown ? money(v, b.currency) : MASK)
  return (
    <Link
      to={`/books/${b.id}`}
      className="anim-pop group relative flex flex-col gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-zinc-200/80 transition hover:shadow-md hover:shadow-zinc-200/70 hover:ring-zinc-300"
      style={{ animationDelay: `${index * 30}ms` }}
    >
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl text-sm font-semibold" style={{ background: color + '1f', color }}>
          {b.name.trim()[0]?.toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-[15px] font-semibold">{b.name}</h3>
            {b.role !== 'owner' && <Badge>{b.role}</Badge>}
          </div>
          <p className="truncate text-xs text-zinc-400">
            {b.entry_count} {b.entry_count === 1 ? 'entry' : 'entries'}{b.last_activity && <> · {ago(b.last_activity)}</>}
          </p>
        </div>
        <span className="flex shrink-0 -space-x-1.5" title={others.length ? `${b.member_count} members` : 'Only you'}>
          {b.members.slice(0, 3).map((p) => <Avatar key={p.id} profile={p} size={22} ring />)}
          {b.member_count > 3 && <span className="grid size-[22px] place-items-center rounded-full bg-zinc-100 text-[10px] font-medium ring-2 ring-white">+{b.member_count - 3}</span>}
        </span>
      </div>

      <div className="flex items-end justify-between gap-2 rounded-xl bg-zinc-50 px-3 py-2">
        <div className="min-w-0">
          <div className="text-[11px] text-zinc-400">Balance</div>
          <div className={clsx('num truncate text-lg leading-tight font-semibold', !shown ? 'text-zinc-300' : bal < 0 ? 'text-rose-600' : 'text-zinc-900')}>{amt(bal)}</div>
        </div>
        <div className="num shrink-0 text-right text-[11px] leading-4">
          <div className={shown ? 'text-emerald-600' : 'text-zinc-300'} title={shown ? money(b.total_in, b.currency) : undefined}>↑ {shown ? moneyShort(b.total_in, b.currency) : '•••'}</div>
          <div className={shown ? 'text-rose-600' : 'text-zinc-300'} title={shown ? money(b.total_out, b.currency) : undefined}>↓ {shown ? moneyShort(b.total_out, b.currency) : '•••'}</div>
        </div>
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle() }}
          aria-label={shown ? 'Hide amounts' : 'Show amounts'}
          title={shown ? 'Hide amounts' : 'Show amounts'}
          className="-mr-1 grid size-7 shrink-0 place-items-center self-center rounded-lg text-zinc-400 transition hover:bg-white hover:text-zinc-900"
        >
          {shown ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
    </Link>
  )
}

function ActivityList({ feed, people, me, revealed }: { feed: FeedItem[]; people: Map<string, Profile>; me?: string; revealed: Set<string> }) {
  const groups: { label: string; items: FeedItem[] }[] = []
  for (const f of feed) {
    const label = dayLabel(format(new Date(f.created_at), 'yyyy-MM-dd'))
    const last = groups[groups.length - 1]
    if (last?.label === label) last.items.push(f)
    else groups.push({ label, items: [f] })
  }
  return (
    <div className="py-1">
      {groups.map((g) => (
        <div key={g.label}>
          <div className="px-3.5 pt-2.5 pb-1 text-[11px] font-medium tracking-wide text-zinc-400 uppercase">{g.label}</div>
          <ul>
            {g.items.map((f) => <FeedRow key={f.id} f={f} actor={people.get(f.actor_id ?? '')} me={me} shown={revealed.has(f.book_id)} />)}
          </ul>
        </div>
      ))}
    </div>
  )
}

function FeedRow({ f, actor, me, shown }: { f: FeedItem; actor?: Profile; me?: string; shown: boolean }) {
  const s = f.snapshot
  const who = f.actor_id === me ? 'You' : actor ? displayName(actor).split(' ')[0] : 'Someone'
  const verb = { created: 'added', updated: 'edited', deleted: 'deleted' }[f.action]
  const what = s.description || s.party || (s.type === 'in' ? 'cash in' : 'cash out')
  return (
    <li>
      <Link to={`/books/${f.book_id}`} className="flex items-center gap-2.5 px-3.5 py-2 transition hover:bg-zinc-50">
        <Avatar profile={actor ?? { id: f.actor_id ?? '', email: '?', full_name: who }} size={24} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] text-zinc-600">
            <span className="font-medium text-zinc-900">{who}</span> <span className={clsx(f.action === 'deleted' && 'text-rose-600')}>{verb}</span> {what}
          </p>
          <p className="truncate text-[11px] text-zinc-400">{f.book?.name ?? 'Book'} · {ago(f.created_at)}</p>
        </div>
        <span className={clsx('num shrink-0 text-[13px] font-medium', !shown ? 'text-zinc-300' : s.type === 'in' ? 'text-emerald-600' : 'text-rose-600')}>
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
