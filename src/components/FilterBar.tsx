import clsx from 'clsx'
import { Calendar, Check, ChevronDown, Search, Tag, User, X } from 'lucide-react'
import { forwardRef, useMemo, useState, type ReactNode } from 'react'
import { dateRangeLabel, presetLabels, presetRange } from '../lib/format'
import { emptyFilters, type DatePreset, type Filters, type Transaction } from '../lib/types'
import { Input, Popover } from './ui'

function Chip({ active, icon, children, onClick, onClear }: { active: boolean; icon?: ReactNode; children: ReactNode; onClick: () => void; onClear?: () => void }) {
  return (
    <span
      className={clsx(
        'inline-flex h-9 shrink-0 items-center rounded-full text-[13px] font-medium ring-1 transition',
        active ? 'bg-zinc-900 text-white ring-zinc-900' : 'bg-white text-zinc-600 ring-zinc-200 hover:ring-zinc-300',
      )}
    >
      <button onClick={onClick} className="inline-flex h-full items-center gap-1.5 pr-2 pl-3">
        {icon}
        <span className="max-w-40 truncate">{children}</span>
        {!active && <ChevronDown size={14} className="opacity-50" />}
      </button>
      {active && onClear && (
        <button onClick={onClear} aria-label="Clear filter" className="mr-1 grid size-6 place-items-center rounded-full hover:bg-white/15"><X size={13} /></button>
      )}
    </span>
  )
}

function MultiSelect({ options, selected, onChange, empty }: { options: string[]; selected: string[]; onChange: (v: string[]) => void; empty: string }) {
  const [q, setQ] = useState('')
  const list = options.filter((o) => o.toLowerCase().includes(q.toLowerCase()))
  if (!options.length) return <p className="px-3 py-4 text-center text-sm text-zinc-400">{empty}</p>
  return (
    <div className="w-64">
      {options.length > 6 && (
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" autoFocus className="mb-1 h-9 w-full rounded-lg bg-zinc-50 px-3 text-sm outline-none" />
      )}
      <div className="max-h-64 overflow-y-auto">
        {list.map((o) => {
          const on = selected.includes(o)
          return (
            <button key={o} onClick={() => onChange(on ? selected.filter((x) => x !== o) : [...selected, o])} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100">
              <span className={clsx('grid size-4 place-items-center rounded ring-1', on ? 'bg-zinc-900 text-white ring-zinc-900' : 'ring-zinc-300')}>{on && <Check size={11} strokeWidth={3} />}</span>
              <span className="truncate">{o}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const listLabel = (v: string[], all: string) => (v.length === 0 ? all : v.length === 1 ? v[0] : `${v[0]} +${v.length - 1}`)

const FilterBar = forwardRef<HTMLInputElement, { filters: Filters; setFilters: (f: Filters) => void; txns: Transaction[]; parties: string[]; categories: string[] }>(function FilterBar(
  { filters: f, setFilters, txns, parties: partyList, categories: categoryList }, searchRef,
) {
  const set = (p: Partial<Filters>) => setFilters({ ...f, ...p })
  const merge = (list: string[], used: (string | null)[]) => [...new Set([...list, ...(used.filter(Boolean) as string[])])].sort((a, b) => a.localeCompare(b))
  const categories = useMemo(() => merge(categoryList, txns.map((t) => t.category)), [categoryList, txns])
  const parties = useMemo(() => merge(partyList, txns.map((t) => t.party)), [partyList, txns])
  const anyActive = f.q || f.type || f.categories.length || f.parties.length || f.preset !== 'all'

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-64 lg:w-80">
        <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
        <Input ref={searchRef} value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search transactions" className="h-9 rounded-full pr-10 pl-9 text-sm" />
        {f.q ? (
          <button onClick={() => set({ q: '' })} aria-label="Clear search" className="absolute top-1/2 right-3 -translate-y-1/2 text-zinc-400 hover:text-zinc-900"><X size={16} /></button>
        ) : (
          <kbd className="absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-400 sm:block">/</kbd>
        )}
      </div>

      <div className="contents">
        <Popover trigger={({ toggle }) => (
          <Chip active={f.preset !== 'all'} icon={<Calendar size={14} />} onClick={toggle} onClear={() => set({ preset: 'all', from: '', to: '' })}>{dateRangeLabel(f)}</Chip>
        )}>
          {(close) => (
            <div className="w-64">
              {(Object.keys(presetLabels) as DatePreset[]).filter((p) => p !== 'custom').map((p) => (
                <button key={p} onClick={() => { set({ preset: p, ...presetRange(p) }); close() }} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100">
                  {presetLabels[p]} {f.preset === p && <Check size={14} />}
                </button>
              ))}
              <div className="mt-1 border-t border-zinc-100 px-2 pt-2 pb-1">
                <div className="mb-1.5 px-1 text-xs font-medium text-zinc-500">Custom range</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ preset: 'custom', from: e.target.value })} aria-label="From date" className="h-9 rounded-lg bg-zinc-50 px-2 text-xs outline-none ring-1 ring-zinc-200" />
                  <input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ preset: 'custom', to: e.target.value })} aria-label="To date" className="h-9 rounded-lg bg-zinc-50 px-2 text-xs outline-none ring-1 ring-zinc-200" />
                </div>
              </div>
            </div>
          )}
        </Popover>

        <div className="inline-flex h-9 shrink-0 rounded-full bg-white p-0.5 text-[13px] font-medium ring-1 ring-zinc-200">
          {([['', 'All'], ['in', 'Cash in'], ['out', 'Cash out']] as const).map(([v, l]) => (
            <button
              key={v}
              onClick={() => set({ type: v })}
              className={clsx(
                'rounded-full px-3 transition',
                f.type === v ? (v === 'in' ? 'bg-emerald-600 text-white' : v === 'out' ? 'bg-rose-600 text-white' : 'bg-zinc-900 text-white') : 'text-zinc-500 hover:text-zinc-900',
              )}
            >
              {l}
            </button>
          ))}
        </div>

        <Popover trigger={({ toggle }) => (
          <Chip active={f.categories.length > 0} icon={<Tag size={14} />} onClick={toggle} onClear={() => set({ categories: [] })}>{listLabel(f.categories, 'Category')}</Chip>
        )}>
          {() => <MultiSelect options={categories} selected={f.categories} onChange={(v) => set({ categories: v })} empty="No categories used yet" />}
        </Popover>

        <Popover trigger={({ toggle }) => (
          <Chip active={f.parties.length > 0} icon={<User size={14} />} onClick={toggle} onClear={() => set({ parties: [] })}>{listLabel(f.parties, 'Party')}</Chip>
        )}>
          {() => <MultiSelect options={parties} selected={f.parties} onChange={(v) => set({ parties: v })} empty="No parties used yet" />}
        </Popover>

        {anyActive ? (
          <button onClick={() => setFilters(emptyFilters)} className="shrink-0 px-2 text-[13px] font-medium text-zinc-500 hover:text-zinc-900">Clear all</button>
        ) : null}
      </div>
    </div>
  )
})

export default FilterBar
