import clsx from 'clsx'
import {
  ArrowLeft, Download, FileSpreadsheet, FileText, History as HistoryIcon, Minus, MoreHorizontal, Paperclip, Plus,
  Settings, Tags, Users,
} from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ActivityDialog, LabelsDialog, MembersDialog, SettingsDialog } from '../components/BookDialogs'
import FilterBar from '../components/FilterBar'
import TopBar from '../components/TopBar'
import TransactionDialog from '../components/TransactionDialog'
import { Avatar, Button, IconButton, MenuItem, Popover, Spinner } from '../components/ui'
import { useBook } from '../hooks/useBook'
import { applyFilters, dateRangeLabel, dayLabel, displayName, ledgerSort, money } from '../lib/format'
import { emptyFilters, type Filters, type Transaction, type TxnType } from '../lib/types'

export default function BookPage() {
  const { bookId = '' } = useParams()
  const state = useBook(bookId)
  const { book, members, txns, status, canEdit, isOwner, online, flash, profiles } = state

  const storageKey = `ledgerly:filters:${bookId}`
  const [filters, setFilters] = useState<Filters>(() => {
    try { return { ...emptyFilters, ...JSON.parse(sessionStorage.getItem(storageKey) ?? '{}') } } catch { return emptyFilters }
  })
  useEffect(() => { sessionStorage.setItem(storageKey, JSON.stringify(filters)) }, [filters, storageKey])

  const [txnOpen, setTxnOpen] = useState(false)
  const [txnType, setTxnType] = useState<TxnType>('in')
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [dialog, setDialog] = useState<'members' | 'activity' | 'settings' | 'labels' | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const openNew = (t: TxnType) => { setEditing(null); setTxnType(t); setTxnOpen(true) }
  const openEdit = (t: Transaction) => { setEditing(t); setTxnOpen(true) }

  // Keyboard shortcuts: I = cash in, O = cash out, / = search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey || txnOpen || dialog) return
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus() }
      if (!canEdit) return
      if (e.key.toLowerCase() === 'i') { e.preventDefault(); openNew('in') }
      if (e.key.toLowerCase() === 'o') { e.preventDefault(); openNew('out') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canEdit, txnOpen, dialog])

  const filtered = useMemo(() => applyFilters(txns, filters), [txns, filters])

  // Running balance over the whole book (not just the filtered view), like a real cash book.
  const balances = useMemo(() => {
    const m = new Map<string, number>()
    let b = 0
    for (const t of [...txns].sort(ledgerSort)) { b += t.type === 'in' ? t.amount : -t.amount; m.set(t.id, b) }
    return m
  }, [txns])

  const totals = useMemo(() => {
    let tin = 0, tout = 0
    for (const t of filtered) t.type === 'in' ? (tin += t.amount) : (tout += t.amount)
    return { tin, tout, net: tin - tout }
  }, [filtered])

  const [shown, setShown] = useState(100)
  useEffect(() => setShown(100), [filters])
  const sorted = useMemo(() => [...filtered].sort((a, b) => -ledgerSort(a, b)), [filtered])
  const visible = useMemo(() => sorted.slice(0, shown), [sorted, shown])
  const groups = useMemo(() => {
    const g: { date: string; items: Transaction[]; net: number }[] = []
    for (const t of visible) {
      let last = g[g.length - 1]
      if (!last || last.date !== t.txn_date) g.push((last = { date: t.txn_date, items: [], net: 0 }))
      last.items.push(t)
      last.net += t.type === 'in' ? t.amount : -t.amount
    }
    return g
  }, [visible])

  const filtersOn = filters.q || filters.type || filters.categories.length || filters.parties.length || filters.preset !== 'all'

  async function doExport(kind: 'xlsx' | 'pdf') {
    if (!filtered.length) return toast.error('Nothing to export with the current filters')
    const summary = [
      filters.type && (filters.type === 'in' ? 'Cash in only' : 'Cash out only'),
      filters.categories.length && `Category: ${filters.categories.join(', ')}`,
      filters.parties.length && `Party: ${filters.parties.join(', ')}`,
      filters.q && `Search: "${filters.q}"`,
    ].filter(Boolean) as string[]
    const input = {
      bookName: book!.name, currency: book!.currency, rangeLabel: dateRangeLabel(filters), filterSummary: summary,
      rows: filtered, nameOf: (id: string | null) => (id && profiles.get(id) ? displayName(profiles.get(id)) : ''),
    }
    const p = import('../lib/export').then((m) => (kind === 'xlsx' ? m.exportExcel(input) : m.exportPdf(input)))
    toast.promise(p, { loading: 'Preparing export…', success: `${kind === 'xlsx' ? 'Excel' : 'PDF'} downloaded`, error: 'Export failed' })
  }

  if (status === 'loading') return <div className="min-h-dvh"><TopBar /><div className="grid place-items-center py-32"><Spinner /></div></div>
  if (status === 'missing' || !book)
    return (
      <div className="min-h-dvh">
        <TopBar />
        <div className="mx-auto max-w-md py-24 text-center">
          <h1 className="text-xl font-semibold">Book not found</h1>
          <p className="mt-2 text-sm text-zinc-500">It may have been deleted, or you don't have access. Ask the owner to add your email.</p>
          <Link to="/"><Button className="mt-6">Back to books</Button></Link>
        </div>
      </div>
    )


  return (
    <div className="min-h-dvh pb-24 sm:pb-10">
      <TopBar>
        <span className="text-lg leading-none font-light text-zinc-300">/</span>
        <span className="truncate text-[15px] leading-none font-medium text-zinc-700">{book.name}</span>
      </TopBar>

      <main className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 sm:pt-5">
        {/* Header: title, presence, actions */}
        <div className="flex items-center gap-2">
          <Link to="/" className="-ml-1.5 hidden rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 sm:block" aria-label="All books"><ArrowLeft size={18} /></Link>
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{book.name}</h1>
          </div>

          <button onClick={() => setDialog('members')} className="flex items-center -space-x-2 rounded-full p-0.5 transition hover:bg-zinc-100" aria-label="Members">
            {members.slice(0, 4).map((m) => <Avatar key={m.user_id} profile={m.profile} size={28} ring online={online.has(m.user_id)} />)}
            {members.length > 4 && <span className="grid size-7 place-items-center rounded-full bg-zinc-100 text-[11px] font-medium ring-2 ring-white">+{members.length - 4}</span>}
          </button>

          <Popover align="right" trigger={({ toggle }) => <Button onClick={toggle} size="sm" className="h-9"><Download size={15} /> <span className="hidden sm:inline">Export</span></Button>}>
            {(close) => (
              <>
                <p className="px-3 pt-1.5 pb-1 text-xs text-zinc-400">{filtersOn ? `${filtered.length} filtered transactions` : `All ${filtered.length} transactions`}</p>
                <MenuItem icon={<FileSpreadsheet size={16} />} onClick={() => { close(); doExport('xlsx') }}>Excel (.xlsx)</MenuItem>
                <MenuItem icon={<FileText size={16} />} onClick={() => { close(); doExport('pdf') }}>PDF report</MenuItem>
              </>
            )}
          </Popover>
          <Popover align="right" trigger={({ toggle }) => <IconButton label="More" onClick={toggle}><MoreHorizontal size={18} /></IconButton>}>
            {(close) => (
              <>
                <MenuItem icon={<Users size={16} />} onClick={() => { close(); setDialog('members') }}>Members</MenuItem>
                <MenuItem icon={<Tags size={16} />} onClick={() => { close(); setDialog('labels') }}>Parties & categories</MenuItem>
                <MenuItem icon={<HistoryIcon size={16} />} onClick={() => { close(); setDialog('activity') }}>Activity log</MenuItem>
                {isOwner && <MenuItem icon={<Settings size={16} />} onClick={() => { close(); setDialog('settings') }}>Book settings</MenuItem>}
              </>
            )}
          </Popover>
          {canEdit && (
            <div className="ml-1 hidden gap-1.5 sm:flex">
              <Button variant="in" size="sm" className="h-9" onClick={() => openNew('in')} title="Shortcut: I"><Plus size={15} /> Cash in</Button>
              <Button variant="out" size="sm" className="h-9" onClick={() => openNew('out')} title="Shortcut: O"><Minus size={15} /> Cash out</Button>
            </div>
          )}
        </div>

        {/* Summary strip */}
        <section className="mt-4 grid grid-cols-3 divide-x divide-zinc-100 rounded-2xl bg-white ring-1 ring-zinc-200/80">
          <div className="min-w-0 px-3 py-2.5 sm:px-4">
            <div className="text-[11px] text-zinc-500 sm:text-xs">{filtersOn ? 'Net (filtered)' : 'Net balance'}</div>
            <div className={clsx('num truncate text-base font-semibold sm:text-xl', totals.net < 0 ? 'text-rose-600' : 'text-zinc-900')}>{money(totals.net, book.currency)}</div>
          </div>
          <div className="min-w-0 px-3 py-2.5 sm:px-4">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 sm:text-xs"><span className="size-1.5 rounded-full bg-emerald-500" /> Cash in</div>
            <div className="num truncate text-base font-semibold text-emerald-600 sm:text-xl">{money(totals.tin, book.currency)}</div>
          </div>
          <div className="min-w-0 px-3 py-2.5 sm:px-4">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 sm:text-xs"><span className="size-1.5 rounded-full bg-rose-500" /> Cash out</div>
            <div className="num truncate text-base font-semibold text-rose-600 sm:text-xl">{money(totals.tout, book.currency)}</div>
          </div>
        </section>

        {/* Search + filters on one line */}
        <div className="mt-3 flex items-center gap-3">
          <div className="min-w-0 flex-1"><FilterBar ref={searchRef} filters={filters} setFilters={setFilters} txns={txns} parties={state.parties} categories={state.categories} /></div>
          {txns.length > 0 && (
            <span className="hidden shrink-0 text-xs text-zinc-400 md:block">{filtersOn ? `${filtered.length} of ${txns.length}` : `${txns.length} entries`}</span>
          )}
        </div>

        {/* List */}
        <section className="mt-3">
          {txns.length === 0 ? (
            <div className="anim-pop rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-12 text-center">
              <h2 className="text-lg font-semibold">No transactions yet</h2>
              <p className="mt-1 text-sm text-zinc-500">
                {canEdit ? 'Add your first entry — everyone in this book will see it instantly.' : 'Entries added by members will show up here live.'}
              </p>
              {canEdit && (
                <div className="mt-5 flex justify-center gap-2">
                  <Button variant="in" onClick={() => openNew('in')}><Plus size={16} /> Cash in</Button>
                  <Button variant="out" onClick={() => openNew('out')}><Minus size={16} /> Cash out</Button>
                </div>
              )}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl bg-white px-6 py-10 text-center ring-1 ring-zinc-200/80">
              <p className="text-zinc-500">No transactions match these filters.</p>
              <Button variant="ghost" size="sm" className="mt-3" onClick={() => setFilters(emptyFilters)}>Clear filters</Button>
            </div>
          ) : (
            <>
              {/* Desktop: dense ledger table */}
              <div className="hidden overflow-clip rounded-2xl bg-white ring-1 ring-zinc-200/80 md:block">
                <div className={clsx(TABLE_COLS, 'sticky top-16 z-10 border-b border-zinc-200 bg-zinc-50/95 px-4 py-2 text-[11px] font-medium tracking-wide text-zinc-500 uppercase backdrop-blur')}>
                  <span>Date</span><span>Details</span><span>Party</span><span>Category</span>
                  <span className="text-right">Cash in</span><span className="text-right">Cash out</span><span className="text-right">Balance</span>
                </div>
                {visible.map((t, i) => (
                  <TxnTableRow
                    key={t.id} t={t} currency={book.currency} balance={balances.get(t.id) ?? 0} flash={flash.has(t.id)}
                    by={displayName(profiles.get(t.created_by ?? ''))} newDay={i === 0 || visible[i - 1].txn_date !== t.txn_date} onClick={() => openEdit(t)}
                  />
                ))}
              </div>

              {/* Mobile: grouped by day */}
              <div className="overflow-clip rounded-2xl bg-white ring-1 ring-zinc-200/80 md:hidden">
                {groups.map((g) => (
                  <div key={g.date}>
                    <div className="sticky top-16 z-10 flex items-center justify-between border-b border-zinc-100 bg-zinc-50/95 px-3 py-1.5 text-xs font-medium text-zinc-500 backdrop-blur">
                      <span>{dayLabel(g.date)}</span>
                      <span className={clsx('num', g.net >= 0 ? 'text-emerald-600' : 'text-rose-600')}>{money(g.net, book.currency, { sign: true })}</span>
                    </div>
                    {g.items.map((t) => (
                      <TxnRow key={t.id} t={t} currency={book.currency} balance={balances.get(t.id) ?? 0} flash={flash.has(t.id)} by={displayName(profiles.get(t.created_by ?? ''))} onClick={() => openEdit(t)} />
                    ))}
                  </div>
                ))}
              </div>

              {filtered.length > shown && (
                <div className="mt-3 text-center">
                  <Button variant="ghost" size="sm" onClick={() => setShown((s) => s + 200)}>Show more ({filtered.length - shown} left)</Button>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      {/* Mobile action bar */}
      {canEdit && (
        <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2 border-t border-zinc-200/70 bg-white/90 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:hidden">
          <Button variant="in" size="lg" onClick={() => openNew('in')}><Plus size={18} /> Cash in</Button>
          <Button variant="out" size="lg" onClick={() => openNew('out')}><Minus size={18} /> Cash out</Button>
        </div>
      )}

      <TransactionDialog state={state} open={txnOpen} onClose={() => setTxnOpen(false)} initialType={txnType} editing={editing} />
      <MembersDialog state={state} open={dialog === 'members'} onClose={() => setDialog(null)} />
      <ActivityDialog state={state} open={dialog === 'activity'} onClose={() => setDialog(null)} />
      <LabelsDialog state={state} open={dialog === 'labels'} onClose={() => setDialog(null)} />
      {isOwner && <SettingsDialog state={state} open={dialog === 'settings'} onClose={() => setDialog(null)} />}
    </div>
  )
}

function TxnRow({ t, currency, balance, flash, by, onClick }: { t: Transaction; currency: string; balance: number; flash: boolean; by: string; onClick: () => void }) {
  const edited = t.updated_at !== t.created_at && new Date(t.updated_at).getTime() - new Date(t.created_at).getTime() > 1000
  const meta = [t.party, t.category].filter(Boolean)
  return (
    <button onClick={onClick} className={clsx('flex w-full items-center gap-2.5 border-b border-zinc-100 px-3 py-2.5 text-left transition last:border-0 hover:bg-zinc-50', flash && 'anim-flash')}>
      <span className={clsx('grid size-8 shrink-0 place-items-center rounded-lg', t.type === 'in' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600')}>
        {t.type === 'in' ? <Plus size={16} /> : <Minus size={16} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={clsx('truncate text-sm font-medium', !t.description && 'text-zinc-500')}>
            {t.description || t.party || (t.type === 'in' ? 'Cash in' : 'Cash out')}
          </span>
          {t.attachment_path && <Paperclip size={13} className="shrink-0 text-zinc-400" />}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-zinc-500">
          {meta.map((m, i) => (
            <span key={i} className={clsx(i === 1 || (i === 0 && !t.party) ? 'rounded-md bg-zinc-100 px-1.5 py-px text-zinc-600' : '')}>{m}</span>
          ))}
          {meta.length > 0 && <span className="text-zinc-300">·</span>}
          <span className="truncate text-zinc-400">{by}{edited && ' · edited'}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={clsx('num block text-sm font-semibold', t.type === 'in' ? 'text-emerald-600' : 'text-rose-600')}>
          {t.type === 'in' ? '+' : '−'}{money(t.amount, currency)}
        </span>
        <span className="num block text-[11px] text-zinc-400">Bal {money(balance, currency)}</span>
      </span>
    </button>
  )
}

const TABLE_COLS = 'grid grid-cols-[88px_minmax(0,2.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_112px_112px_124px] items-center gap-3'

function TxnTableRow({ t, currency, balance, flash, by, newDay, onClick }: { t: Transaction; currency: string; balance: number; flash: boolean; by: string; newDay: boolean; onClick: () => void }) {
  const edited = new Date(t.updated_at).getTime() - new Date(t.created_at).getTime() > 1000
  const amt = money(t.amount, currency)
  return (
    <button
      onClick={onClick}
      className={clsx(TABLE_COLS, 'w-full px-4 py-2 text-left text-sm transition hover:bg-zinc-50', newDay ? 'border-t border-zinc-200 first-of-type:border-0' : 'border-t border-zinc-100', flash && 'anim-flash')}
    >
      <span className={clsx('text-xs whitespace-nowrap', newDay ? 'font-medium text-zinc-700' : 'text-transparent')}>{shortDay(t.txn_date)}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span className={clsx('size-1.5 shrink-0 rounded-full', t.type === 'in' ? 'bg-emerald-500' : 'bg-rose-500')} />
          <span className={clsx('truncate font-medium', !t.description && 'text-zinc-400')}>{t.description || (t.type === 'in' ? 'Cash in' : 'Cash out')}</span>
          {t.attachment_path && <Paperclip size={12} className="shrink-0 text-zinc-400" />}
        </span>
        <span className="block truncate pl-3 text-[11px] text-zinc-400">{by}{edited && ' · edited'}</span>
      </span>
      <span className="truncate text-zinc-600">{t.party || <span className="text-zinc-300">—</span>}</span>
      <span className="min-w-0 truncate">{t.category ? <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">{t.category}</span> : <span className="text-zinc-300">—</span>}</span>
      <span className="num text-right font-semibold text-emerald-600">{t.type === 'in' ? amt : ''}</span>
      <span className="num text-right font-semibold text-rose-600">{t.type === 'out' ? amt : ''}</span>
      <span className={clsx('num text-right', balance < 0 ? 'text-rose-500' : 'text-zinc-500')}>{money(balance, currency)}</span>
    </button>
  )
}

function shortDay(iso: string) {
  const l = dayLabel(iso)
  return l === 'Today' || l === 'Yesterday' ? l : format(parseISO(iso), parseISO(iso).getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yy')
}
