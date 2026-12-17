import Dexie, { type EntityTable } from 'dexie'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export interface RecordEntry {
  id: string
  moduleId: string
  title: string
  createdAt: string
  deletedAt: string | null
  data: Json
}
export interface Attachment {
  id: string
  moduleId: string
  recordId: string
  name: string
  mime: string
  size: number
  createdAt: string
  deletedAt: string | null
  blob: Blob
}
export interface Metadata {
  key: string
  value: string
}

export const schemaVersion = 16
export function createDatabase(name: string) {
  const database = new Dexie(name) as Dexie & {
    records: EntityTable<RecordEntry, 'id'>
    attachments: EntityTable<Attachment, 'id'>
    metadata: EntityTable<Metadata, 'key'>
  }
  database.version(1).stores({
    records: 'id, moduleId',
    attachments: 'id, recordId, moduleId',
    metadata: 'key',
  })
  database.version(2).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId',
  })
  database.version(3).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind]',
  })
  database.version(4).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId',
  })
  database.version(5).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey]',
  })
  database.version(6).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage',
  })
  database.version(7).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId',
  })
  database.version(8).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId]',
  })
  database.version(9).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId], [moduleId+data.order]',
  })
  database.version(10).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId], [moduleId+data.order], [moduleId+data.kind+data.startedAt]',
  })
  database.version(11).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId], [moduleId+data.order], [moduleId+data.kind+data.startedAt], [moduleId+data.status]',
  })
  database.version(12).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId], [moduleId+data.order], [moduleId+data.kind+data.startedAt], [moduleId+data.status], [moduleId+data.sourceInboxId]',
  })
  database.version(13).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId], [moduleId+data.order], [moduleId+data.kind+data.startedAt], [moduleId+data.status], [moduleId+data.sourceInboxId], [moduleId+data.workflowId]',
  })
  database.version(14).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId], [moduleId+data.order], [moduleId+data.kind+data.startedAt], [moduleId+data.status], [moduleId+data.sourceInboxId], [moduleId+data.workflowId], [moduleId+data.domain]',
  })
  database.version(15).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId], [moduleId+data.order], [moduleId+data.kind+data.startedAt], [moduleId+data.status], [moduleId+data.sourceInboxId], [moduleId+data.workflowId], [moduleId+data.domain], [moduleId+data.kind+data.updatedAt]',
  })
  database.version(16).stores({
    records: 'id, moduleId, data.parentId, data.predecessorId, [moduleId+data.kind], data.roadmapId, [moduleId+data.sourceKey], [moduleId+data.kind+data.start], data.origin.lineage, data.folderId, [moduleId+data.roadmapId], [moduleId+data.order], [moduleId+data.kind+data.startedAt], [moduleId+data.status], [moduleId+data.sourceInboxId], [moduleId+data.workflowId], [moduleId+data.domain], [moduleId+data.kind+data.updatedAt], [moduleId+data.kind+data.categoryId]',
  })
  return database
}

export const db = createDatabase('lancer')
export type Database = typeof db

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export async function initializeStorage() {
  await db.open()
  // Storage persistence is best effort. IndexedDB still works when permission is denied.
  void navigator.storage?.persist?.().catch(() => {})
}








