import { db, type Database, type RecordEntry } from '../../data/db'
import { createLibrary } from '../../data/library'
import {
  byOrder, emptyFields, isLabel, isSubtask, isTask, nextDates,
  type Frequency, type LabelKind, type Subtask, type Task, type TaskData, type TaskFields,
} from './model'

export function createChecklist(database: Database) {
  const shared = createLibrary(database)
  const records = database.records
  const all = () => records.where('moduleId').equals('checklist').toArray()
  const children = (parentId: string) => records.where('data.parentId').equals(parentId).toArray()
  const now = () => new Date().toISOString()

  function title(value: string) {
    const cleaned = value.trim()
    if (!cleaned) throw new Error('Enter a title.')
    return cleaned
  }

  function make(name: string, data: RecordEntry['data'], id = crypto.randomUUID() as string): RecordEntry {
    return { id, moduleId: 'checklist', title: title(name), data, createdAt: now(), deletedAt: null }
  }

  async function getTask(id: string) {
    const record = await records.get(id)
    if (!record || !isTask(record) || record.deletedAt) throw new Error('This task is unavailable.')
    return record
  }

  async function getSubtask(id: string) {
    const record = await records.get(id)
    if (!record || !isSubtask(record) || record.deletedAt) throw new Error('This subtask is unavailable.')
    await getTask(record.data.parentId)
    return record
  }

  async function nextTaskOrder() {
    return (await all()).filter(isTask).reduce((max, task) => Math.max(max, task.data.order), 0) + 1
  }

  async function copySubtasks(source: Task, targetId: string) {
    const copies = (await children(source.id)).filter(isSubtask).filter(item => !item.deletedAt)
      .map(item => make(item.title, { ...item.data, parentId: targetId, completedAt: null, updatedAt: now() }))
    await records.bulkAdd(copies)
  }

  return {
    async listTasks() {
      return (await records.where('[moduleId+data.kind]').equals(['checklist', 'task']).toArray())
        .filter(isTask).filter(task => !task.deletedAt)
    },
    async list() {
      const entries = await all()
      return {
        tasks: entries.filter(isTask).filter(task => !task.deletedAt),
        subtasks: entries.filter(isSubtask).sort(byOrder),
        labels: entries.filter(isLabel).sort((a, b) => a.title.localeCompare(b.title)),
      }
    },
    create(name: string, fields: Partial<TaskFields> = {}, roadmapSource?: { roadmapId: string; nodeId: string }) {
      return database.transaction('rw', records, async () => records.add(make(name, {
        ...emptyFields, ...fields, roadmapSource: roadmapSource ?? null, kind: 'task', order: await nextTaskOrder(), updatedAt: now(), completedAt: null, recurrence: null,
      })))
    },
    editBasics(id: string, name: string, due: string) {
      return database.transaction('rw', records, async () => {
        const task = await getTask(id)
        const { scheduled, recurrence } = task.data
        const rule = recurrence && !scheduled && due && due !== task.data.due
          ? { ...recurrence, anchorDay: Number(due.slice(-2)) }
          : recurrence
        await records.put({ ...task, title: title(name), data: { ...task.data, due, recurrence: rule, updatedAt: now() } })
      })
    },
    edit(id: string, name: string, fields: TaskFields, frequency: Frequency | '', interval: number) {
      return database.transaction('rw', records, async () => {
        const task = await getTask(id)
        if (frequency === 'Custom' && (!Number.isInteger(interval) || interval < 1 || interval > 3650)) {
          throw new Error('Choose a repeat interval from 1 to 3650 days.')
        }
        if (frequency && !fields.scheduled && !fields.due) throw new Error('Set a scheduled or due date for recurrence.')
        const base = fields.scheduled || fields.due
        const existing = task.data.recurrence
        const sameAnchor = base === (task.data.scheduled || task.data.due)
        const recurrence = frequency ? {
          frequency, interval: frequency === 'Custom' ? interval : 1,
          seriesId: existing?.seriesId ?? crypto.randomUUID(),
          anchorDay: existing && sameAnchor ? existing.anchorDay : Number(base.slice(-2)),
        } : null
        await records.put({ ...task, title: title(name), data: { ...task.data, ...fields, recurrence, updatedAt: now() } })
      })
    },
    complete(id: string, done: boolean) {
      return database.transaction('rw', records, async () => {
        const task = await getTask(id)
        if (Boolean(task.data.completedAt) === done) return
        await records.put({ ...task, data: { ...task.data, completedAt: done ? now() : null, updatedAt: now() } })
        const rule = task.data.recurrence
        if (!done || !rule || (!task.data.scheduled && !task.data.due)) return
        const { scheduled, due, anchor } = nextDates(task.data, rule)
        // One successor per occurrence, even after reopening or changing its schedule.
        const successor = await records.where('data.predecessorId').equals(task.id).first()
        if (successor) return
        const idForDate = 'repeat:' + rule.seriesId + ':' + anchor
        if (await records.get(idForDate)) return
        const data: TaskData = {
          ...task.data, scheduled, due, completedAt: null, updatedAt: now(), order: await nextTaskOrder(),
        }
        await records.add(make(task.title, { ...data, predecessorId: task.id }, idForDate))

        await copySubtasks(task, idForDate)
      })
    },
    duplicate(id: string) {
      const attachments = database.attachments
      return database.transaction('rw', records, attachments, async () => {
        const source = await getTask(id)
        const copy = make(source.title + ' (copy)', {
          ...source.data, predecessorId: null, completedAt: null, updatedAt: now(), order: await nextTaskOrder(),
          recurrence: source.data.recurrence ? { ...source.data.recurrence, seriesId: crypto.randomUUID() } : null,
        })
        await records.add(copy)
        await copySubtasks(source, copy.id)
        const files = await shared.listAttachments(source.id)
        await attachments.bulkAdd(files.map(file => ({ ...file, id: crypto.randomUUID(), recordId: copy.id, createdAt: now() })))
        return copy.id
      })
    },
    addSubtask(parentId: string, name: string) {
      return database.transaction('rw', records, async () => {
        await getTask(parentId)
        const order = (await children(parentId)).filter(isSubtask).reduce((max, item) => Math.max(max, item.data.order), 0) + 1
        await records.add(make(name, { kind: 'subtask', parentId, order, completedAt: null, updatedAt: now() }))
      })
    },
    editSubtask(id: string, changes: { title: string } | { completed: boolean }) {
      return database.transaction('rw', records, async () => {
        const entry = await getSubtask(id)
        await records.put({
          ...entry,
          title: 'title' in changes ? title(changes.title) : entry.title,
          data: { ...entry.data, updatedAt: now(), completedAt: 'completed' in changes ?
            (changes.completed ? now() : null) : entry.data.completedAt },
        })
      })
    },
    move(kind: 'task' | 'subtask', visibleIds: string[], sourceId: string, targetId: string) {
      return database.transaction('rw', records, async () => {
        const entries = (await records.bulkGet(visibleIds))
          .filter((entry): entry is RecordEntry => !!entry && !entry.deletedAt)
          .filter(entry => kind === 'task' ? isTask(entry) : isSubtask(entry))
          .filter((entry): entry is Task | Subtask => isTask(entry) || isSubtask(entry))
          .sort(byOrder)
        const from = entries.findIndex(entry => entry.id === sourceId)
        const to = entries.findIndex(entry => entry.id === targetId)
        if (from < 0 || to < 0 || from === to) return
        const slots = entries.map(entry => entry.data.order)
        const [source] = entries.splice(from, 1)
        entries.splice(to, 0, source)
        await records.bulkPut(entries.map((entry, index) => entry.data.order === slots[index] ? entry : {
          ...entry, data: { ...entry.data, order: slots[index], updatedAt: now() },
        }))
      })
    },
    saveLabel(kind: LabelKind, name: string, id?: string) {
      return database.transaction('rw', records, async () => {
        const cleaned = title(name)
        const labels = (await all()).filter(isLabel)
        if (labels.some(label => !label.deletedAt && label.id !== id && label.data.kind === kind &&
          label.title.toLowerCase() === cleaned.toLowerCase())) throw new Error('That name is already in use.')
        if (!id) return records.add(make(cleaned, { kind }))
        const existing = labels.find(label => label.id === id && label.data.kind === kind && !label.deletedAt)
        if (!existing) throw new Error('This label is unavailable.')
        return records.put({ ...existing, title: cleaned })
      })
    },
  }
}

export const checklist = createChecklist(db)






