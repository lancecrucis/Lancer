import { db, type Json, type RecordEntry } from '../../data/db'
import { library, downloadBlob } from '../../data/library'
import { webUrl } from '../link-library/model'
import { isConfiguration, isInstruction, isPrompt, isRun, isWorkflow, type ConfigurationData,
  type InstructionData, type LibraryEntry, type LibraryKind, type PromptData, type Step, type WorkflowData } from './model'

const moduleId = 'prompt-library'
const now = () => new Date().toISOString()
const title = (value: string) => { const clean = value.trim(); if (!clean) throw new Error('Enter a title.'); return clean }
const urls = (values: string[]) => values.forEach(value => webUrl(value))
const common = () => ({ description: '', category: '', tags: [] as string[], notes: '', resources: [] as string[],
  favorite: false, pinned: false, archived: false, updatedAt: now(), lastCopiedAt: '', copyCount: 0,
  projectIds: [] as string[], repoIds: [] as string[] })
const prompt = (): PromptData => ({ ...common(), kind: 'prompt', content: '', model: '', reasoning: '', platform: '',
  useCase: '', modelConfigId: '', versions: [] })
const workflow = (): WorkflowData => ({ ...common(), kind: 'workflow', steps: [] })
const instruction = (): InstructionData => ({ ...common(), kind: 'instruction', content: '', instructionType: '' })
async function read(id: string): Promise<LibraryEntry> {
  const row = await db.records.get(id)
  if (!row || row.deletedAt || !(isPrompt(row) || isWorkflow(row) || isInstruction(row))) throw new Error('Library entry unavailable.')
  return row
}
type CommonFields = Pick<PromptData, 'description' | 'category' | 'tags' | 'notes' | 'resources' | 'projectIds' | 'repoIds'>
type PromptFields = CommonFields & Pick<PromptData, 'content' | 'model' | 'reasoning' | 'platform' | 'useCase' | 'modelConfigId'>
type WorkflowFields = CommonFields & Pick<WorkflowData, 'steps'>
type InstructionFields = CommonFields & Pick<InstructionData, 'content' | 'instructionType'>
function checkedFields(fields: PromptFields | WorkflowFields | InstructionFields) {
  urls(fields.resources)
  if ('content' in fields && !fields.content.trim()) throw new Error('Enter content.')
  if ('steps' in fields && fields.steps.some(step => !step.title.trim() || !step.content.trim() && !step.promptId)) throw new Error('Each step needs a title and content or saved prompt.')
}
export const promptLibrary = {
  async list() { return (await db.records.where('moduleId').equals(moduleId).toArray()).filter(row => !row.deletedAt && (isPrompt(row) || isWorkflow(row) || isInstruction(row))) as LibraryEntry[] },
  async configurations() { return (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'model-configuration']).toArray()).filter(isConfiguration).filter(row => !row.deletedAt) },
  async runs() { return (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'workflow-run']).toArray()).filter(isRun).filter(row => !row.deletedAt) },
  read,
  async create(kind: LibraryKind, name: string, content = '') {
    if (kind !== 'workflow' && !content.trim()) throw new Error('Enter content.')
    return library.createRecord({ moduleId, title: title(name), data: kind === 'prompt' ? { ...prompt(), content } : kind === 'workflow' ? workflow() : { ...instruction(), content } })
  },
  async save(id: string, name: string, fields: PromptFields | WorkflowFields | InstructionFields) {
    checkedFields(fields)
    await db.transaction('rw', db.records, async () => { const row = await read(id)
      if (isWorkflow(row) !== ('steps' in fields) || isInstruction(row) !== ('instructionType' in fields)) throw new Error('Entry type does not match.')
      await db.records.put({ ...row, title: title(name), data: { ...row.data, ...fields, updatedAt: now() } as Json }) })
  },
  async duplicate(id: string) {
    return db.transaction('rw', db.records, db.attachments, async () => { const row = await read(id)
      const copyId = await library.createRecord({ moduleId, title: row.title + ' (copy)', data: { ...row.data, favorite: false, pinned: false, archived: false, lastCopiedAt: '', copyCount: 0, updatedAt: now(),
        ...(isWorkflow(row) ? { steps: row.data.steps.map(step => ({ ...step, id: crypto.randomUUID() })) } : {}) } as Json })
      const files = await library.listAttachments(id)
      await db.attachments.bulkAdd(files.map(file => ({ ...file, id: crypto.randomUUID(), recordId: copyId, createdAt: now() })))
      return copyId })
  },
  async flag(id: string, key: 'favorite' | 'pinned' | 'archived') { await db.transaction('rw', db.records, async () => { const row = await read(id)
    await db.records.put({ ...row, data: { ...row.data, [key]: !row.data[key], updatedAt: now() } }) }) },
  async copied(id: string) { await db.transaction('rw', db.records, async () => { const row = await read(id)
    await db.records.put({ ...row, data: { ...row.data, copyCount: row.data.copyCount + 1, lastCopiedAt: now() } }) }) },
  async version(id: string, note: string) { await db.transaction('rw', db.records, async () => { const row = await read(id)
    if (!isPrompt(row)) throw new Error('Choose a prompt.')
    await db.records.put({ ...row, data: { ...row.data, versions: [...row.data.versions, { id: crypto.randomUUID(), content: row.data.content, note: note.trim(), savedAt: now() }], updatedAt: now() } }) }) },
  async restoreVersion(id: string, versionId: string) { await db.transaction('rw', db.records, async () => { const row = await read(id)
    if (!isPrompt(row)) throw new Error('Choose a prompt.')
    const previous = row.data.versions.find(value => value.id === versionId)
    if (!previous) throw new Error('Version unavailable.')
    await db.records.put({ ...row, data: { ...row.data, content: previous.content,
      versions: [...row.data.versions, { id: crypto.randomUUID(), content: row.data.content, note: 'Before restoring ' + previous.savedAt, savedAt: now() }], updatedAt: now() } }) }) },
  async saveConfiguration(id: string | undefined, name: string, fields: Omit<ConfigurationData, 'kind' | 'updatedAt'>) {
    if (!fields.provider.trim() || !fields.model.trim()) throw new Error('Enter a platform and model name.')
    if (fields.temperature !== null && (!Number.isFinite(fields.temperature) || fields.temperature < 0 || fields.temperature > 2)) throw new Error('Temperature must be between 0 and 2.')
    if (fields.maxTokens !== null && (!Number.isSafeInteger(fields.maxTokens) || fields.maxTokens < 1)) throw new Error('Enter a positive token limit.')
    if (id) { await db.transaction('rw', db.records, async () => { const row = await db.records.get(id); if (!isConfiguration(row) || row.deletedAt) throw new Error('Configuration unavailable.')
      await db.records.put({ ...row, title: title(name), data: { ...fields, kind: 'model-configuration', updatedAt: now() } }) }); return id }
    return library.createRecord({ moduleId, title: title(name), data: { ...fields, kind: 'model-configuration', updatedAt: now() } })
  },
  async run(workflowId: string, stepId: string, done: boolean) { await db.transaction('rw', db.records, async () => { const row = await read(workflowId)
    if (!isWorkflow(row) || !row.data.steps.some(step => step.id === stepId)) throw new Error('Step unavailable.')
    const run = (await db.records.where('[moduleId+data.workflowId]').equals([moduleId, workflowId]).toArray()).find(isRun)
    const completed = done ? [...new Set([...(run?.data.completed ?? []), stepId])] : (run?.data.completed ?? []).filter(id => id !== stepId)
    if (run) await db.records.put({ ...run, data: { ...run.data, completed, updatedAt: now() } })
    else await library.createRecord({ moduleId, title: row.title + ' run', data: { kind: 'workflow-run', workflowId, completed, updatedAt: now() } }) }) },
  async resetRun(workflowId: string) { await db.transaction('rw', db.records, async () => { const row = (await db.records.where('[moduleId+data.workflowId]').equals([moduleId, workflowId]).toArray()).find(isRun)
    if (row) await db.records.put({ ...row, data: { ...row.data, completed: [], updatedAt: now() } }) }) },
  async exportJson() { const entries = await db.records.where('moduleId').equals(moduleId).toArray()
    downloadBlob(new Blob([JSON.stringify({ format: 'lancer-prompt-library', version: 1, exportedAt: now(), entries }, null, 2)], { type: 'application/json' }), 'lancer-prompt-library.json') },
  async importJson(file: File) {
    if (file.size > 20_000_000) throw new Error('Choose a library JSON file under 20 MB.')
    const raw: unknown = JSON.parse(await file.text())
    if (!raw || typeof raw !== 'object' || !('format' in raw) || raw.format !== 'lancer-prompt-library' || !('version' in raw) || raw.version !== 1 || !('entries' in raw) || !Array.isArray(raw.entries)) throw new Error('Invalid library export.')
    const records = raw.entries as unknown[]
    if (records.length > 10000) throw new Error('Too many entries.')
    const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string')
    const accepted: RecordEntry[] = records.map(value => {
      if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' || !('title' in value) || typeof value.title !== 'string' || !('data' in value) || !value.data || typeof value.data !== 'object' || !('kind' in value.data) || !['prompt', 'workflow', 'instruction', 'model-configuration', 'workflow-run'].includes(String(value.data.kind))) throw new Error('Invalid library entry.')
      const row = value as RecordEntry
      if (row.moduleId !== moduleId || !row.id || !row.title.trim() || !row.createdAt || !Number.isFinite(Date.parse(row.createdAt)) || row.deletedAt !== null && !Number.isFinite(Date.parse(row.deletedAt))) throw new Error('Invalid library entry.')
      const data = row.data as Record<string, unknown>
      if (isPrompt(row) || isWorkflow(row) || isInstruction(row)) {
        if (typeof data.description !== 'string' || typeof data.category !== 'string' || !strings(data.tags) ||
          typeof data.notes !== 'string' || !strings(data.resources) || !strings(data.projectIds) || !strings(data.repoIds) ||
          typeof data.favorite !== 'boolean' || typeof data.pinned !== 'boolean' || typeof data.archived !== 'boolean' ||
          typeof data.updatedAt !== 'string' || !Number.isFinite(Date.parse(data.updatedAt)) ||
          typeof data.lastCopiedAt !== 'string' || typeof data.copyCount !== 'number' || !Number.isSafeInteger(data.copyCount) || data.copyCount < 0) throw new Error('Invalid library entry details.')
      }
      if (isPrompt(row) && (typeof data.content !== 'string' || !data.content.trim() || !Array.isArray(data.versions) ||
        !data.versions.every(value => value && typeof value === 'object' && typeof value.id === 'string' && typeof value.content === 'string' && typeof value.note === 'string' && typeof value.savedAt === 'string' && Number.isFinite(Date.parse(value.savedAt))) ||
        !['model', 'reasoning', 'platform', 'useCase', 'modelConfigId'].every(key => typeof data[key] === 'string'))) throw new Error('Invalid prompt.')
      if (isWorkflow(row) && (!Array.isArray(data.steps) || !data.steps.every(value => value && typeof value === 'object' &&
        ['id', 'title', 'content', 'promptId', 'promptMode', 'promptSnapshot', 'modelConfigId', 'model', 'reasoning', 'expected', 'notes'].every(key => typeof value[key] === 'string') &&
        ['current', 'snapshot'].includes(value.promptMode)))) throw new Error('Invalid workflow.')
      if (isInstruction(row) && (typeof data.content !== 'string' || !data.content.trim() || typeof data.instructionType !== 'string')) throw new Error('Invalid instruction.')
      if (isConfiguration(row) && (typeof data.provider !== 'string' || typeof data.model !== 'string' || typeof data.reasoning !== 'string' ||
        typeof data.notes !== 'string' || data.temperature !== null && typeof data.temperature !== 'number' ||
        data.maxTokens !== null && typeof data.maxTokens !== 'number')) throw new Error('Invalid model configuration.')
      if (isRun(row) && (typeof data.workflowId !== 'string' || !strings(data.completed))) throw new Error('Invalid workflow run.')
      return row
    })
    await db.transaction('rw', db.records, async () => { for (const row of accepted) if (await db.records.get(row.id)) throw new Error('An entry ID already exists. Import was cancelled.')
      await db.records.bulkAdd(accepted) })
  },
  async importText(file: File, kind: 'prompt' | 'instruction') {
    if (!/\.(md|markdown|txt)$/i.test(file.name) || file.size > 5_000_000) throw new Error('Choose a Markdown or text file under 5 MB.')
    const content = await file.text(); if (!content.trim()) throw new Error('The file is empty.')
    const name = file.name.replace(/\.(md|markdown|txt)$/i, '')
    return promptLibrary.create(kind, name, content)
  },
  stepText(step: Step, prompts: LibraryEntry[]) {
    if (!step.promptId) return step.content
    if (step.promptMode === 'snapshot') return [step.content, step.promptSnapshot].filter(Boolean).join('\n\n')
    const linked = prompts.find(row => row.id === step.promptId)
    return linked && isPrompt(linked) ? [step.content, linked.data.content].filter(Boolean).join('\n\n') : null
  },
}
