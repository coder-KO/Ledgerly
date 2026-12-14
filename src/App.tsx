import { Navigate, Route, Routes } from 'react-router-dom'
import { Logo, Spinner } from './components/ui'
import { useAuth } from './hooks/useAuth'
import { isConfigured } from './lib/supabase'
import BookPage from './pages/Book'
import BooksPage from './pages/Books'
import LoginPage from './pages/Login'

export default function App() {
  const { session, loading } = useAuth()

  if (!isConfigured) return <SetupNotice />
  if (loading) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>
  if (!session) return <LoginPage />

  return (
    <Routes>
      <Route path="/" element={<BooksPage />} />
      <Route path="/books/:bookId" element={<BookPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function SetupNotice() {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-md space-y-4">
        <Logo />
        <h1 className="text-xl font-semibold">Connect Supabase</h1>
        <p className="text-sm text-zinc-600">
          Copy <code className="rounded bg-zinc-100 px-1">.env.example</code> to{' '}
          <code className="rounded bg-zinc-100 px-1">.env.local</code>, fill in your project URL and anon key, then restart
          the dev server. See the README for the database setup.
        </p>
      </div>
    </div>
  )
}
