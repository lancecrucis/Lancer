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
import { subscribeSync, supabase, syncNow, type SyncStatus } from '../data/sync'
import { Link } from 'react-router'

const formatSize = (size: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(size / (1024 ** 2)) + ' MiB'

export function SyncAccount() {
  const [email, setEmail] = useState('')
  const [signedIn, setSignedIn] = useState<string | null>(null)
  const [status, setStatus] = useState<SyncStatus>({ state: supabase ? 'signed-out' : 'unconfigured', detail: '' })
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
    const unsubscribe = subscribeSync(value => { if (active) setStatus(value) })
    return () => { active = false; subscription.unsubscribe(); unsubscribe() }
  }, [])
  async function sendLink(event: React.FormEvent) {
    event.preventDefault()
    if (!supabase || !email.trim()) return
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin + '/settings', shouldCreateUser: false } })
    setMessage(error ? error.message : 'Check your email for the sign-in link, then open it on this device.')
    setBusy(false)
  }
  return <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4">
    <div><h2 className="font-semibold">Sync across devices</h2><p className="mt-1 text-sm text-neutral-600">Sign in with the same email on your computer and phone. Your records and attachments stay in this browser too.</p></div>
    {!supabase ? <p role="status" className="text-sm">Cloud sync needs a Supabase project configured for this deployment.</p> : signedIn ? <div className="space-y-3 text-sm">
      <p>Signed in as <strong>{signedIn}</strong></p>
      <p role={status.state === 'error' ? 'alert' : 'status'}>{status.detail}</p>
      <div className="flex flex-wrap gap-2"><button className={button} type="button" onClick={() => void syncNow()} disabled={status.state === 'syncing'}>Sync now</button><button className={button} type="button" onClick={() => void supabase?.auth.signOut()}>Sign out</button></div>
    </div> : <form className="flex flex-wrap items-end gap-2" onSubmit={event => void sendLink(event)}>
      <label className="min-w-52 flex-1 text-sm">Email<input className={'mt-1 ' + input} type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <button className={button} type="submit" disabled={busy}>Send sign-in link</button>
    </form>}
    {message && <p role="status" className="text-sm">{message}</p>}
    <p className="text-xs text-neutral-600">Sync needs an internet connection. Keep a <Link className="underline" to="/backup-and-restore">downloaded backup</Link> for recovery.</p>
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
      <SyncAccount />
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


