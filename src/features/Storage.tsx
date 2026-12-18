import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, errorMessage } from '../data/db'
import { exportBackup, lastBackupKey, restoreBackup, validateBackup } from '../data/backup'
import { downloadBlob } from '../data/library'
import { button, Modal } from '../app/ui'
import { shortcuts } from '../app/shortcuts'
import { captureShortcut, captureShortcutKey, captureShortcuts } from '../app/captureShortcut'
import { Feedback, Field, useAction } from './checklist/controls'
import { input } from '../app/ui'
import { supabase } from '../data/sync'

const formatSize = (size: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(size / (1024 ** 2)) + ' MiB'

export function AccountAccess() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signedIn, setSignedIn] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!supabase) return
    let active = true
    const client = supabase
    void client.auth.getUser().then(({ data }) => { if (active) setSignedIn(data.user?.email ?? null) })
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (active) setSignedIn(session?.user.email ?? null)
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [])
  async function logIn(event: React.FormEvent) {
    event.preventDefault()
    if (!supabase || !email.trim() || !password) return
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setMessage(error ? error.message : '')
    setBusy(false)
  }
  async function sendPasswordSetup() {
    if (!supabase || !email.trim()) { setMessage('Enter your email first.'); return }
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin + '/reset-password',
    })
    setMessage(error ? error.message : 'Check your email for a secure password setup link.')
    setBusy(false)
  }
  async function signOut() {
    if (!supabase) return
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.signOut()
    if (error) setMessage(error.message)
    setBusy(false)
  }
  return <section className="space-y-5">
    {!supabase ? <p role="alert" className="text-sm">Login is unavailable on this deployment.</p> : signedIn ? <div className="space-y-4 text-sm">
      <p>Signed in as <strong>{signedIn}</strong></p>
      <button className={button} type="button" onClick={() => void signOut()} disabled={busy}>Sign out</button>
    </div> : <form className="space-y-3" onSubmit={event => void logIn(event)}>
      <label className="block text-sm">Email<input className={'mt-1 ' + input} type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label className="block text-sm">Password<input className={'mt-1 ' + input} type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
      <button className={button} type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      <button className="block text-sm text-neutral-600 underline underline-offset-4 hover:text-neutral-950" type="button" disabled={busy} onClick={() => void sendPasswordSetup()}>Set or reset password</button>
    </form>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>
}

function StorageUsage({ revision = 0 }: { revision?: number }) {
  const [estimate, setEstimate] = useState<StorageEstimate | null>()
  useEffect(() => {
    let active = true
    async function read() {
      try {
        const value = await navigator.storage?.estimate?.()
        if (active) setEstimate(value ?? null)
      } catch {
        if (active) setEstimate(null)
      }
    }
    void read()
    return () => { active = false }
  }, [revision])
  const nearlyFull = estimate?.usage !== undefined && estimate.quota !== undefined && estimate.quota > 0 && estimate.usage / estimate.quota >= 0.9
  return <div className="space-y-1"><p>Estimated browser storage: {estimate === undefined ? 'Checking…' :
    estimate?.usage === undefined ? 'Unavailable' : formatSize(estimate.usage) +
    (estimate.quota === undefined ? '' : ' used of ' + formatSize(estimate.quota))}</p>
    {estimate === null && <p role="status" className="text-sm text-amber-800">Storage estimates are unavailable in this browser. Keep regular backups.</p>}
    {nearlyFull && <p role="alert" className="text-sm text-red-700">Browser storage is nearly full. Download a backup and free space before adding large files.</p>}
  </div>
}

export function Settings() {
  const preference = useLiveQuery(() => db.metadata.get(captureShortcutKey))
  const action = useAction()
  return (
    <div className="space-y-6">
      <StorageUsage />
      <section>
        <h2 className="mb-2 font-semibold">Keyboard shortcuts</h2>
        <div className="mb-3 max-w-xs">
          <Field label="Quick Capture shortcut">
            <select className={input} value={captureShortcut(preference?.value).id} disabled={action.busy}
              onChange={event => {
                const value = event.target.value
                void action.run(() => db.metadata.put({ key: captureShortcutKey, value }))
              }}>
              {captureShortcuts.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
            </select>
          </Field>
          <Feedback error={action.error} />
        </div>
        <dl className="divide-y divide-neutral-200 border-y border-neutral-200">
          {shortcuts.map(shortcut => (
            <div key={shortcut.label} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <dt>{shortcut.action}</dt>
              <dd><kbd className="rounded border border-neutral-300 px-2 py-1 text-xs">{shortcut.label}</kbd></dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}

export function Backup() {
  const last = useLiveQuery(() => db.metadata.get(lastBackupKey))
  const [pending, setPending] = useState<Awaited<ReturnType<typeof validateBackup>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>()
  const [revision, setRevision] = useState(0)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setFeedback(undefined)
    try {
      await action()
    } catch (error) {
      setFeedback({ text: errorMessage(error), error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-sm">
        <p>Last backup export: {last ? new Date(last.value).toLocaleString() : 'None recorded'}</p>
        <StorageUsage revision={revision} />
      </div>
      <section className="space-y-2 border-t border-neutral-200 pt-4">
        <h2 className="font-semibold">Export database</h2>
        <p className="text-sm">Download a JSON backup containing records, Trash, and attachment contents, including data from retired modules.</p>
        <button className={button} disabled={busy} onClick={() => void run(async () => {
          const { blob, exportedAt } = await exportBackup()
          downloadBlob(blob, 'lancer-backup-' + exportedAt.slice(0, 10) + '.json')
          await db.metadata.put({ key: lastBackupKey, value: exportedAt })
          setFeedback({ text: 'Backup download requested.', error: false })
        })}>Download backup</button>
      </section>
      <section className="space-y-2 border-t border-neutral-200 pt-4">
        <h2 className="font-semibold">Restore from a backup</h2>
        <p className="text-sm">Choose a backup to validate it. Restore adds records to this browser and rejects overlapping IDs.</p>
        <input aria-label="Choose backup file" type="file" accept=".json,application/json" disabled={busy}
          className="max-w-full text-sm file:mr-3 file:rounded file:border file:border-neutral-300 file:bg-white file:px-3 file:py-2"
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void run(async () => { setPending(await validateBackup(file)) })
          }} />
      </section>
      {busy && <p role="status">Working…</p>}
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className="border-l-2 border-neutral-500 pl-3">{feedback.text}</p>}
      {pending && <Modal title="Review backup import" close={() => setPending(null)}>
        <p className="mb-4">{pending.records.length} records and {pending.attachments.length} attachments passed validation.</p>
        <button className={button} onClick={() => {
          setPending(null)
          void run(async () => {
            await restoreBackup(pending)
            setRevision(value => value + 1)
            setFeedback({ text: 'Backup imported successfully.', error: false })
          })
        }}>Import backup</button>
      </Modal>}
    </div>
  )
}


