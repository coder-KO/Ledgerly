import { AppWindow, CloudOff, Download, Share, SquarePlus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useInstall, useOnline, type InstallHelp } from '../hooks/usePwa'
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

/** Steps for browsers that have no install dialog. */
export function InstallHelpDialog({ kind, onClose }: { kind: InstallHelp | null; onClose: () => void }) {
  const steps = kind === 'mac-safari'
    ? [[<AppWindow size={16} />, <>Open the <b>File</b> menu in Safari</>], [<SquarePlus size={16} />, <>Choose <b>Add to Dock</b>, then <b>Add</b></>]]
    : [[<Share size={16} />, <>Tap <b>Share</b> in Safari's toolbar</>], [<SquarePlus size={16} />, <>Choose <b>Add to Home Screen</b>, then <b>Add</b></>]]
  return (
    <Dialog
      open={!!kind}
      onClose={onClose}
      title="Install Ledgerly"
      description={kind === 'mac-safari' ? 'Add it to your Dock to open it like an app.' : 'Add it to your Home Screen to use it like an app.'}
    >
      <ol className="space-y-3 text-sm text-zinc-700">
        {steps.map(([icon, text], i) => (
          <li key={i} className="flex items-center gap-3">
            <span className="grid size-8 place-items-center rounded-lg bg-zinc-100">{icon}</span>
            {text}
          </li>
        ))}
      </ol>
    </Dialog>
  )
}

/**
 * Install trigger: opens the browser's install dialog where there is one, otherwise the steps.
 * Renders nothing when the app is already installed or the browser can't install it.
 */
export function InstallTrigger({ children }: { children: (install: () => void) => ReactNode }) {
  const pwa = useInstall()
  const [help, setHelp] = useState<InstallHelp | null>(null)
  if (!pwa.canPrompt && !pwa.help) return null
  const install = () => { if (pwa.canPrompt) pwa.install(); else setHelp(pwa.help) }
  return (
    <>
      {children(install)}
      <InstallHelpDialog kind={help} onClose={() => setHelp(null)} />
    </>
  )
}

export function InstallButton({ className }: { className?: string }) {
  return (
    <InstallTrigger>
      {(install) => (
        <button
          onClick={install}
          className={'inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-medium text-zinc-700 ring-1 ring-zinc-200 transition hover:bg-zinc-100 ' + (className ?? '')}
        >
          <Download size={14} /> Install app
        </button>
      )}
    </InstallTrigger>
  )
}
