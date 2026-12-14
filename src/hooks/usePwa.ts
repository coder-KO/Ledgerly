import { useEffect, useState } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// Captured once at module load so we don't miss the event before React mounts.
let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => { deferred = null; notify() })
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** Safari on a Mac (17+ can "Add to Dock" from the File menu; it never fires beforeinstallprompt). */
export const isMacSafari = () =>
  /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints <= 1 &&
  /Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|Edg\/|OPR\/|Firefox/.test(navigator.userAgent)

export type InstallHelp = 'ios' | 'mac-safari'

/**
 * Install state. `canPrompt`: the browser's own install dialog is ready (Chrome, Edge, Android).
 * `help`: no dialog exists, so we show steps instead (Safari on iPhone/iPad or Mac).
 */
export function useInstall() {
  const [, force] = useState(0)
  useEffect(() => {
    const l = () => force((n) => n + 1)
    listeners.add(l)
    return () => { listeners.delete(l) }
  }, [])
  const standalone = isStandalone()
  const help: InstallHelp | null = standalone || deferred ? null : isIOS() ? 'ios' : isMacSafari() ? 'mac-safari' : null
  return {
    canPrompt: !standalone && !!deferred,
    help,
    async install() {
      if (!deferred) return false
      await deferred.prompt()
      const { outcome } = await deferred.userChoice
      deferred = null
      notify()
      return outcome === 'accepted'
    },
  }
}

export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}
