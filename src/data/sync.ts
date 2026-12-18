import { createClient } from '@supabase/supabase-js'
import { db, type Attachment, type RecordEntry } from './db'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = url && key ? createClient(url, key) : null
const bucket = 'lancer-attachments'
const accountKey = 'lancer-sync-account'
const baselineKey = (userId: string) => 'lancer-sync-baseline:' + userId
type Kind = 'record' | 'attachment'
type LocalItem = { kind: Kind; id: string; hash: string; value: RecordEntry | Attachment; blobHash?: string }
type RemoteItem = { user_id: string; kind: Kind; item_id: string; content_hash: string | null; payload: unknown; revision: number }
type Baseline = Record<string, { hash: string | null; revision: number }>
export type SyncStatus = { state: 'unconfigured' | 'signed-out' | 'syncing' | 'synced' | 'error'; detail: string }
let status: SyncStatus = { state: supabase ? 'signed-out' : 'unconfigured', detail: supabase ? 'Sign in to sync across devices.' : 'Cloud sync is not configured.' }
const listeners = new Set<(value: SyncStatus) => void>()
let active: Promise<void> | null = null

function publish(next: SyncStatus) {
  status = next
  for (const listener of listeners) listener(next)
}
export function subscribeSync(listener: (value: SyncStatus) => void) {
  listeners.add(listener)
  listener(status)
  return () => { listeners.delete(listener) }
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    return '{' + entries.map(([name, item]) => JSON.stringify(name) + ':' + canonical(item)).join(',') + '}'
  }
  return JSON.stringify(value)
}
async function sha256(value: string | ArrayBuffer) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}
function itemKey(kind: Kind, id: string) { return kind + ':' + id }
async function describeRecord(value: RecordEntry): Promise<LocalItem> {
  return { kind: 'record', id: value.id, hash: await sha256(canonical(value)), value }
}
async function describeAttachment(value: Attachment): Promise<LocalItem> {
  const { blob, ...fields } = value
  const blobHash = await sha256(await blob.arrayBuffer())
  return { kind: 'attachment', id: value.id, hash: await sha256(canonical(fields) + blobHash), value, blobHash }
}
async function currentItem(kind: Kind, id: string) {
  if (kind === 'record') { const value = await db.records.get(id); return value ? describeRecord(value) : undefined }
  const value = await db.attachments.get(id)
  return value ? describeAttachment(value) : undefined
}
async function localItems() {
  const [records, attachments] = await db.transaction('r', db.records, db.attachments, async () =>
    Promise.all([db.records.toArray(), db.attachments.toArray()]))
  const items = new Map<string, LocalItem>()
  await Promise.all(records.map(async value => { items.set(itemKey('record', value.id), await describeRecord(value)) }))
  await Promise.all(attachments.map(async value => { items.set(itemKey('attachment', value.id), await describeAttachment(value)) }))
  return items
}
async function remoteItems(userId: string) {
  if (!supabase) throw new Error('Cloud sync is not configured.')
  const items = new Map<string, RemoteItem>()
  for (let start = 0; ; start += 500) {
    const { data, error } = await supabase.from('lancer_items').select('user_id,kind,item_id,content_hash,payload,revision')
      .eq('user_id', userId).order('kind').order('item_id').range(start, start + 499)
    if (error) throw error
    for (const row of data as RemoteItem[]) items.set(itemKey(row.kind, row.item_id), row)
    if (!data || data.length < 500) break
  }
  return items
}
async function push(userId: string, local: LocalItem | undefined, remote: RemoteItem | undefined, kind: Kind, id: string) {
  if (!supabase) throw new Error('Cloud sync is not configured.')
  let payload: unknown = local?.value ?? null
  if (local?.kind === 'attachment') {
    if (!local.blobHash) throw new Error('Attachment content hash is missing.')
    const file = local.value as Attachment
    const path = [userId, file.id, local.blobHash].join('/')
    const { error } = await supabase.storage.from(bucket).upload(path, file.blob, { contentType: file.mime || 'application/octet-stream', upsert: false })
    if (error && Number(error.statusCode) !== 409) throw error
    const { blob: _blob, ...fields } = file
    payload = { ...fields, path }
  }
  const row = { user_id: userId, kind, item_id: id, content_hash: local?.hash ?? null, payload, revision: (remote?.revision ?? 0) + 1 }
  if (!remote) {
    const { error } = await supabase.from('lancer_items').insert(row)
    if (error) throw error
  } else {
    const { data, error } = await supabase.from('lancer_items').update(row)
      .eq('user_id', userId).eq('kind', kind).eq('item_id', id).eq('revision', remote.revision).select('revision').maybeSingle()
    if (error) throw error
    if (!data) throw new Error('Another device changed this item. Sync again to review the newer version.')
  }
  return { hash: local?.hash ?? null, revision: row.revision }
}
async function pull(remote: RemoteItem | undefined, kind: Kind, id: string, expectedLocalHash: string | null) {
  if (!supabase) throw new Error('Cloud sync is not configured.')
  if (((await currentItem(kind, id))?.hash ?? null) !== expectedLocalHash) throw new Error('Local data changed during sync. Try again.')
  if (!remote?.payload) {
    if (kind === 'record') await db.records.delete(id)
    else await db.attachments.delete(id)
    return
  }
  if (kind === 'record') {
    const row = remote.payload as RecordEntry
    if (row.id !== id || typeof row.moduleId !== 'string' || typeof row.title !== 'string') throw new Error('A cloud record is invalid.')
    await db.records.put(row)
  } else {
    const fields = remote.payload as Omit<Attachment, 'blob'> & { path: string }
    if (fields.id !== id || typeof fields.path !== 'string' || !fields.path.startsWith(remote.user_id + '/')) throw new Error('A cloud attachment is invalid.')
    const { data, error } = await supabase.storage.from(bucket).download(fields.path)
    if (error || !data) throw error ?? new Error('Could not download an attachment.')
    if (((await currentItem(kind, id))?.hash ?? null) !== expectedLocalHash) throw new Error('Local data changed during sync. Try again.')
    const { path: _path, ...entry } = fields
    await db.attachments.put({ ...entry, blob: data })
  }
}
async function performSync() {
  if (!supabase) throw new Error('Cloud sync is not configured.')
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  if (!session) { publish({ state: 'signed-out', detail: 'Sign in to sync across devices.' }); return }
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError) throw authError
  if (!user) throw new Error('Could not verify the signed-in account.')
  await db.open()
  const bound = await db.metadata.get(accountKey)
  if (bound && bound.value !== user.id) throw new Error('This browser already contains data linked to a different sync account. Use a separate browser profile.')
  if (!bound) await db.metadata.put({ key: accountKey, value: user.id })
  publish({ state: 'syncing', detail: 'Syncing…' })
  const saved = await db.metadata.get(baselineKey(user.id))
  const baseline: Baseline = saved ? JSON.parse(saved.value) : {}
  const [local, remote] = await Promise.all([localItems(), remoteItems(user.id)])
  const keys = new Set([...local.keys(), ...remote.keys(), ...Object.keys(baseline)])
  const conflicts: string[] = []
  const actions: { key: string; kind: Kind; id: string; direction: 'push' | 'pull'; local?: LocalItem; remote?: RemoteItem }[] = []
  const next: Baseline = {}
  for (const entry of keys) {
    const divider = entry.indexOf(':')
    const kind = entry.slice(0, divider) as Kind, id = entry.slice(divider + 1)
    const mine = local.get(entry), theirs = remote.get(entry), prior = baseline[entry]
    const localHash = mine?.hash ?? null, remoteHash = theirs?.content_hash ?? null, baseHash = prior?.hash ?? null
    const localChanged = localHash !== baseHash, remoteChanged = remoteHash !== baseHash
    if (localChanged && remoteChanged && localHash !== remoteHash) { conflicts.push(entry); continue }
    if (localChanged && localHash !== remoteHash) actions.push({ key: entry, kind, id, direction: 'push', local: mine, remote: theirs })
    else if (remoteChanged && localHash !== remoteHash) actions.push({ key: entry, kind, id, direction: 'pull', local: mine, remote: theirs })
    else if (theirs) next[entry] = { hash: remoteHash, revision: theirs.revision }
  }
  if (conflicts.length) throw new Error(conflicts.length + ' item(s) changed on both devices. Export a backup from each device before resolving the conflict.')
  actions.sort((a, b) => (a.kind === 'record' ? 0 : 1) - (b.kind === 'record' ? 0 : 1))
  for (const action of actions) {
    const fresh = await currentItem(action.kind, action.id)
    if ((fresh?.hash ?? null) !== (action.local?.hash ?? null)) throw new Error('Local data changed during sync. Try again.')
    if (action.direction === 'push') next[action.key] = await push(user.id, action.local, action.remote, action.kind, action.id)
    else {
      await pull(action.remote, action.kind, action.id, action.local?.hash ?? null)
      if (action.remote) next[action.key] = { hash: action.remote.content_hash, revision: action.remote.revision }
    }
  }
  await db.metadata.put({ key: baselineKey(user.id), value: JSON.stringify(next) })
  publish({ state: 'synced', detail: 'Synced ' + new Date().toLocaleTimeString(undefined, { timeStyle: 'short' }) })
}
export function syncNow() {
  if (!supabase) return Promise.resolve()
  if (!active) active = performSync().catch(error => {
    publish({ state: 'error', detail: error instanceof Error ? error.message : String(error) })
  }).finally(() => { active = null })
  return active
}
export function startSync() {
  if (!supabase) return () => {}
  const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') publish({ state: 'signed-out', detail: 'Sign in to sync across devices.' })
    else window.setTimeout(() => { void syncNow() }, 0)
  })
  const onVisible = () => { if (document.visibilityState === 'visible') void syncNow() }
  const onOnline = () => { void syncNow() }
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  const timer = window.setInterval(() => { void syncNow() }, 60_000)
  void syncNow()
  return () => {
    subscription.unsubscribe()
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisible)
    window.clearInterval(timer)
  }
}
