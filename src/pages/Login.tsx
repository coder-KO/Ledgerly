import { ArrowRight, Mail } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button, Field, Input, Logo } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'
import { InstallButton } from '../components/Pwa'

type Mode = 'signin' | 'signup' | 'magic'

// Where email links should land (includes the /Ledgerly/ path on GitHub Pages)
const APP_URL = new URL(import.meta.env.BASE_URL, location.origin).href

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: APP_URL } })
        if (error) throw error
        setSent(true)
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { data: { full_name: name.trim() }, emailRedirectTo: APP_URL },
        })
        if (error) throw error
        if (!data.session) setSent(true)
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col p-6 sm:p-10">
        <div className="flex items-center justify-between gap-3">
          <Logo />
          <InstallButton />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          {sent ? (
            <div className="anim-pop space-y-4 text-center">
              <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-zinc-100"><Mail /></div>
              <h1 className="text-2xl font-semibold tracking-tight">Check your inbox</h1>
              <p className="text-zinc-500">We sent a link to <b className="text-zinc-800">{email}</b>. Open it on this device to continue.</p>
              <Button variant="ghost" onClick={() => setSent(false)}>Use a different email</Button>
            </div>
          ) : (
            <>
              <h1 className="text-3xl font-semibold tracking-tight">
                {mode === 'signup' ? 'Create your account' : 'Welcome back'}
              </h1>
              <p className="mt-2 text-zinc-500">
                {mode === 'signup' ? 'Start a shared book in under a minute.' : 'Sign in to your books.'}
              </p>
              <form onSubmit={submit} className="mt-8 space-y-4">
                {mode === 'signup' && (
                  <Field label="Your name">
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Asha Verma" required autoFocus />
                  </Field>
                )}
                <Field label="Email">
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoFocus={mode !== 'signup'} />
                </Field>
                {mode !== 'magic' && (
                  <Field label="Password" hint={mode === 'signup' ? 'At least 6 characters' : undefined}>
                    <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
                  </Field>
                )}
                <Button variant="primary" size="lg" className="w-full" loading={busy}>
                  {mode === 'signup' ? 'Create account' : mode === 'magic' ? 'Email me a sign-in link' : 'Sign in'}
                  <ArrowRight size={16} />
                </Button>
              </form>
              <div className="mt-6 space-y-2 text-center text-sm text-zinc-500">
                {mode !== 'magic' && (
                  <button className="hover:text-zinc-900" onClick={() => setMode('magic')}>Sign in with an email link instead</button>
                )}
                <p>
                  {mode === 'signup' ? 'Already have an account? ' : 'New to Ledgerly? '}
                  <button className="font-medium text-zinc-900 underline-offset-4 hover:underline" onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}>
                    {mode === 'signup' ? 'Sign in' : 'Create an account'}
                  </button>
                </p>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-zinc-900 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(163,230,53,.18),transparent_55%)]" />
        <div className="relative flex h-full flex-col justify-end p-14 text-white">
          <div className="mb-10 space-y-3">
            {[
              ['Salary', 'Acme Studio', '+ ₹82,000', 'text-lime-300'],
              ['Groceries', 'Fresh Mart', '− ₹3,850', 'text-rose-300'],
              ['Electricity', 'City Power', '− ₹2,240', 'text-rose-300'],
            ].map(([d, p, a, c], i) => (
              <div key={d} className="anim-pop flex items-center justify-between rounded-2xl bg-white/5 px-5 py-4 ring-1 ring-white/10 backdrop-blur" style={{ animationDelay: `${i * 80}ms`, marginLeft: i * 24 }}>
                <div><div className="font-medium">{d}</div><div className="text-sm text-white/50">{p}</div></div>
                <div className={`num font-semibold ${c}`}>{a}</div>
              </div>
            ))}
          </div>
          <h2 className="max-w-md text-3xl font-semibold tracking-tight">One book. Everyone in sync. Every change on record.</h2>
          <p className="mt-3 max-w-md text-white/60">Track shared money with family, roommates or your team — live, with a full edit history.</p>
        </div>
      </div>
    </div>
  )
}
