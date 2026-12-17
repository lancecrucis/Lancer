import { db, type Database, type RecordEntry } from '../../data/db'
import { createLibrary } from '../../data/library'
import { createChecklist } from '../checklist/service'
import type { TaskFields } from '../checklist/model'

export const captureTypes = ['Note', 'Task', 'Link', 'Idea', 'Goal', 'Reminder'] as const
export type CaptureType = typeof captureTypes[number]
export type Organization = { category: string; tags: string[] }
export type NoteFields = Organization & { title: string; content: string }
type Destination = { module: 'quick-notes' | 'checklist' | 'project-and-idea-incubator' | 'resource-vault' | 'bucket-list'; id: string }
type NoteData = Omit<NoteFields, 'title'> & {
  kind: 'note'; customTitle: string; pinned: boolean; favorite: boolean; archived: boolean
  updatedAt: string; taskId: string | null; sourceId: string | null
}
type InboxData = Organization & {
  kind: 'capture'; type: CaptureType; original: string; content: string; updatedAt: string; archived: boolean
  processedAt: string | null; destination: Destination | null
}
export type Note = Omit<RecordEntry, 'data'> & { data: NoteData }
export type CaptureItem = Omit<RecordEntry, 'data'> & { data: InboxData }

export function displayTitle(title: string, content: string, fallback = 'Untitled note') {
  return title.trim() || content.split(/\r?\n/).find(line => line.trim())?.trim().replace(/^#{1,6}\s+/, '').slice(0, 100) || fallback
}

export function parseTags(value: string) {
  return [...new Set(value.split(',').map(tag => tag.trim()).filter(Boolean))]
}

export function noteFields(note: Note): NoteFields {
  return { title: note.data.customTitle, content: note.data.content, category: note.data.category, tags: note.data.tags }
}

export function isNote(record: RecordEntry | undefined): record is Note {
  const data = record?.data
  return record?.moduleId === 'quick-notes' && !!data && typeof data === 'object' && !Array.isArray(data) && data.kind === 'note'
}

export function isCapture(record: RecordEntry | undefined): record is CaptureItem {
  const data = record?.data
  return record?.moduleId === 'inbox' && !!data && typeof data === 'object' && !Array.isArray(data) && data.kind === 'capture'
}

export function createCaptureService(database: Database) {
  const { records } = database
  const shared = createLibrary(database)
  const tasks = createChecklist(database)
  const now = () => new Date().toISOString()

  async function getNote(id: string) {
    const note = await records.get(id)
    if (!isNote(note) || note.deletedAt) throw new Error('This note is unavailable.')
    return note
  }

  async function getItem(id: string) {
    const item = await records.get(id)
    if (!isCapture(item) || item.deletedAt) throw new Error('This Inbox item is unavailable.')
    return item
  }

  function createNote(fields: Partial<NoteFields> = {}, sourceId: string | null = null) {
    const { title = '', content = '', category = '', tags = [] } = fields
    const data: NoteData = {
      kind: 'note', customTitle: title, content, category, tags, sourceId, taskId: null,
      pinned: false, favorite: false, archived: false, updatedAt: now(),
    }
    return shared.createRecord({ moduleId: 'quick-notes', title: displayTitle(title, content), data })
  }

  return {
    createNote,
    async listNotes() {
      return (await records.where('[moduleId+data.kind]').equals(['quick-notes', 'note']).toArray())
        .filter(isNote).filter(record => !record.deletedAt)
    },
    async listInbox() {
      return (await records.where('[moduleId+data.kind]').equals(['inbox', 'capture']).toArray())
        .filter(isCapture).filter(record => !record.deletedAt)
    },
    async capture(type: CaptureType, content: string) {
      if (!content.trim()) throw new Error('Enter something to capture.')
      if (type === 'Note') return { module: 'quick-notes', id: await createNote({ content }) } as const
      if (type === 'Task') return { module: 'checklist', id: await tasks.create(displayTitle('', content), { description: content }) } as const
      const data: InboxData = {
        kind: 'capture', type, original: content, content, category: '', tags: [], updatedAt: now(),
        processedAt: null, destination: null, archived: false,
      }
      return { module: 'inbox', id: await shared.createRecord({
        moduleId: 'inbox', title: displayTitle('', content, type), data,
      }) } as const
    },
    save(id: string, patch: Partial<NoteFields>) {
      return database.transaction('rw', records, async () => {
        const note = await getNote(id)
        const { title = note.data.customTitle, ...fields } = patch
        const data = { ...note.data, ...fields, customTitle: title, updatedAt: now() }
        await records.put({ ...note, title: displayTitle(title, data.content), data })
      })
    },
    setNoteFlag(id: string, key: 'pinned' | 'favorite' | 'archived', value: boolean) {
      return database.transaction('rw', records, async () => {
        const note = await getNote(id)
        await records.put({ ...note, data: { ...note.data, [key]: value, updatedAt: now() } })
      })
    },
    duplicate(id: string) {
      return database.transaction('rw', records, database.attachments, async () => {
        const note = await getNote(id)
        const copyId = await createNote(noteFields(note))
        const files = await shared.listAttachments(id)
        await database.attachments.bulkAdd(files.map(file => ({ ...file, id: crypto.randomUUID(), recordId: copyId, createdAt: now() })))
        return copyId
      })
    },
    editItem(id: string, fields: Organization & { content: string }) {
      return database.transaction('rw', records, async () => {
        const item = await getItem(id)
        if (!fields.content.trim()) throw new Error('Enter content for this item.')
        await records.put({
          ...item, title: displayTitle('', fields.content, item.data.type), data: { ...item.data, ...fields, updatedAt: now() },
        })
      })
    },
    archiveItem(id: string, archived: boolean) {
      return database.transaction('rw', records, async () => {
        const item = await getItem(id)
        await records.put({ ...item, data: { ...item.data, archived, updatedAt: now() } })
      })
    },
    itemToNote(id: string) {
      return database.transaction('rw', records, async () => {
        const item = await getItem(id)
        if (item.data.destination) {
          if (item.data.destination.module !== 'quick-notes') throw new Error('This capture was already converted.')
          return { module: 'quick-notes', id: item.data.destination.id } as const
        }
        const { content, category, tags } = item.data
        const destination = { module: 'quick-notes', id: await createNote({ content, category, tags }, id) } as const
        await records.put({ ...item, data: { ...item.data, destination, processedAt: now(), updatedAt: now() } })
        return destination
      })
    },
    toTask(source: 'note' | 'inbox', id: string, title: string, fields: Partial<TaskFields>) {
      return database.transaction('rw', records, async () => {
        if (source === 'note') {
          const note = await getNote(id)
          if (note.data.taskId) return { module: 'checklist', id: note.data.taskId } as const
          const taskId = await tasks.create(title, fields)
          await records.put({ ...note, data: { ...note.data, taskId, updatedAt: now() } })
          return { module: 'checklist', id: taskId } as const
        }
        const item = await getItem(id)
        if (item.data.destination) {
          if (item.data.destination.module !== 'checklist') throw new Error('This capture was already converted.')
          return { module: 'checklist', id: item.data.destination.id } as const
        }
        const destination = { module: 'checklist', id: await tasks.create(title, fields) } as const
        await records.put({ ...item, data: { ...item.data, destination, processedAt: now(), updatedAt: now() } })
        return destination
      })
    },
  }
}

export const captures = createCaptureService(db)


