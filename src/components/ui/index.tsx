import clsx from 'clsx'
import { X } from 'lucide-react'
import {
  forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { colorFor, initials } from '../../lib/format'
import type { Profile } from '../../lib/types'

/* ───────── Button ───────── */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'in' | 'out'
export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean }
>(function Button({ variant = 'secondary', size = 'md', loading, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap transition select-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:opacity-50 disabled:pointer-events-none active:scale-[.98]',
        size === 'sm' && 'h-8 px-3 text-[13px]',
        size === 'md' && 'h-10 px-4 text-sm',
        size === 'lg' && 'h-12 px-5 text-[15px]',
        variant === 'primary' && 'bg-zinc-900 text-white hover:bg-zinc-800',
        variant === 'secondary' && 'bg-white text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-50',
        variant === 'ghost' && 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
        variant === 'danger' && 'bg-rose-600 text-white hover:bg-rose-700',
        variant === 'in' && 'bg-emerald-600 text-white hover:bg-emerald-700',
        variant === 'out' && 'bg-rose-600 text-white hover:bg-rose-700',
        className,
      )}
      {...rest}
    >
      {loading && <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
      {children}
    </button>
  )
})

export function IconButton({ className, label, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={clsx('inline-grid size-9 place-items-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900', className)}
      {...rest}
    />
  )
}

/* ───────── Inputs ───────── */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest }, ref,
) {
  return (
    <input
      ref={ref}
      className={clsx(
        'h-11 w-full rounded-xl bg-white px-3.5 text-[15px] text-zinc-900 ring-1 ring-zinc-200 outline-none transition placeholder:text-zinc-400',
        'focus:ring-2 focus:ring-zinc-900',
        className,
      )}
      {...rest}
    />
  )
})

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="mb-1.5 flex items-baseline justify-between text-[13px] font-medium text-zinc-700">
        {label}
        {hint && <span className="font-normal text-zinc-400">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

/* ───────── Avatar ───────── */
export function Avatar({ profile, size = 32, ring, online }: { profile?: Profile | null; size?: number; ring?: boolean; online?: boolean }) {
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span
        className={clsx('grid size-full place-items-center rounded-full font-semibold text-white', ring && 'ring-2 ring-white')}
        style={{ background: colorFor(profile?.id), fontSize: size * 0.38 }}
        title={profile?.full_name || profile?.email}
      >
        {initials(profile)}
      </span>
      {online && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />}
    </span>
  )
}

/* ───────── Dialog (centered on desktop, sheet on mobile) ───────── */
export function Dialog({
  open, onClose, title, description, children, footer, wide, side,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  side?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal>
      <div className="anim-fade absolute inset-0 bg-zinc-950/30 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={clsx(
          'relative flex max-h-[92dvh] w-full flex-col bg-white shadow-2xl',
          side
            ? 'anim-sheet rounded-t-3xl sm:anim-side sm:fixed sm:inset-y-0 sm:right-0 sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-3xl'
            : clsx('anim-sheet rounded-t-3xl sm:anim-pop sm:rounded-3xl', wide ? 'sm:max-w-xl' : 'sm:max-w-md'),
        )}
      >
        <div className="flex items-start gap-3 px-6 pt-5 pb-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-900">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-zinc-500">{description}</p>}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2"><X size={18} /></IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
        {footer && <div className="flex gap-2 border-t border-zinc-100 px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  )
}

/* ───────── Popover menu ───────── */
export function Popover({
  trigger, children, align = 'left', className,
}: { trigger: (p: { open: boolean; toggle: () => void }) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div
          className={clsx(
            'anim-pop absolute z-40 mt-2 min-w-56 rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-zinc-200/80',
            align === 'right' ? 'right-0' : 'left-0',
            className,
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function MenuItem({ icon, children, danger, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode; danger?: boolean }) {
  return (
    <button
      className={clsx(
        'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition',
        danger ? 'text-rose-600 hover:bg-rose-50' : 'text-zinc-700 hover:bg-zinc-100',
        className,
      )}
      {...rest}
    >
      {icon && <span className="text-zinc-400">{icon}</span>}
      {children}
    </button>
  )
}

/* ───────── Combobox: pick from the book's list, or create a new entry ───────── */
export function Combobox({
  value, onChange, options, placeholder, id, createNoun = 'item', canCreate = true,
}: { value: string; onChange: (v: string) => void; options: string[]; placeholder?: string; id?: string; createNoun?: string; canCreate?: boolean }) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const q = value.trim().toLowerCase()
  const exact = options.some((o) => o.toLowerCase() === q)
  const matches = options.filter((o) => o.toLowerCase().includes(q) && o.toLowerCase() !== q).slice(0, 8)
  const items: { label: string; value: string; create?: boolean }[] = [
    ...matches.map((o) => ({ label: o, value: o })),
    ...(q && !exact && canCreate ? [{ label: value.trim(), value: value.trim(), create: true }] : []),
  ]
  const pick = (v: string) => { onChange(v); setOpen(false) }
  return (
    <div className="relative">
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(0) }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setTimeout(() => setOpen(false), 120)
          // snap to the list's spelling when it matches ignoring case
          const m = options.find((o) => o.toLowerCase() === q)
          if (m && m !== value) onChange(m)
        }}
        onKeyDown={(e) => {
          if (!open || !items.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % items.length) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h - 1 + items.length) % items.length) }
          if (e.key === 'Enter') { e.preventDefault(); pick(items[hi].value) }
        }}
      />
      {open && (items.length > 0 || (!q && options.length === 0)) && (
        <div className="anim-pop absolute z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl bg-white p-1 shadow-lg ring-1 ring-zinc-200">
          {items.length === 0 ? (
            <p className="px-3 py-2 text-xs text-zinc-400">No {createNoun === 'party' ? 'parties' : 'categories'} yet — type a name to create one.</p>
          ) : items.map((o, i) => (
            <button
              type="button"
              key={(o.create ? '+' : '') + o.value}
              onMouseDown={(e) => { e.preventDefault(); pick(o.value) }}
              className={clsx('flex w-full items-center gap-1.5 truncate rounded-lg px-3 py-2 text-left text-sm', i === hi ? 'bg-zinc-100' : 'hover:bg-zinc-50')}
            >
              {o.create ? (
                <><span className="text-zinc-400">+ Create {createNoun}</span><span className="truncate font-medium">“{o.label}”</span></>
              ) : o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <span className={clsx('inline-block size-5 animate-spin rounded-full border-2 border-zinc-300 border-r-zinc-900', className)} />
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="9" fill="#18181b" />
        <path d="M11 9v14h10" stroke="#a3e635" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="text-[17px] leading-none font-semibold tracking-tight">Ledgerly</span>
    </span>
  )
}

export function Badge({ children, tone = 'zinc' }: { children: ReactNode; tone?: 'zinc' | 'green' | 'red' | 'amber' }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium',
        tone === 'zinc' && 'bg-zinc-100 text-zinc-600',
        tone === 'green' && 'bg-emerald-50 text-emerald-700',
        tone === 'red' && 'bg-rose-50 text-rose-700',
        tone === 'amber' && 'bg-amber-50 text-amber-700',
      )}
    >
      {children}
    </span>
  )
}
