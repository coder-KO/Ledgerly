import clsx from 'clsx'
import { AlertTriangle, Paperclip, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { BookState } from '../hooks/useBook'
import { currencySymbol, displayName, money, today } from '../lib/format'
import { errorMessage, supabase } from '../lib/supabase'
import type { Transaction, TxnType } from '../lib/types'
import History from './History'
import { Button, Combobox, Dialog, Field, Input } from './ui'

/** Evaluate simple arithmetic like "120+45.5" so the amount box doubles as a calculator. */
export function evalAmount(s: string): number | null {
  const clean = s.replace(/,/g, '').trim()
  if (!clean) return null
  if (!/^[\d.+\-*/() ]+$/.test(clean)) return null
  try {
    const v = Function(`"use strict";return (${clean})`)() as number
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : null
  } catch {
    return null
  }
}

export default function TransactionDialog({
  state, open, onClose, initialType, editing,
}: {
  state: BookState
  open: boolean
  onClose: () => void
  initialType: TxnType
  editing: Transaction | null
}) {
  const { book, txns, canEdit, upsertLocal, removeLocal, profiles } = state
  const currency = book?.currency ?? 'INR'
  const live = editing ? txns.find((t) => t.id === editing.id) ?? null : null
  const [tab, setTab] = useState<'details' | 'history'>('details')
  const [type, setType] = useState<TxnType>(initialType)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today())
  const [description, setDescription] = useState('')
  const [party, setParty] = useState('')
  const [category, setCategory] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [attachment, setAttachment] = useState<{ path: string | null; name: string | null }>({ path: null, name: null })
  const [busy, setBusy] = useState(false)
  const [another, setAnother] = useState(false)
  const amountRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setTab('details')
    setFile(null)
    if (editing) {
      setType(editing.type)
      setAmount(String(editing.amount))
      setDate(editing.txn_date)
      setDescription(editing.description ?? '')
      setParty(editing.party ?? '')
      setCategory(editing.category ?? '')
      setAttachment({ path: editing.attachment_path, name: editing.attachment_name })
    } else {
      setType(initialType)
      setAmount('')
      setDate(today())
      setDescription('')
      setParty('')
      setCategory('')
      setAttachment({ path: null, name: null })
      setTimeout(() => amountRef.current?.focus(), 60)
    }
  }, [open, editing, initialType])

  const { parties, categories } = state
  const canon = (v: string, list: string[]) => list.find((o) => o.toLowerCase() === v.trim().toLowerCase()) ?? v.trim()

  const value = evalAmount(amount)
  const isExpr = /[+\-*/]/.test(amount.replace(/^-/, ''))
  const changedRemotely = editing && live && live.updated_at !== editing.updated_at
  const deletedRemotely = editing && !live

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!value || value <= 0) return toast.error('Enter an amount greater than zero')
    setBusy(true)
    try {
      let { path, name } = attachment
      if (file) {
        path = `${state.book!.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, '_')}`
        name = file.name
        const up = await supabase.storage.from('receipts').upload(path, file, { contentType: file.type })
        if (up.error) throw up.error
      }
      const payload = {
        type, amount: value, txn_date: date, description, party: canon(party, parties), category: canon(category, categories),
        attachment_path: path, attachment_name: name,
      }
      const q = editing
        ? supabase.from('transactions').update(payload).eq('id', editing.id).select().single()
        : supabase.from('transactions').insert({ ...payload, book_id: state.book!.id }).select().single()
      const { data, error } = await q
      if (error) throw error
      upsertLocal(data as Transaction)
      toast.success(editing ? 'Changes saved' : `${type === 'in' ? 'Cash in' : 'Cash out'} of ${money(value, currency)} added`)
      if (!editing && another) {
        setAmount(''); setDescription(''); setFile(null); setAttachment({ path: null, name: null })
        amountRef.current?.focus()
      } else onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!editing) return
    if (!confirm('Delete this transaction? It stays visible in the book activity log.')) return
    setBusy(true)
    const { error } = await supabase.from('transactions').delete().eq('id', editing.id)
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    removeLocal(editing.id)
    toast.success('Transaction deleted')
    onClose()
  }

  async function openReceipt() {
    if (!attachment.path) return
    const { data, error } = await supabase.storage.from('receipts').createSignedUrl(attachment.path, 300)
    if (error) return toast.error(errorMessage(error))
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  const readOnly = !canEdit
  const title = editing ? (readOnly ? 'Transaction' : 'Edit transaction') : type === 'in' ? 'Cash in' : 'Cash out'
  const by = editing && (
    <span>
      Added by {displayName(profiles.get(editing.created_by ?? ''))}
      {editing.updated_by && editing.updated_at !== editing.created_at && <> · edited by {displayName(profiles.get(editing.updated_by))}</>}
    </span>
  )

  return (
    <Dialog
      open={open}
      onClose={onClose}
      side
      title={title}
      description={by}
      footer={
        tab === 'details' && !readOnly ? (
          <>
            {editing && (
              <Button type="button" variant="ghost" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={remove} disabled={busy} aria-label="Delete">
                <Trash2 size={16} />
              </Button>
            )}
            {!editing && (
              <label className="mr-auto inline-flex items-center gap-2 text-sm text-zinc-500">
                <input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} className="size-4 accent-zinc-900" />
                Add another
              </label>
            )}
            <Button type="submit" form="txn-form" variant={type} size="lg" className={clsx(editing && 'ml-auto', 'min-w-32')} loading={busy} disabled={!!deletedRemotely}>
              {editing ? 'Save changes' : 'Save'}
            </Button>
          </>
        ) : undefined
      }
    >
      {editing && (
        <div className="mb-5 grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-sm">
          {(['details', 'history'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={clsx('rounded-lg py-1.5 font-medium capitalize transition', tab === t ? 'bg-white shadow-sm' : 'text-zinc-500')}>
              {t}
            </button>
          ))}
        </div>
      )}

      {tab === 'history' && editing ? (
        <History transactionId={editing.id} state={state} />
      ) : (
        <form id="txn-form" onSubmit={save} className="space-y-4">
          {(changedRemotely || deletedRemotely) && (
            <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              {deletedRemotely
                ? 'Someone deleted this transaction while you were viewing it.'
                : `${displayName(profiles.get(live!.updated_by ?? ''))} just changed this transaction. Saving will overwrite their changes — check History first.`}
            </div>
          )}

          <fieldset disabled={readOnly} className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1">
              {(['in', 'out'] as const).map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={() => setType(t)}
                  className={clsx(
                    'rounded-lg py-2 text-sm font-semibold transition',
                    type === t ? (t === 'in' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-rose-600 text-white shadow-sm') : 'text-zinc-500 hover:text-zinc-800',
                  )}
                >
                  {t === 'in' ? '+ Cash in' : '− Cash out'}
                </button>
              ))}
            </div>

            <div>
              <div className={clsx('flex items-center rounded-2xl px-4 ring-1 transition focus-within:ring-2', type === 'in' ? 'ring-emerald-200 focus-within:ring-emerald-600' : 'ring-rose-200 focus-within:ring-rose-600')}>
                <span className="text-2xl font-medium text-zinc-400">{currencySymbol(currency)}</span>
                <input
                  ref={amountRef}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label="Amount"
                  className="num h-16 w-full bg-transparent px-2 text-3xl font-semibold outline-none placeholder:text-zinc-300"
                  required
                />
              </div>
              <p className="mt-1.5 h-4 text-xs text-zinc-400">
                {isExpr && value ? <>= <b className="num text-zinc-700">{money(value, currency)}</b></> : !readOnly && 'Tip: you can type sums like 120+45'}
              </p>
            </div>

            <Field label="Description" hint="optional">
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What was it for?" maxLength={500} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Party" hint="optional">
                <Combobox value={party} onChange={setParty} options={parties} placeholder="Pick or add" createNoun="party" />
              </Field>
              <Field label="Category" hint="optional">
                <Combobox value={category} onChange={setCategory} options={categories} placeholder="Pick or add" createNoun="category" />
              </Field>
            </div>
            <Field label="Date">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required max="2100-12-31" />
            </Field>
          </fieldset>

          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-zinc-700">Receipt <span className="font-normal text-zinc-400">optional</span></span>
            {file || attachment.name ? (
              <div className="flex items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2.5 ring-1 ring-zinc-200">
                <Paperclip size={15} className="text-zinc-400" />
                <button type="button" onClick={file ? undefined : openReceipt} className={clsx('min-w-0 flex-1 truncate text-left text-sm', !file && 'text-zinc-900 underline-offset-4 hover:underline')}>
                  {file?.name ?? attachment.name}
                </button>
                {!readOnly && (
                  <button type="button" aria-label="Remove receipt" onClick={() => { setFile(null); setAttachment({ path: null, name: null }) }} className="text-zinc-400 hover:text-zinc-900"><X size={16} /></button>
                )}
              </div>
            ) : (
              !readOnly && (
                <button type="button" onClick={() => fileRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 py-3 text-sm text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-800">
                  <Paperclip size={15} /> Attach photo or PDF
                </button>
              )
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f && f.size > 10 * 1024 * 1024) toast.error('Max file size is 10 MB')
                else if (f) setFile(f)
                e.target.value = ''
              }}
            />
          </div>
          {readOnly && <p className="text-center text-xs text-zinc-400">You have view-only access to this book.</p>}
        </form>
      )}
    </Dialog>
  )
}
