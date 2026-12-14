export type Role = 'owner' | 'editor' | 'viewer'
export type TxnType = 'in' | 'out'

export interface Profile {
  id: string
  email: string
  full_name: string | null
}

export interface Book {
  id: string
  name: string
  currency: string
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface BookSummary {
  id: string
  name: string
  currency: string
  role: Role
  created_at: string
  updated_at: string
  member_count: number
  total_in: number
  total_out: number
  last_activity: string | null
}

export interface Member {
  book_id: string
  user_id: string
  role: Role
  created_at: string
  profile?: Profile
}

export interface Invite {
  id: string
  book_id: string
  email: string
  role: Role
  created_at: string
}

export interface Transaction {
  id: string
  book_id: string
  type: TxnType
  amount: number
  description: string | null
  party: string | null
  category: string | null
  txn_date: string // yyyy-mm-dd
  attachment_path: string | null
  attachment_name: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export interface Label {
  id: string
  book_id: string
  kind: 'party' | 'category'
  name: string
  created_at: string
}

export interface TxnLog {
  id: number
  transaction_id: string
  book_id: string
  action: 'created' | 'updated' | 'deleted'
  actor_id: string | null
  changes: Record<string, { from: unknown; to: unknown }> | null
  snapshot: Partial<Transaction>
  created_at: string
}

export interface Filters {
  q: string
  type: '' | TxnType
  categories: string[]
  parties: string[]
  from: string // yyyy-mm-dd or ''
  to: string
  preset: DatePreset
}

export type DatePreset = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'year' | 'custom'

export const emptyFilters: Filters = { q: '', type: '', categories: [], parties: [], from: '', to: '', preset: 'all' }
