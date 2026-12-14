import { CloudOff, Share, SquarePlus } from 'lucide-react'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useOnline } from '../hooks/usePwa'
import { Dialog } from './ui'

/** Registers the service worker and asks before switching to a new version. */
export function PwaUpdater() {
  const { needRefresh: [needRefresh], offlineReady: [offlineReady, setOfflineReady], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for a new version every hour while the app stays open.
      if (reg) setInterval(() => { if (navigator.onLine) reg.update() }, 60 * 60 * 1000)
    },
  })

  useEffect(() => {
    if (!needRefresh) return
    toast('A new version of Ledgerly is ready', {
      id: 'sw-update',
      duration: Infinity,
      action: { label: 'Update', onClick: () => updateServiceWorker(true) },
    })
  }, [needRefresh, updateServiceWorker])

  useEffect(() => {
    if (!offlineReady) return
    toast.success('Ledgerly can now open offline', { id: 'sw-offline' })
    setOfflineReady(false)
  }, [offlineReady, setOfflineReady])

  return null
}

export function OfflineBanner() {
  const online = useOnline()
  if (online) return null
  return (
    <div className="anim-fade fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 pt-[max(.375rem,env(safe-area-inset-top))] text-xs font-medium text-amber-900">
      <CloudOff size={14} /> You're offline — showing your last synced data. Changes need a connection.
    </div>
  )
}

export function IosInstallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Install Ledgerly" description="Add it to your Home Screen to use it like an app.">
      <ol className="space-y-3 text-sm text-zinc-700">
        <li className="flex items-center gap-3">
          <span className="grid size-8 place-items-center rounded-lg bg-zinc-100"><Share size={16} /></span>
          Tap <b>Share</b> in Safari's toolbar
        </li>
        <li className="flex items-center gap-3">
          <span className="grid size-8 place-items-center rounded-lg bg-zinc-100"><SquarePlus size={16} /></span>
          Choose <b>Add to Home Screen</b>, then <b>Add</b>
        </li>
      </ol>
    </Dialog>
  )
}
