import { db, schemaVersion, type Attachment, type Database, type Json, type Metadata, type RecordEntry } from './db'

export interface Snapshot {
  records: RecordEntry[]
  attachments: Attachment[]
  metadata: Metadata[]
}
export const lastBackupKey = 'lastBackupAt'

function encode(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Could not read attachment.'))
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.readAsDataURL(blob)
  })
}

export async function exportBackup(database: Database = db) {
  const snapshot = await database.transaction('r', database.records, database.attachments, database.metadata, async () => ({
    records: await database.records.toArray(),
    attachments: await database.attachments.toArray(),
    metadata: await database.metadata.toArray(),
  }))
  return encodeSnapshot(snapshot)
}

export async function encodeSnapshot(snapshot: Snapshot, format = 'lancer-backup') {
  const attachments = await Promise.all(snapshot.attachments.map(async ({ blob, ...file }) => ({
    ...file, base64: await encode(blob),
  })))
  const exportedAt = new Date().toISOString()
  const document = { ...snapshot, attachments, format, formatVersion: 1, schemaVersion, exportedAt }
  return { blob: new Blob([JSON.stringify(document)], { type: 'application/json' }), exportedAt }
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function date(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function json(value: unknown): value is Json {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(json)
  return object(value) && Object.values(value).every(json)
}

function common(value: unknown): value is Record<string, unknown> & Pick<RecordEntry, 'id' | 'moduleId' | 'createdAt' | 'deletedAt'> {
  return object(value) && typeof value.id === 'string' && value.id.length > 0 &&
    typeof value.moduleId === 'string' && value.moduleId.length > 0 &&
    date(value.createdAt) && (value.deletedAt === null || date(value.deletedAt))
}

function parseRecord(value: unknown): RecordEntry {
  if (!common(value) || typeof value.title !== 'string' || !json(value.data)) throw new Error('Invalid record.')
  const { id, moduleId, createdAt, deletedAt, title, data } = value
  return { id, moduleId, createdAt, deletedAt, title, data }
}

function parseAttachment(value: unknown): Attachment {
  if (!common(value) || typeof value.recordId !== 'string' || typeof value.name !== 'string' ||
    typeof value.mime !== 'string' || typeof value.size !== 'number' ||
    !Number.isSafeInteger(value.size) || value.size < 0 || typeof value.base64 !== 'string') {
    throw new Error('Invalid attachment.')
  }
  const { id, moduleId, createdAt, deletedAt, recordId, name, mime, size, base64 } = value
  const binary = Uint8Array.from(atob(base64), character => character.charCodeAt(0))
  if (binary.length !== size) throw new Error('Attachment size does not match its contents.')
  return { id, moduleId, createdAt, deletedAt, recordId, name, mime, size, blob: new Blob([binary], { type: mime }) }
}

function assertUnique<T>(items: T[], key: (item: T) => string) {
  if (new Set(items.map(key)).size !== items.length) throw new Error('Duplicate IDs or keys in backup.')
}

export async function validateBackup(file: Blob, format = 'lancer-backup'): Promise<Snapshot> {
  const value: unknown = JSON.parse(await file.text())
  if (!object(value) || value.format !== format || value.formatVersion !== 1 ||
    ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, schemaVersion].some(version => version === value.schemaVersion) || !date(value.exportedAt)) {
    throw new Error('Unsupported Lancer backup format or database version.')
  }
  if (!Array.isArray(value.records) || !Array.isArray(value.attachments) || !Array.isArray(value.metadata)) {
    throw new Error('Backup is missing database tables.')
  }
  const records = value.records.map(parseRecord)
  const attachments = value.attachments.map(parseAttachment)
  const metadata = value.metadata.map((entry: unknown) => {
    if (!object(entry) || typeof entry.key !== 'string' || typeof entry.value !== 'string' ||
      (entry.key === lastBackupKey && !date(entry.value))) throw new Error('Invalid backup metadata.')
    return { key: entry.key, value: entry.value }
  })
  assertUnique(records, record => record.id)
  assertUnique(attachments, file => file.id)
  assertUnique(metadata, entry => entry.key)
  const parents = new Map(records.map(record => [record.id, record.moduleId]))
  if (attachments.some(file => parents.get(file.recordId) !== file.moduleId)) {
    throw new Error('An attachment references a missing record or a different module.')
  }
  return { records, attachments, metadata }
}

// Merge only new entries. Add operations and conflict checks run in one transaction.
export async function restoreBackup(snapshot: Snapshot, database: Database = db) {
  await database.transaction('rw', database.records, database.attachments, database.metadata, async () => {
    const [records, attachments, metadata] = await Promise.all([
      database.records.bulkGet(snapshot.records.map(record => record.id)),
      database.attachments.bulkGet(snapshot.attachments.map(file => file.id)),
      database.metadata.bulkGet(snapshot.metadata.map(entry => entry.key)),
    ])
    const metadataConflict = metadata.some((entry, index) =>
      entry && entry.key !== lastBackupKey && entry.value !== snapshot.metadata[index].value,
    )
    if (records.some(Boolean) || attachments.some(Boolean) || metadataConflict) {
      throw new Error('This backup overlaps with existing data. No records were imported.')
    }
    await database.records.bulkAdd(snapshot.records)
    await database.attachments.bulkAdd(snapshot.attachments)
    await database.metadata.bulkAdd(snapshot.metadata.filter((_, index) => !metadata[index]))
  })
}







