import { db, type Json } from '../../data/db'
import { library } from '../../data/library'
import { checklist } from '../checklist/service'
import { learningItems, resourceUrls } from '../knowledge/model'
import { isEvent, isJob, jobStatuses, eventStatuses, type Check, type EventData,
  type JobData, type Opportunity, type OpportunityType } from './model'

const now = () => new Date().toISOString()
const moduleOf = (item: Opportunity) => item.moduleId as OpportunityType
function clean(title: string) {
  const value = title.trim()
  if (!value) throw new Error('Enter a title.')
  return value
}
function validateUrls(values: string[]) {
  resourceUrls(values.filter(Boolean).join('\n'))
}
function checkDates(values: string[]) {
  for (const value of values.filter(Boolean)) if (!Number.isFinite(Date.parse(value))) throw new Error('Enter valid dates and times.')
}
async function requireItem(id: string): Promise<Opportunity> {
  const record = await db.records.get(id)
  if (!record || record.deletedAt || (!isJob(record) && !isEvent(record))) throw new Error('Opportunity unavailable.')
  return record
}
type JobInput = Omit<JobData, 'kind' | 'favorite' | 'archived' | 'history' | 'checks' | 'taskLinks' | 'updatedAt' | 'imageId'>
type EventInput = Omit<EventData, 'kind' | 'favorite' | 'archived' | 'history' | 'checks' | 'taskLinks' | 'updatedAt' | 'imageId'>
async function save(module: OpportunityType, title: string, fields: JobInput | EventInput,
  id?: string) {
  validateUrls([...fields.resources, ...('postingUrl' in fields ? [fields.postingUrl, fields.applicationUrl] : [fields.website, fields.registrationUrl])])
  checkDates('deadline' in fields ? [fields.deadline, fields.appliedAt, ...fields.interviews] :
    [fields.start, fields.end, fields.registrationDeadline, fields.submissionDeadline, fields.resultDate])
  if (!(module === 'jobs-tracker' ? jobStatuses : eventStatuses).some(status => status === fields.status)) throw new Error('Choose a valid status.')
  return db.transaction('rw', db.records, async () => {
    const old = id ? await requireItem(id) : undefined
    if (old && moduleOf(old) !== module) throw new Error('Opportunity type does not match.')
    const timestamp = now()
    const data = { ...old?.data, ...fields, kind: module === 'jobs-tracker' ? 'job-opportunity' : 'event-opportunity',
      favorite: old?.data.favorite ?? false, archived: old?.data.archived ?? false,
      history: old ? [...old.data.history, ...(old.data.status === fields.status ? [] : [{ status: fields.status, at: timestamp }])] :
        [{ status: fields.status, at: timestamp }], checks: old?.data.checks ?? [],
      taskLinks: old?.data.taskLinks ?? [], imageId: old?.data.imageId ?? '', updatedAt: timestamp } as Json
    if (old) { await db.records.put({ ...old, title: clean(title), data }); return old.id }
    return library.createRecord({ moduleId: module, title: clean(title), data })
  })
}
export const opportunities = {
  async jobs() { return (await db.records.where('[moduleId+data.kind]').equals(['jobs-tracker', 'job-opportunity']).toArray()).filter(isJob).filter(item => !item.deletedAt) },
  async events() { return (await db.records.where('[moduleId+data.kind]').equals(['events-tracker', 'event-opportunity']).toArray()).filter(isEvent).filter(item => !item.deletedAt) },
  async read(id: string) { return requireItem(id) },
  saveJob(title: string, fields: JobInput, id?: string) { return save('jobs-tracker', title, fields, id) },
  saveEvent(title: string, fields: EventInput, id?: string) { return save('events-tracker', title, fields, id) },
  async duplicate(id: string) {
    return db.transaction('rw', db.records, db.attachments, async () => {
      const item = await requireItem(id)
      const timestamp = now()
      const copyId = await library.createRecord({ moduleId: moduleOf(item), title: item.title + ' (copy)', data: {
        ...item.data, favorite: false, archived: false, imageId: '', taskLinks: [],
        ...(isJob(item) ? { learningLinks: [] } : {}), history: [{ status: item.data.status, at: timestamp }], updatedAt: timestamp,
      } as Json })
      const files = await library.listAttachments(id)
      const copies = files.map(file => ({ ...file, id: crypto.randomUUID(), recordId: copyId, createdAt: timestamp }))
      await db.attachments.bulkAdd(copies)
      if (item.data.imageId) {
        const image = files.find(file => file.id === item.data.imageId)
        if (image) await db.records.update(copyId, { data: { ...item.data, favorite: false, archived: false,
          imageId: copies[files.indexOf(image)].id, taskLinks: [], ...(isJob(item) ? { learningLinks: [] } : {}),
          history: [{ status: item.data.status, at: timestamp }],
          updatedAt: timestamp } as Json })
      }
      return copyId
    })
  },
  async toggle(id: string, key: 'favorite' | 'archived') {
    await db.transaction('rw', db.records, async () => {
      const item = await requireItem(id)
      await db.records.put({ ...item, data: { ...item.data, [key]: !item.data[key], updatedAt: now() } })
    })
  },
  async setStatus(id: string, status: string) {
    await db.transaction('rw', db.records, async () => {
      const item = await requireItem(id)
      if (!(isJob(item) ? jobStatuses : eventStatuses).some(value => value === status)) throw new Error('Choose a valid status.')
      if (item.data.status === status) return
      await db.records.put({ ...item, data: { ...item.data, status,
        history: [...item.data.history, { status, at: now() }], updatedAt: now() } })
    })
  },
  async setImage(id: string, imageId: string) {
    await db.transaction('rw', db.records, db.attachments, async () => {
      const item = await requireItem(id)
      if (imageId) {
        const file = await db.attachments.get(imageId)
        if (!file || file.deletedAt || file.recordId !== id || !file.mime.startsWith('image/')) throw new Error('Choose an attached image.')
      }
      await db.records.put({ ...item, data: { ...item.data, imageId, updatedAt: now() } })
    })
  },
  async checks(id: string, checks: Check[]) {
    await db.transaction('rw', db.records, async () => {
      const item = await requireItem(id)
      await db.records.put({ ...item, data: { ...item.data, checks, updatedAt: now() } })
    })
  },
  async createTask(id: string, purpose: string, title: string, description: string, deadline: string, priority: 'None' | 'Low' | 'Medium' | 'High') {
    return db.transaction('rw', db.records, async () => {
      const item = await requireItem(id)
      const existing = item.data.taskLinks.find(link => link.purpose === purpose)
      if (existing) return existing.taskId
      const taskId = await checklist.create(clean(title), { description, due: deadline.slice(0, 10), priority })
      const task = await db.records.get(taskId)
      if (!task || !task.data || typeof task.data !== 'object' || Array.isArray(task.data)) throw new Error('Task was not saved.')
      await db.records.put({ ...task, data: { ...task.data,
        opportunitySource: { moduleId: moduleOf(item), recordId: item.id, purpose } } })
      await db.records.put({ ...item, data: { ...item.data,
        taskLinks: [...item.data.taskLinks, { purpose, taskId }], updatedAt: now() } })
      return taskId
    })
  },
  async createLearning(id: string, requirement: string) {
    return db.transaction('rw', db.records, async () => {
      const item = await requireItem(id)
      if (!isJob(item)) throw new Error('This is not a job.')
      const existing = item.data.learningLinks.find(link => link.requirement === requirement)
      if (existing) return existing.learningId
      const learningId = await learningItems.save(requirement, {
        description: '', category: '', tags: [], status: 'Want to Learn', progress: 0,
        startDate: '', targetDate: '', completionDate: '', resources: [], notes: '', roadmapId: '',
      })
      await db.records.put({ ...item, data: { ...item.data,
        learningLinks: [...item.data.learningLinks, { requirement, learningId }], updatedAt: now() } })
      return learningId
    })
  },
}
