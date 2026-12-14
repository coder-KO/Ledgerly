import clsx from 'clsx'
import { useEffect, useState } from 'react'
import type { BookState } from '../hooks/useBook'
import { ago, displayName, fieldLabels, money, shortDate, stamp } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { TxnLog } from '../lib/types'
import { Avatar, Spinner } from './ui'

function fmtValue(field: string, v: unknown, currency: string) {
  if (v === null || v === undefined || v === '') return <i className="text-zinc-400">empty</i>
  if (field === 'amount') return money(Number(v), currency)
  if (field === 'type') return v === 'in' ? 'Cash in' : 'Cash out'
  if (field === 'txn_date') return shortDate(String(v))
  return String(v)
}

export function LogEntry({ log, state, showSubject }: { log: TxnLog; state: BookState; showSubject?: boolean }) {
  const currency = state.book?.currency ?? 'INR'
  const actor = state.profiles.get(log.actor_id ?? '')
  const s = log.snapshot
  const subject = (
    <span className="font-medium text-zinc-900">
      {s.type === 'in' ? '+' : '−'}{money(Number(s.amount ?? 0), currency)}
      {s.description ? ` · ${s.description}` : s.party ? ` · ${s.party}` : ''}
    </span>
  )
  const verb = { created: 'added', updated: 'edited', deleted: 'deleted' }[log.action]
  return (
    <li className="group relative flex gap-3 pb-6 last:pb-0">
      <span className="absolute top-9 bottom-0 left-[15px] w-px bg-zinc-200 group-last:hidden" />
      <Avatar profile={actor ?? { id: log.actor_id ?? '', email: '?', full_name: 'Former member' }} size={30} />
      <div className="min-w-0 flex-1 pt-0.5 text-sm">
        <p className="text-zinc-600">
          <span className="font-medium text-zinc-900">{actor ? displayName(actor) : 'Former member'}</span>{' '}
          <span className={clsx(log.action === 'deleted' && 'text-rose-600')}>{verb}</span>
          {showSubject ? <> {subject}</> : log.action === 'created' ? ' this transaction' : ''}
        </p>
        {log.changes && (
          <ul className="mt-2 space-y-1.5 rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-100">
            {Object.entries(log.changes).map(([field, { from, to }]) => (
              <li key={field} className="grid grid-cols-[80px_1fr] gap-2 text-[13px]">
                <span className="text-zinc-400">{fieldLabels[field] ?? field}</span>
                <span className="min-w-0 break-words">
                  <span className="text-zinc-400 line-through decoration-zinc-300">{fmtValue(field, from, currency)}</span>
                  <span className="mx-1.5 text-zinc-300">→</span>
                  <span className="font-medium text-zinc-900">{fmtValue(field, to, currency)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-zinc-400" title={stamp(log.created_at)}>{ago(log.created_at)}</p>
      </div>
    </li>
  )
}

/** Live change history for one transaction. */
export default function History({ transactionId, state }: { transactionId: string; state: BookState }) {
  const [logs, setLogs] = useState<TxnLog[] | null>(null)
  useEffect(() => {
    let off = false
    const load = () =>
      supabase.from('transaction_logs').select('*').eq('transaction_id', transactionId).order('created_at', { ascending: false })
        .then(({ data }) => { if (!off) setLogs((data as TxnLog[]) ?? []) })
    load()
    const ch = supabase
      .channel(`logs:${transactionId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transaction_logs', filter: `transaction_id=eq.${transactionId}` }, load)
      .subscribe()
    return () => { off = true; supabase.removeChannel(ch) }
  }, [transactionId])

  if (!logs) return <div className="grid place-items-center py-10"><Spinner /></div>
  return (
    <ol className="anim-fade">
      {logs.map((l) => <LogEntry key={l.id} log={l} state={state} />)}
    </ol>
  )
}
