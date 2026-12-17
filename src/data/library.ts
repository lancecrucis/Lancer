import { db, type Attachment, type Database, type RecordEntry } from './db'

export function createLibrary(database: Database) {
  return {
    createRecord(input: Pick<RecordEntry, 'moduleId' | 'title' | 'data'>) {
      const record = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString(), deletedAt: null }
      return database.records.add(record)
    },
    listRecords(moduleId: string) {
      return database.records.where('moduleId').equals(moduleId).filter(record => !record.deletedAt).toArray()
    },
    async listAttachments(recordId: string) {
      return database.transaction('r', database.records, database.attachments, async () => {
        const parent = await database.records.get(recordId)
        if (!parent || parent.deletedAt) return []
        return database.attachments.where('recordId').equals(recordId).filter(file => !file.deletedAt).toArray()
      })
    },
    addAttachment(recordId: string, file: File) {
      return database.transaction('rw', database.records, database.attachments, async () => {
        const parent = await database.records.get(recordId)
        if (!parent || parent.deletedAt) throw new Error('The record must exist and be active.')
        return database.attachments.add({
          id: crypto.randomUUID(), moduleId: parent.moduleId, recordId,
          name: file.name, mime: file.type, size: file.size, blob: file,
          createdAt: new Date().toISOString(), deletedAt: null,
        })
      })
    },
    async listTrash() {
      return database.transaction('r', database.records, database.attachments, async () => {
        const [records, attachments] = await Promise.all([
          database.records.filter(record => record.deletedAt !== null).toArray(),
          database.attachments.filter(file => file.deletedAt !== null).toArray(),
        ])
        return { records, attachments }
      })
    },
    async setTrashed(kind: 'record' | 'attachment', id: string, trashed: boolean) {
      const deletedAt = trashed ? new Date().toISOString() : null
      if (kind === 'record') {
        const updated = await database.records.update(id, { deletedAt })
        if (!updated) throw new Error('Record not found.')
        return
      }
      await database.transaction('rw', database.records, database.attachments, async () => {
        const file = await database.attachments.get(id)
        if (!file) throw new Error('Attachment not found.')
        const parent = await database.records.get(file.recordId)
        if (!trashed && (!parent || parent.deletedAt)) throw new Error('Restore the parent record first.')
        await database.attachments.update(id, { deletedAt })
      })
    },
  }
}

export const library = createLibrary(db)

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function attachmentPreview(file: Attachment) {
  if (file.mime.startsWith('image/')) return 'image'
  if (file.mime.startsWith('audio/')) return 'audio'
  if (file.mime.startsWith('video/')) return 'video'
  if (file.mime === 'application/pdf') return 'pdf'
  return null
}

