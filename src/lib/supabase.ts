import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && key)

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 20 } },
})

/** Turn Supabase/Postgres errors into short, human messages. */
export function errorMessage(e: unknown): string {
  if (!e) return 'Something went wrong'
  if (typeof e === 'string') return e
  const m = (e as { message?: string }).message ?? 'Something went wrong'
  if (m.includes('row-level security')) return "You don't have permission to do that"
  if (m.includes('Failed to fetch')) return "Can't reach the server. Check your connection."
  return m
}
