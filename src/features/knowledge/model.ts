import { db, type Database, type RecordEntry } from '../../data/db'
import { createLibrary } from '../../data/library'
import { pathFor } from '../../app/registry'

type Fields = { description: string; category: string; tags: string[] }
type Flags = { favorite: boolean; pinned: boolean; archived: boolean }
export type KnowledgeRecord<T extends Fields> = Omit<RecordEntry, 'data'> & {
  data: T & Flags & { kind: string; updatedAt: string }
}

export const statuses = ['Want to Learn', 'Currently Learning', 'On Hold', 'Completed'] as const
export type LearningStatus = typeof statuses[number]
export type LearningFields = Fields & {
  status: LearningStatus; progress: number; startDate: string; targetDate: string; completionDate: string
  resources: string[]; notes: string; roadmapId: string
}
export type Reference = { id: string; term: string; explanation: string; example: string; code: string }
export type Section = { id: string; title: string; entries: Reference[] }
export type CheatFields = Fields & { entries: Reference[]; sections: Section[] }
export type FormulaFields = Fields & {
  expression: string; format: 'text' | 'latex'; subject: string; topic: string; variables: string
  units: string; examples: string; conditions: string; source: string; resources: string[]
}

function createStore<T extends Fields>(
  moduleId: string, kind: string, validate: (fields: T) => T = fields => fields, database: Database = db,
) {
  const { records, attachments } = database
  const library = createLibrary(database)
  function isItem(record: RecordEntry): record is KnowledgeRecord<T> {
    const { data } = record
    return record.moduleId === moduleId && data !== null && typeof data === 'object' && !Array.isArray(data) && data.kind === kind
  }
  async function read(id: string) {
    const record = await records.get(id)
    return record && isItem(record) && !record.deletedAt ? record : undefined
  }
  async function requireItem(id: string) {
    const record = await read(id)
    if (!record) throw new Error('This record is unavailable. It may be in Trash.')
    return record
  }
  return {
    moduleId,
    read,
    async list() {
      return (await library.listRecords(moduleId)).filter(isItem)
    },
    async byRoadmap(id: string) {
      return (await records.where('[moduleId+data.roadmapId]').equals([moduleId, id]).toArray())
        .filter(isItem).filter(record => !record.deletedAt)
    },
    save(title: string, fields: T, id?: string) {
      return database.transaction('rw', records, async () => {
        const name = title.trim()
        if (!name) throw new Error('Enter a title.')
        const values = validate(fields)
        const updatedAt = new Date().toISOString()
        if (!id) return library.createRecord({
          moduleId, title: name,
          data: { ...values, kind, updatedAt, favorite: false, pinned: false, archived: false },
        })
        const record = await requireItem(id)
        await records.put({ ...record, title: name, data: { ...record.data, ...values, updatedAt } })
        return id
      })
    },
    toggle(id: string, flag: keyof Flags) {
      return database.transaction('rw', records, async () => {
        const record = await requireItem(id)
        await records.put({ ...record, data: { ...record.data, [flag]: !record.data[flag], updatedAt: new Date().toISOString() } })
      })
    },
    duplicate(id: string) {
      return database.transaction('rw', records, attachments, async () => {
        const record = await requireItem(id)
        const files = await library.listAttachments(id)
        const timestamp = new Date().toISOString()
        const copyId = await library.createRecord({
          moduleId, title: record.title + ' (copy)',
          data: { ...record.data, pinned: false, archived: false, updatedAt: timestamp },
        })
        await attachments.bulkAdd(files.map(file => ({
          ...file, id: crypto.randomUUID(), recordId: copyId, createdAt: timestamp,
        })))
        return copyId
      })
    },
  }
}
export type KnowledgeStore<T extends Fields> = ReturnType<typeof createStore<T>>

export const learningItems = createStore<LearningFields>('learning-tracker', 'learning-item', fields => {
  if (!statuses.includes(fields.status)) throw new Error('Choose a learning status.')
  const progress = fields.status === 'Completed' ? 100 : fields.progress
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) throw new Error('Enter progress from 0 to 100.')
  return { ...fields, progress }
})
export const cheatSheets = createStore<CheatFields>('cheat-sheet-maker', 'cheat-sheet')
export const formulas = createStore<FormulaFields>('formula-saver', 'formula', fields => {
  if (!fields.expression.trim()) throw new Error('Enter a formula expression.')
  return fields
})

export function itemPath(moduleId: string, id: string) {
  return pathFor(moduleId) + '?' + new URLSearchParams({ item: id })
}

export function webUrl(value: string) {
  try {
    const parsed = new URL(value)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href
  } catch {
    // Invalid links are displayed as text when read from an imported backup.
  }
}

export function resourceUrls(value: string) {
  const urls = [...new Set(value.split(/\r?\n/).map(line => line.trim()).filter(Boolean))]
  if (urls.some(url => !webUrl(url))) throw new Error('Enter one HTTP or HTTPS link per line.')
  return urls
}
