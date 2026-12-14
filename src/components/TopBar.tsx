import { Download, LogOut, UserRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../hooks/useAuth'
import { useInstall } from '../hooks/usePwa'
import { IosInstallDialog } from './Pwa'
import { displayName } from '../lib/format'
import { errorMessage, supabase } from '../lib/supabase'
import { Avatar, Button, Dialog, Field, Input, Logo, MenuItem, Popover } from './ui'

export default function TopBar({ children }: { children?: ReactNode }) {
  const { profile, signOut } = useAuth()
  const [editing, setEditing] = useState(false)
  const [iosHelp, setIosHelp] = useState(false)
  const pwa = useInstall()
  const installable = pwa.canPrompt || pwa.iosHint
  const install = () => (pwa.canPrompt ? pwa.install() : setIosHelp(true))
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/70 bg-zinc-50/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center"><Logo /></Link>
        <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
        {installable && (
          <button onClick={install} className="hidden h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-medium text-zinc-700 ring-1 ring-zinc-200 transition hover:bg-zinc-100 sm:inline-flex">
            <Download size={14} /> Install app
          </button>
        )}
        <Popover
          align="right"
          trigger={({ toggle }) => (
            <button onClick={toggle} className="rounded-full transition hover:opacity-80" aria-label="Account">
              <Avatar profile={profile} size={34} />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="px-3 py-2">
                <div className="truncate text-sm font-medium">{displayName(profile)}</div>
                <div className="truncate text-xs text-zinc-500">{profile?.email}</div>
              </div>
              <div className="my-1 h-px bg-zinc-100" />
              <MenuItem icon={<UserRound size={16} />} onClick={() => { close(); setEditing(true) }}>Edit profile</MenuItem>
              {installable && <MenuItem icon={<Download size={16} />} onClick={() => { close(); install() }}>Install app</MenuItem>}
              <MenuItem icon={<LogOut size={16} />} onClick={signOut}>Sign out</MenuItem>
            </>
          )}
        </Popover>
      </div>
      {editing && <ProfileDialog onClose={() => setEditing(false)} />}
      <IosInstallDialog open={iosHelp} onClose={() => setIosHelp(false)} />
    </header>
  )
}

function ProfileDialog({ onClose }: { onClose: () => void }) {
  const { profile, refreshProfile } = useAuth()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [busy, setBusy] = useState(false)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.from('profiles').update({ full_name: name.trim() || null }).eq('id', profile!.id)
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    await refreshProfile()
    toast.success('Profile updated')
    onClose()
  }
  return (
    <Dialog open onClose={onClose} title="Your profile" description="This name is shown to people in your books.">
      <form onSubmit={save} className="space-y-4">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="Email"><Input value={profile?.email ?? ''} disabled className="bg-zinc-50 text-zinc-500" /></Field>
        <Button variant="primary" className="w-full" loading={busy}>Save</Button>
      </form>
    </Dialog>
  )
}
