import { db } from '../../data/db'
import { library } from '../../data/library'
import { isCapture } from '../capture/service'
import { checklist } from '../checklist/service'
import { isCategory, isGoal, priorities, statuses, type Goal, type GoalData, type Milestone } from './model'

const moduleId = 'bucket-list'
const now = () => new Date().toISOString()
const title = (value: string) => { const clean = value.trim(); if (!clean) throw new Error('Enter a goal title.'); return clean }
const nonnegative = (value: number | null, label: string) => {
  if (value !== null && (!Number.isFinite(value) || value < 0)) throw new Error(label + ' must be zero or greater.')
}
async function read(id: string) {
  const row = await db.records.get(id)
  if (!isGoal(row) || row.deletedAt) throw new Error('Goal unavailable.')
  return row
}
function validate(data: GoalData) {
  if (!statuses.includes(data.status) || !priorities.includes(data.priority)) throw new Error('Choose a valid status and priority.')
  for (const [label, value] of [['Progress', data.progress], ['Estimated budget', data.estimatedBudget],
    ['Saved amount', data.savedAmount], ['Target age', data.targetAge], ['Target year', data.targetYear]] as const) nonnegative(value, label)
  if (data.progress !== null && data.progress > 100) throw new Error('Progress cannot exceed 100%.')
  if (data.targetAge !== null && !Number.isInteger(data.targetAge) || data.targetYear !== null && !Number.isInteger(data.targetYear)) throw new Error('Target age and year must be whole numbers.')
  if (data.currency.trim() === '') throw new Error('Enter a currency.')
  for (const url of data.resourceUrls) { const value = new URL(url); if (!['http:', 'https:'].includes(value.protocol)) throw new Error('Use http or https resource links.') }
}
export function emptyGoal(order: number, sourceInboxId = ''): GoalData {
  return { kind: 'bucket-goal', description: '', categoryId: '', tags: [], status: 'Someday', priority: 'None',
    deadline: 'none', targetDate: '', targetYear: null, targetAge: null, progress: null, estimatedBudget: null,
    savedAmount: null, currency: 'PHP', coverId: '', motivation: '', notes: '', reflection: '', milestones: [],
    resourceUrls: [], roadmapIds: [], projectIds: [], learningIds: [], skillIds: [], taskIds: [], resourceIds: [],
    favorite: false, pinned: false, archived: false, order, updatedAt: now(), achievedAt: null, sourceInboxId }
}
export const bucket = {
  async list(): Promise<Goal[]> { return (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'bucket-goal']).toArray()).filter(isGoal).filter(row => !row.deletedAt) },
  async categories() { return (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'bucket-category']).toArray()).filter(isCategory).filter(row => !row.deletedAt) },
  read,
  async create(name: string, sourceInboxId = '') { return db.transaction('rw', db.records, async () => library.createRecord({
    moduleId, title: title(name), data: emptyGoal((await bucket.list()).length, sourceInboxId),
  })) },
  async save(id: string, name: string, data: GoalData) { validate(data); await db.transaction('rw', db.records, db.attachments, async () => {
    const row = await read(id)
    if (data.categoryId && data.categoryId !== row.data.categoryId) { const category = await db.records.get(data.categoryId); if (!isCategory(category) || category.deletedAt) throw new Error('Category unavailable.') }
    if (data.coverId) { const file = await db.attachments.get(data.coverId); if (!file || file.recordId !== id || file.deletedAt || !file.mime.startsWith('image/')) throw new Error('Choose an attached image.') }
    await db.records.put({ ...row, title: title(name), data: { ...data, updatedAt: now(),
      achievedAt: data.status === 'Achieved' ? row.data.achievedAt ?? now() : row.data.achievedAt } })
  }) },
  async status(id: string, status: GoalData['status']) { if (!statuses.includes(status)) throw new Error('Invalid status.')
    await db.transaction('rw', db.records, async () => { const row = await read(id)
      await db.records.put({ ...row, data: { ...row.data, status, achievedAt: status === 'Achieved' ? row.data.achievedAt ?? now() : row.data.achievedAt, updatedAt: now() } }) }) },
  async flag(id: string, key: 'favorite' | 'pinned' | 'archived') { await db.transaction('rw', db.records, async () => { const row = await read(id)
    await db.records.put({ ...row, data: { ...row.data, [key]: !row.data[key], updatedAt: now() } }) }) },
  async addCategory(name: string) { return db.transaction('rw', db.records, async () => { const clean = title(name)
    if ((await bucket.categories()).some(row => row.title.toLowerCase() === clean.toLowerCase())) throw new Error('Category already exists.')
    return library.createRecord({ moduleId, title: clean, data: { kind: 'bucket-category', updatedAt: now() } }) }) },
  async renameCategory(id: string, name: string) { await db.transaction('rw', db.records, async () => { const row = await db.records.get(id)
    if (!isCategory(row) || row.deletedAt) throw new Error('Category unavailable.')
    const clean = title(name)
    if ((await bucket.categories()).some(other => other.id !== id && other.title.toLowerCase() === clean.toLowerCase())) throw new Error('Category already exists.')
    await db.records.put({ ...row, title: clean, data: { ...row.data, updatedAt: now() } }) }) },
  async cover(id: string, file: File) { if (!file.type.startsWith('image/')) throw new Error('Choose an image.')
    const fileId = await library.addAttachment(id, file)
    await db.transaction('rw', db.records, async () => { const row = await read(id)
      await db.records.put({ ...row, data: { ...row.data, coverId: fileId, updatedAt: now() } }) }) },
  async duplicate(id: string) { return db.transaction('rw', db.records, db.attachments, async () => {
    const row = await read(id), files = await library.listAttachments(id)
    const copied = files.map(file => ({ ...file, id: crypto.randomUUID(), createdAt: now() }))
    const coverId = copied[files.findIndex(file => file.id === row.data.coverId)]?.id ?? ''
    const copyId = await library.createRecord({ moduleId, title: row.title + ' (copy)', data: { ...row.data,
      coverId, sourceInboxId: '', status: 'Someday', achievedAt: null, favorite: false, pinned: false,
      milestones: row.data.milestones.filter(item => !item.deletedAt).map(item => ({ ...item, id: crypto.randomUUID(), completedAt: null, deletedAt: null, taskId: '' })),
      order: (await bucket.list()).length, updatedAt: now() } })
    await db.attachments.bulkAdd(copied.map(file => ({ ...file, recordId: copyId })))
    return copyId
  }) },
  async move(id: string, target: number) { await db.transaction('rw', db.records, async () => { const rows = (await bucket.list()).sort((a, b) => a.data.order - b.data.order)
    const index = rows.findIndex(row => row.id === id); if (index < 0 || target < 0 || target >= rows.length) return
    rows.splice(target, 0, ...rows.splice(index, 1))
    await db.records.bulkPut(rows.map((row, order) => ({ ...row, data: { ...row.data, order } }))) }) },
  async milestone(id: string, milestone: Milestone) { await db.transaction('rw', db.records, async () => { const row = await read(id)
    if (!milestone.title.trim()) throw new Error('Enter a milestone title.')
    const items = row.data.milestones.map(item => item.id === milestone.id ? milestone : item)
    if (!items.some(item => item.id === milestone.id)) items.push(milestone)
    await db.records.put({ ...row, data: { ...row.data, milestones: items, updatedAt: now() } }) }) },
  async milestoneFlag(id: string, milestoneId: string, kind: 'complete' | 'trash' | 'restore') { await db.transaction('rw', db.records, async () => { const row = await read(id)
    const items = row.data.milestones.map(item => item.id !== milestoneId ? item : { ...item,
      completedAt: kind === 'complete' ? item.completedAt ? null : now() : item.completedAt,
      deletedAt: kind === 'trash' ? now() : kind === 'restore' ? null : item.deletedAt })
    await db.records.put({ ...row, data: { ...row.data, milestones: items, updatedAt: now() } }) }) },
  async moveMilestone(id: string, milestoneId: string, target: number) { await db.transaction('rw', db.records, async () => { const row = await read(id)
    const active = row.data.milestones.filter(item => !item.deletedAt).sort((a, b) => a.order - b.order)
    const index = active.findIndex(item => item.id === milestoneId); if (index < 0 || target < 0 || target >= active.length) return
    active.splice(target, 0, ...active.splice(index, 1))
    const order = new Map(active.map((item, index) => [item.id, index]))
    await db.records.put({ ...row, data: { ...row.data, milestones: row.data.milestones.map(item => ({ ...item, order: order.get(item.id) ?? item.order })), updatedAt: now() } }) }) },
  async createTask(id: string, name: string, milestoneId = '') { return db.transaction('rw', db.records, async () => { const row = await read(id)
    const milestone = row.data.milestones.find(item => item.id === milestoneId && !item.deletedAt)
    if (milestoneId && !milestone) throw new Error('Milestone unavailable.')
    if (milestone?.taskId) return milestone.taskId
    const taskId = await checklist.create(title(name), { description: milestoneId ? `Bucket List milestone for ${row.title}` : `Bucket List goal: ${row.title}` })
    await db.records.put({ ...row, data: { ...row.data, taskIds: [...new Set([...row.data.taskIds, taskId])],
      milestones: milestone ? row.data.milestones.map(item => item.id === milestoneId ? { ...item, taskId } : item) : row.data.milestones, updatedAt: now() } })
    return taskId }) },
  async convertInbox(id: string) { return db.transaction('rw', db.records, async () => { const item = await db.records.get(id)
    if (!isCapture(item) || item.deletedAt) throw new Error('Inbox item unavailable.')
    if (item.data.destination) { if (item.data.destination.module === moduleId) return item.data.destination.id; throw new Error('Already converted to another module.') }
    const goalId = await bucket.create(item.title, id)
    const row = await read(goalId)
    await db.records.put({ ...row, data: { ...row.data, description: item.data.content, tags: item.data.tags, updatedAt: now() } })
    await db.records.put({ ...item, data: { ...item.data, destination: { module: moduleId, id: goalId }, processedAt: now(), updatedAt: now() } })
    return goalId
  }) },
}
