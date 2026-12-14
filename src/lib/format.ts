import {
  endOfMonth, endOfWeek, endOfYear, format, formatDistanceToNowStrict, isToday, isYesterday,
  parseISO, startOfMonth, startOfWeek, startOfYear, subDays, subMonths,
} from 'date-fns'
import type { DatePreset, Filters, Profile, Transaction } from './types'

const fmtCache = new Map<string, Intl.NumberFormat>()

export function money(n: number, currency = 'INR', opts: { sign?: boolean } = {}) {
  const frac = Math.round(Math.abs(n) * 100) % 100 !== 0
  const key = currency + (frac ? ':2' : ':0')
  let f = fmtCache.get(key)
  if (!f) {
    try {
      f = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
        style: 'currency', currency, minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2,
      })
    } catch {
      f = new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    }
    fmtCache.set(key, f)
  }
  const s = f.format(Math.abs(n))
  if (opts.sign) return (n < 0 ? '−' : '+') + s
  return n < 0 ? '−' + s : s
}

export function currencySymbol(currency: string) {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
        .formatToParts(0)
        .find((p) => p.type === 'currency')?.value ?? currency
    )
  } catch {
    return currency
  }
}

export const today = () => format(new Date(), 'yyyy-MM-dd')

export function dayLabel(iso: string) {
  const d = parseISO(iso)
  if (isToday(d)) return 'Today'
  if (isYesterday(d)) return 'Yesterday'
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'EEE, d MMM' : 'EEE, d MMM yyyy')
}

export const shortDate = (iso: string) => format(parseISO(iso), 'd MMM yyyy')
export const ago = (iso: string) => formatDistanceToNowStrict(new Date(iso), { addSuffix: true })
export const stamp = (iso: string) => format(new Date(iso), "d MMM yyyy, h:mm a")

export function displayName(p?: Pick<Profile, 'full_name' | 'email'> | null) {
  if (!p) return 'Someone'
  return p.full_name?.trim() || p.email.split('@')[0]
}

export function initials(p?: Pick<Profile, 'full_name' | 'email'> | null) {
  const n = displayName(p)
  const parts = n.split(/[\s._-]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase()
}

const palette = ['#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#6366f1']
export function colorFor(id = '') {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return palette[h % palette.length]
}

export function presetRange(p: DatePreset): { from: string; to: string } {
  const d = new Date()
  const f = (x: Date) => format(x, 'yyyy-MM-dd')
  switch (p) {
    case 'today': return { from: f(d), to: f(d) }
    case 'yesterday': return { from: f(subDays(d, 1)), to: f(subDays(d, 1)) }
    case 'week': return { from: f(startOfWeek(d, { weekStartsOn: 1 })), to: f(endOfWeek(d, { weekStartsOn: 1 })) }
    case 'month': return { from: f(startOfMonth(d)), to: f(endOfMonth(d)) }
    case 'last_month': { const m = subMonths(d, 1); return { from: f(startOfMonth(m)), to: f(endOfMonth(m)) } }
    case 'year': return { from: f(startOfYear(d)), to: f(endOfYear(d)) }
    default: return { from: '', to: '' }
  }
}

export const presetLabels: Record<DatePreset, string> = {
  all: 'All time', today: 'Today', yesterday: 'Yesterday', week: 'This week',
  month: 'This month', last_month: 'Last month', year: 'This year', custom: 'Custom range',
}

export function dateRangeLabel(f: Filters) {
  if (f.preset !== 'custom') return presetLabels[f.preset]
  if (f.from && f.to) return `${format(parseISO(f.from), 'd MMM')} – ${format(parseISO(f.to), 'd MMM yy')}`
  if (f.from) return `From ${format(parseISO(f.from), 'd MMM yy')}`
  if (f.to) return `Until ${format(parseISO(f.to), 'd MMM yy')}`
  return 'All time'
}

/** Sort oldest→newest (ledger order). */
export function ledgerSort(a: Transaction, b: Transaction) {
  return a.txn_date === b.txn_date ? a.created_at.localeCompare(b.created_at) : a.txn_date.localeCompare(b.txn_date)
}

export function applyFilters(list: Transaction[], f: Filters) {
  const q = f.q.trim().toLowerCase()
  const qNum = q.replace(/[,₹$\s]/g, '')
  return list.filter((t) => {
    if (f.type && t.type !== f.type) return false
    if (f.categories.length && !f.categories.includes(t.category ?? '')) return false
    if (f.parties.length && !f.parties.includes(t.party ?? '')) return false
    if (f.from && t.txn_date < f.from) return false
    if (f.to && t.txn_date > f.to) return false
    if (q) {
      const hay = `${t.description ?? ''} ${t.party ?? ''} ${t.category ?? ''}`.toLowerCase()
      const amt = String(Number(t.amount))
      if (!hay.includes(q) && !(qNum && /^[\d.]+$/.test(qNum) && amt.includes(qNum))) return false
    }
    return true
  })
}

export const fieldLabels: Record<string, string> = {
  type: 'Type', amount: 'Amount', description: 'Description', party: 'Party',
  category: 'Category', txn_date: 'Date', attachment_name: 'Receipt',
}

/** Short amounts for tight spaces: ₹87K, ₹2.5L-style compact per locale. */
export function moneyShort(n: number, currency = 'INR') {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
      style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1,
    }).format(n)
  } catch {
    return money(n, currency)
  }
}
