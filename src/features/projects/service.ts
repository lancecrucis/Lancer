import { db, type Json } from '../../data/db'
import { library } from '../../data/library'
import { checklist } from '../checklist/service'
import { isCapture } from '../capture/service'
import { isTask, type Priority as TaskPriority } from '../checklist/model'
import { webUrl } from '../link-library/model'
import { linkLibrary } from '../link-library/service'
import { isProject, statuses, type Feature, type Priority, type ProjectData, type RepositoryLink, type Technology } from './model'

const moduleId = 'project-and-idea-incubator'
const now = () => new Date().toISOString()
const name = (value: string) => { const title = value.trim(); if (!title) throw new Error('Enter a title.'); return title }
const date = (value: string) => { if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Enter a valid date.') }
const url = (value: string) => { if (value) webUrl(value) }
async function read(id: string) {
  const item = await db.records.get(id)
  if (!isProject(item) || item.deletedAt) throw new Error('Project unavailable.')
  return item
}
const blank = (): ProjectData => ({ kind: 'incubator-project', stage: 'idea', description: '', problem: '', solution: '', audience: '',
  objectives: '', requirements: '', alternatives: '', risks: '', notes: '', team: '', category: '', tags: [], status: 'Raw Idea',
  history: [{ status: 'Raw Idea', at: now() }], priority: 'None', progress: null, start: '', target: '', release: '',
  features: [], stack: [], resources: [], deployment: '', repositories: [], taskIds: [], roadmapIds: [],
  coverId: '', sourceInboxId: '', favorite: false, pinned: false, archived: false, updatedAt: now() })
type Details = Pick<ProjectData, 'stage' | 'description' | 'problem' | 'solution' | 'audience' | 'objectives' |
  'requirements' | 'alternatives' | 'risks' | 'notes' | 'team' | 'category' | 'tags' | 'priority' |
  'progress' | 'start' | 'target' | 'release' | 'resources' | 'deployment'>
export const projects = {
  async list() { return (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'incubator-project']).toArray()).filter(isProject).filter(item => !item.deletedAt) },
  read,
  create(title: string, description = '', resource = '', stage: 'idea' | 'project' = 'idea') {
    url(resource)
    return library.createRecord({ moduleId, title: name(title), data: { ...blank(), stage, description: description.trim(), resources: resource ? [resource] : [] } })
  },
  async save(id: string, title: string, fields: Details) {
    fields.resources.forEach(url); url(fields.deployment); [fields.start, fields.target, fields.release].forEach(date)
    if (fields.progress !== null && (!Number.isInteger(fields.progress) || fields.progress < 0 || fields.progress > 100)) throw new Error('Progress must be between 0 and 100.')
    await db.transaction('rw', db.records, async () => { const item = await read(id); await db.records.put({ ...item, title: name(title), data: { ...item.data, ...fields, updatedAt: now() } }) })
  },
  async status(id: string, status: string) {
    if (!statuses.some(value => value === status)) throw new Error('Choose a valid status.')
    await db.transaction('rw', db.records, async () => { const item = await read(id); if (item.data.status === status) return
      await db.records.put({ ...item, data: { ...item.data, status, history: [...item.data.history, { status, at: now() }], updatedAt: now() } }) })
  },
  async flag(id: string, key: 'favorite' | 'pinned' | 'archived') {
    await db.transaction('rw', db.records, async () => { const item = await read(id); await db.records.put({ ...item, data: { ...item.data, [key]: !item.data[key], updatedAt: now() } }) })
  },
  async duplicate(id: string) {
    return db.transaction('rw', db.records, db.attachments, async () => { const item = await read(id); const copyId = await library.createRecord({
      moduleId, title: item.title + ' (copy)', data: { ...item.data, favorite: false, pinned: false, archived: false,
        sourceInboxId: '', taskIds: [], features: item.data.features.map(feature => ({ ...feature, id: crypto.randomUUID(), taskId: '' })),
        history: [{ status: item.data.status, at: now() }], coverId: '', updatedAt: now() } as Json })
      const files = await library.listAttachments(id); const copies = files.map(file => ({ ...file, id: crypto.randomUUID(), recordId: copyId, createdAt: now() }))
      await db.attachments.bulkAdd(copies)
      const image = files.findIndex(file => file.id === item.data.coverId)
      if (image >= 0) { const copy = await db.records.get(copyId); if (copy && isProject(copy)) await db.records.put({ ...copy, data: { ...copy.data, coverId: copies[image].id } }) }
      return copyId })
  },
  async features(id: string, features: Feature[]) {
    await db.transaction('rw', db.records, async () => { const item = await read(id); await db.records.put({ ...item, data: { ...item.data, features, updatedAt: now() } }) })
  },
  async stack(id: string, stack: Technology[]) {
    stack.forEach(entry => url(entry.url)); await db.transaction('rw', db.records, async () => { const item = await read(id); await db.records.put({ ...item, data: { ...item.data, stack, updatedAt: now() } }) })
  },
  async cover(id: string, fileId: string) {
    await db.transaction('rw', db.records, db.attachments, async () => { const item = await read(id)
      if (fileId) { const file = await db.attachments.get(fileId); if (!file || file.recordId !== id || file.deletedAt || !file.mime.startsWith('image/')) throw new Error('Choose an attached image.') }
      await db.records.put({ ...item, data: { ...item.data, coverId: fileId, updatedAt: now() } }) })
  },
  async repositories(id: string, repositories: RepositoryLink[]) {
    await db.transaction('rw', db.records, async () => { const item = await read(id); await db.records.put({ ...item, data: { ...item.data, repositories, updatedAt: now() } }) })
  },
  async addRepository(id: string, value: string, role: 'Project' | 'Reference') {
    const repoId = await linkLibrary.create('github-repos', value)
    await db.transaction('rw', db.records, async () => { const item = await read(id); await db.records.put({ ...item, data: { ...item.data, repositories: [...item.data.repositories, { id: repoId, role }], updatedAt: now() } }) })
    void linkLibrary.refreshRepo(repoId).catch(() => {})
    return repoId
  },
  async tasks(id: string, taskIds: string[]) {
    await db.transaction('rw', db.records, async () => { const item = await read(id); await db.records.put({ ...item, data: { ...item.data, taskIds: [...new Set(taskIds)], updatedAt: now() } }) })
  },
  async linkFeatureTask(id: string, featureId: string, taskId: string) {
    await db.transaction('rw', db.records, async () => { const item = await read(id)
      const feature = item.data.features.find(row => row.id === featureId && !row.deletedAt)
      const task = await db.records.get(taskId)
      if (!feature || feature.taskId || !task || !isTask(task) || task.deletedAt) throw new Error('Feature or task unavailable.')
      await db.records.put({ ...item, data: { ...item.data, taskIds: [...new Set([...item.data.taskIds, taskId])],
        features: item.data.features.map(row => row.id === featureId ? { ...row, taskId } : row), updatedAt: now() } }) })
  },
  async roadmaps(id: string, roadmapIds: string[]) {
    await db.transaction('rw', db.records, async () => { const item = await read(id); await db.records.put({ ...item, data: { ...item.data, roadmapIds: [...new Set(roadmapIds)], updatedAt: now() } }) })
  },
  async createTask(id: string, title: string, description: string, due: string, priority: Priority, featureId = '') {
    date(due)
    return db.transaction('rw', db.records, async () => { const item = await read(id)
      const feature = item.data.features.find(row => row.id === featureId && !row.deletedAt)
      if (featureId && !feature) throw new Error('Feature unavailable.')
      if (feature?.taskId) return feature.taskId
      if (!featureId) {
        const linked = await db.records.bulkGet(item.data.taskIds)
        const same = linked.find(row => row && isTask(row) && !row.deletedAt && row.title.toLowerCase() === name(title).toLowerCase())
        if (same) return same.id
      }
      const taskId = await checklist.create(name(title), { description, due, priority: priority as TaskPriority })
      const task = await db.records.get(taskId)
      if (!task || !isTask(task)) throw new Error('Task was not saved.')
      await db.records.put({ ...task, data: { ...task.data, projectSource: { projectId: id, featureId } } })
      await db.records.put({ ...item, data: { ...item.data, taskIds: [...item.data.taskIds, taskId],
        features: item.data.features.map(row => row.id === featureId ? { ...row, taskId } : row), updatedAt: now() } })
      return taskId })
  },
  async convertInbox(id: string) {
    return db.transaction('rw', db.records, async () => { const capture = await db.records.get(id)
      if (!isCapture(capture) || capture.deletedAt || capture.data.type !== 'Idea') throw new Error('Inbox idea unavailable.')
      if (capture.data.destination) { if (capture.data.destination.module === moduleId) return capture.data.destination.id as string; throw new Error('This idea was already converted.') }
      const existing = (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'incubator-project']).toArray()).find(row => isProject(row) && row.data.sourceInboxId === id)
      if (existing) return existing.id
      const projectId = await library.createRecord({ moduleId, title: name(capture.title), data: { ...blank(), description: String(capture.data.content), sourceInboxId: id } })
      await db.records.put({ ...capture, data: { ...capture.data, destination: { module: moduleId, id: projectId }, processedAt: now(), updatedAt: now() } })
      return projectId })
  },
}
