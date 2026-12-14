import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'sonner'
import App from './App'
import { OfflineBanner, PwaUpdater } from './components/Pwa'
import { AuthProvider } from './hooks/useAuth'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <AuthProvider>
        <OfflineBanner />
        <PwaUpdater />
        <App />
        <Toaster position="bottom-center" toastOptions={{ className: '!rounded-2xl !font-sans' }} />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
