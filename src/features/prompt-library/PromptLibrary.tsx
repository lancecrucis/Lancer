import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { db } from '../../data/db'
import { downloadBlob, library } from '../../data/library'
import { RecordFiles } from '../capture/Shared'
import { Markdown } from '../capture/Markdown'
import { Feedback, Field, useAction } from '../checklist/controls'
import { projects } from '../projects/service'
import { linkLibrary } from '../link-library/service'
import { OpenTrashButton } from '../Trash'
import { isInstruction, isPrompt, isWorkflow, substitute, variables, type Configuration, type ConfigurationData,
  type Instruction, type LibraryEntry, type LibraryKind, type Prompt, type Step, type Workflow } from './model'
import { promptLibrary } from './service'

const tabs = [{ key: 'prompts', label: 'Prompts', kind: 'prompt' }, { key: 'workflows', label: 'Workflows', kind: 'workflow' },
  { key: 'instructions', label: 'Skills and Instructions', kind: 'instruction' }] as const
const labels: Record<LibraryKind, string> = { prompt: 'Prompt', workflow: 'Workflow', instruction: 'Instruction' }
const tagList = (value: string) => [...new Set(value.split(',').map(tag => tag.trim()).filter(Boolean))]
const lines = (value: string) => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
const textOf = (row: LibraryEntry) => isPrompt(row) || isInstruction(row) ? row.data.content : row.data.steps.map(step => [step.title, step.content, step.promptSnapshot, step.model, step.reasoning, step.expected].join(' ')).join(' ')
const filename = (title: string) => title.trim().replace(/[^\w .-]+/g, '_').slice(0, 80) || 'entry'
function downloadText(content: string, title: string, ext: string) {
  downloadBlob(new Blob([content], { type: ext === 'json' ? 'application/json' : 'text/plain;charset=utf-8' }), filename(title) + '.' + ext)
}
async function copyText(content: string, id: string | null, update: (message: string) => void) {
  try { await navigator.clipboard.writeText(content) } catch { update('Clipboard copy failed. Check browser permissions.'); return }
  if (!id) { update('Copied to clipboard.'); return }
  try { await promptLibrary.copied(id); update('Copied to clipboard.') } catch { update('Copied, but usage information could not be saved.') }
}
function QuickAdd({ kind, close, saved }: { kind: LibraryKind; close: () => void; saved: (id: string) => void }) {
  const action = useAction()
  return <Modal title={'Add ' + labels[kind]} close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    void action.run(async () => saved(await promptLibrary.create(kind, String(values.get('title')), String(values.get('content') ?? '')))) }}>
    <Field label="Title"><input className={input} name="title" autoFocus required /></Field>
    {kind !== 'workflow' && <Field label="Content"><textarea className={input + ' font-mono'} name="content" rows={8} required /></Field>}
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save {labels[kind].toLowerCase()}</button>
  </form></Modal>
}
function EntryEditor({ row, close }: { row: LibraryEntry; close: () => void }) {
  const action = useAction()
  const projectList = useLiveQuery(() => projects.list()) ?? []
  const repositories = useLiveQuery(() => linkLibrary.list('github-repos')) ?? []
  const configurations = useLiveQuery(() => promptLibrary.configurations()) ?? []
  return <Modal title={'Edit ' + labels[row.data.kind]} close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    const value = (key: string) => String(values.get(key) ?? '').trim()
    const common = { description: value('description'), category: value('category'), tags: tagList(value('tags')),
      notes: value('notes'), resources: lines(value('resources')), projectIds: values.getAll('project').map(String), repoIds: values.getAll('repo').map(String) }
    void action.run(async () => { if (isPrompt(row)) await promptLibrary.save(row.id, value('title'), { ...common,
      content: String(values.get('content') ?? ''), model: value('model'), reasoning: value('reasoning'),
      platform: value('platform'), useCase: value('useCase'), modelConfigId: value('modelConfigId') })
      else if (isInstruction(row)) await promptLibrary.save(row.id, value('title'), { ...common,
        content: String(values.get('content') ?? ''), instructionType: value('instructionType') })
      else await promptLibrary.save(row.id, value('title'), { ...common, steps: row.data.steps })
      close() }) }}>
    <Field label="Title"><input name="title" className={input} defaultValue={row.title} required /></Field>
    {(isPrompt(row) || isInstruction(row)) && <Field label="Content"><textarea name="content" className={input + ' font-mono'} rows={12} defaultValue={row.data.content} required /></Field>}
    {isInstruction(row) && <Field label="Instruction type"><input name="instructionType" list="instruction-types" className={input} defaultValue={row.data.instructionType} /></Field>}
    <datalist id="instruction-types">{['SKILL.md', 'AGENTS.md', 'context.md', 'design.md', 'System prompt', 'Coding standards', 'Architecture guidelines', 'Model configuration'].map(value => <option key={value} value={value} />)}</datalist>
    <Field label="Description"><textarea name="description" className={input} rows={2} defaultValue={row.data.description} /></Field>
    <div className="grid gap-2 sm:grid-cols-2"><Field label="Category"><input name="category" list="prompt-categories" className={input} defaultValue={row.data.category} /></Field>
      <Field label="Tags"><input name="tags" className={input} defaultValue={row.data.tags.join(', ')} placeholder="Comma separated" /></Field></div>
    <datalist id="prompt-categories">{['Coding', 'Debugging', 'Code Review', 'Architecture', 'UI/UX Design', 'Research', 'Learning', 'Productivity', 'Writing', 'Image Generation', 'Video Generation', 'System Instructions'].map(value => <option key={value} value={value} />)}</datalist>
    {isPrompt(row) && <div className="grid gap-2 sm:grid-cols-2"><Field label="Recommended model"><input name="model" className={input} defaultValue={row.data.model} /></Field>
      <Field label="Reasoning effort"><input name="reasoning" className={input} defaultValue={row.data.reasoning} /></Field>
      <Field label="Target platform"><input name="platform" className={input} defaultValue={row.data.platform} /></Field>
      <Field label="Use case"><input name="useCase" className={input} defaultValue={row.data.useCase} /></Field>
      <Field label="Model configuration"><select name="modelConfigId" className={input} defaultValue={row.data.modelConfigId}><option value="">None</option>{configurations.map(config => <option key={config.id} value={config.id}>{config.title}</option>)}</select></Field></div>}
    <Field label="Personal notes"><textarea name="notes" className={input} rows={3} defaultValue={row.data.notes} /></Field>
    <Field label="Resource links"><textarea name="resources" className={input} rows={3} defaultValue={row.data.resources.join('\n')} placeholder="One URL per line" /></Field>
    <div className="grid gap-2 sm:grid-cols-2"><Field label="Related projects"><select name="project" multiple className={input} size={Math.max(2, Math.min(5, projectList.length))} defaultValue={row.data.projectIds}>{projectList.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></Field>
      <Field label="Related GitHub repositories"><select name="repo" multiple className={input} size={Math.max(2, Math.min(5, repositories.length))} defaultValue={row.data.repoIds}>{repositories.map(repo => <option key={repo.id} value={repo.id}>{repo.title}</option>)}</select></Field></div>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save changes</button>
  </form></Modal>
}
function PromptView({ row, notice }: { row: Prompt; notice: (text: string) => void }) {
  const action = useAction()
  const [values, setValues] = useState<Record<string, string>>({}), [note, setNote] = useState(''), [compare, setCompare] = useState('')
  const keys = variables(row.data.content), filled = substitute(row.data.content, values)
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => void copyText(row.data.content, row.id, notice)}>Copy original template</button>
      {keys.length > 0 && <button className={button} disabled={filled.unresolved.length > 0} onClick={() => void copyText(filled.text, row.id, notice)}>Copy completed prompt</button>}
      <button className={button} onClick={() => downloadText(row.data.content, row.title, 'md')}>Export prompt</button></div>
    {keys.length > 0 && <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Template variables</h3><div className="grid gap-2 sm:grid-cols-2">{keys.map(key => <Field key={key} label={key}><textarea className={input} rows={2} value={values[key] ?? ''} onChange={event => setValues({ ...values, [key]: event.target.value })} /></Field>)}</div>
      {filled.unresolved.length > 0 && <p role="status" className="text-sm">Unresolved: {filled.unresolved.join(', ')}</p>}
      <h4 className="font-medium">Completed prompt preview</h4><pre className="whitespace-pre-wrap break-words border border-neutral-200 p-3 text-sm">{filled.text}</pre></section>}
    <section className="space-y-2"><h3 className="font-semibold">Prompt preview</h3><div className="space-y-2 border border-neutral-200 p-3 text-sm"><Markdown content={row.data.content} /></div></section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Version history</h3><div className="flex flex-wrap items-end gap-2"><Field label="Version note"><input className={input} value={note} onChange={event => setNote(event.target.value)} /></Field>
      <button className={button} onClick={() => void action.run(async () => { await promptLibrary.version(row.id, note); setNote('') })}>Save current version</button></div>
      <ul className="space-y-2">{[...row.data.versions].reverse().map(version => <li key={version.id} className="space-y-1 border-t border-neutral-200 py-2 text-sm"><p>{new Date(version.savedAt).toLocaleString()} · {version.note || 'No note'}</p>
        <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setCompare(compare === version.id ? '' : version.id)}>Compare</button><button className={button} onClick={() => void copyText(version.content, row.id, notice)}>Copy version</button><button className={button} onClick={() => void action.run(() => promptLibrary.restoreVersion(row.id, version.id))}>Restore version</button></div>
        {compare === version.id && <div className="grid gap-2 sm:grid-cols-2"><div><h4>Saved version</h4><pre className="whitespace-pre-wrap break-words border p-2">{version.content}</pre></div><div><h4>Current prompt</h4><pre className="whitespace-pre-wrap break-words border p-2">{row.data.content}</pre></div></div>}</li>)}</ul>
      <Feedback error={action.error} /></section>
    {row.data.modelConfigId && <ConfigurationLabel id={row.data.modelConfigId} />}
    {row.data.model && <p className="text-sm">Recommended model: {row.data.model}{row.data.reasoning && ' · ' + row.data.reasoning}{row.data.platform && ' · ' + row.data.platform}</p>}
  </div>
}
function ConfigurationLabel({ id }: { id: string }) { const config = useLiveQuery(() => db.records.get(id), [id]); return <p className="text-sm">Model configuration: {config && !config.deletedAt ? config.title : 'Unavailable'}</p> }
function StepEditor({ row, step, prompts, close }: { row: Workflow; step?: Step; prompts: Prompt[]; close: () => void }) {
  const action = useAction()
  return <Modal title={step ? 'Edit workflow step' : 'Add workflow step'} close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    const value = (key: string) => String(values.get(key) ?? '').trim(), promptId = value('promptId')
    const linked = prompts.find(prompt => prompt.id === promptId)
    const next: Step = { id: step?.id ?? crypto.randomUUID(), title: value('title'), content: String(values.get('content') ?? ''),
      promptId, promptMode: value('promptMode') as 'current' | 'snapshot', promptSnapshot: promptId && value('promptMode') === 'snapshot' ?
        step?.promptMode === 'snapshot' && step.promptId === promptId ? step.promptSnapshot : linked?.data.content ?? '' : '',
      modelConfigId: value('modelConfigId'), model: value('model'), reasoning: value('reasoning'), expected: value('expected'), notes: value('notes') }
    void action.run(async () => { await promptLibrary.save(row.id, row.title, { description: row.data.description, category: row.data.category, tags: row.data.tags,
      notes: row.data.notes, resources: row.data.resources, projectIds: row.data.projectIds, repoIds: row.data.repoIds,
      steps: step ? row.data.steps.map(value => value.id === step.id ? next : value) : [...row.data.steps, next] }); close() }) }}>
    <Field label="Step title"><input name="title" className={input} defaultValue={step?.title} required /></Field>
    <Field label="Step instructions"><textarea name="content" className={input + ' font-mono'} rows={5} defaultValue={step?.content} /></Field>
    <Field label="Saved prompt"><select name="promptId" className={input} defaultValue={step?.promptId}><option value="">None</option>{prompts.map(prompt => <option key={prompt.id} value={prompt.id}>{prompt.title}</option>)}{step?.promptId && !prompts.some(prompt => prompt.id === step.promptId) && <option value={step.promptId}>Unavailable prompt</option>}</select></Field>
    <Field label="Prompt reference mode"><select name="promptMode" className={input} defaultValue={step?.promptMode ?? 'current'}><option value="current">Current prompt</option><option value="snapshot">Saved snapshot</option></select></Field>
    <Field label="Recommended model"><input name="model" className={input} defaultValue={step?.model} /></Field><Field label="Reasoning effort"><input name="reasoning" className={input} defaultValue={step?.reasoning} /></Field>
    <Field label="Expected output"><textarea name="expected" className={input} defaultValue={step?.expected} /></Field><Field label="Notes"><textarea name="notes" className={input} defaultValue={step?.notes} /></Field>
    <ModelSelect current={step?.modelConfigId ?? ''} />
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save step</button>
  </form></Modal>
}
function ModelSelect({ current }: { current: string }) { const configs = useLiveQuery(() => promptLibrary.configurations()) ?? []
  return <Field label="Model configuration"><select name="modelConfigId" className={input} defaultValue={current}><option value="">None</option>{configs.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></Field> }
function WorkflowView({ row, entries, notice }: { row: Workflow; entries: LibraryEntry[]; notice: (text: string) => void }) {
  const [editing, setEditing] = useState<Step | 'new'>()
  const action = useAction()
  const runs = useLiveQuery(() => promptLibrary.runs()) ?? []
  const currentRun = runs.find(run => run.data.workflowId === row.id)
  const prompts = entries.filter(isPrompt)
  const stepContent = (step: Step) => promptLibrary.stepText(step, entries)
  const fullText = row.data.steps.map((step, index) => `${index + 1}. ${step.title}\n${stepContent(step) ?? '[Referenced prompt unavailable]'}${step.expected ? '\nExpected output: ' + step.expected : ''}`).join('\n\n')
  const move = (index: number, target: number) => { const steps = [...row.data.steps]; steps.splice(target, 0, ...steps.splice(index, 1))
    void action.run(() => promptLibrary.save(row.id, row.title, { ...row.data, steps })) }
  return <div className="space-y-3"><div className="flex flex-wrap gap-2"><button className={button} onClick={() => setEditing('new')}>Add step</button>
    <button className={button} onClick={() => void copyText(fullText, row.id, notice)} disabled={!row.data.steps.length || row.data.steps.some(step => step.promptId && stepContent(step) === null)}>Copy complete workflow</button>
    <button className={button} onClick={() => downloadText(fullText, row.title, 'md')}>Export workflow</button>
    <button className={button} onClick={() => void action.run(() => promptLibrary.resetRun(row.id))}>Reset run progress</button></div>
    <p className="text-sm">Run progress: {currentRun?.data.completed.filter(id => row.data.steps.some(step => step.id === id)).length ?? 0}/{row.data.steps.length}</p>
    <ol className="space-y-3">{row.data.steps.map((step, index) => { const content = stepContent(step); return <li key={step.id} className="space-y-2 border-t border-neutral-200 pt-3 text-sm"><div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2"><input type="checkbox" checked={currentRun?.data.completed.includes(step.id) ?? false} onChange={event => void action.run(() => promptLibrary.run(row.id, step.id, event.target.checked))} />Step {index + 1}: {step.title}</label>
      <button className={button} onClick={() => setEditing(step)}>Edit</button><button className={button} disabled={index === 0} onClick={() => move(index, index - 1)}>↑</button><button className={button} disabled={index === row.data.steps.length - 1} onClick={() => move(index, index + 1)}>↓</button>
      <button className={button} onClick={() => void action.run(() => promptLibrary.save(row.id, row.title, { ...row.data, steps: [...row.data.steps.slice(0, index + 1), { ...step, id: crypto.randomUUID(), title: step.title + ' (copy)' }, ...row.data.steps.slice(index + 1)] }))}>Duplicate step</button></div>
      <p>{step.promptId ? step.promptMode === 'current' ? 'Uses current saved prompt' : 'Uses saved prompt snapshot' : 'Step instructions'}{step.promptId && content === null && ' · Referenced prompt unavailable'}</p>
      {step.promptId && <p>{prompts.find(prompt => prompt.id === step.promptId)?.title ?? 'Missing or trashed prompt'}</p>}
      {content !== null && <pre className="whitespace-pre-wrap break-words border border-neutral-200 p-2">{content}</pre>}
      {step.expected && <p>Expected output: {step.expected}</p>}
      {step.model && <p>Model: {step.model}{step.reasoning && ' · ' + step.reasoning}</p>}
      {step.modelConfigId && <ConfigurationLabel id={step.modelConfigId} />}
      <button className={button} disabled={content === null} onClick={() => { if (content !== null) void copyText(content, row.id, notice) }}>Copy step</button></li> })}</ol>
    <Feedback error={action.error} />{editing && <StepEditor row={row} step={editing === 'new' ? undefined : editing} prompts={prompts} close={() => setEditing(undefined)} />}
  </div>
}
function InstructionView({ row, notice }: { row: Instruction; notice: (text: string) => void }) {
  return <div className="space-y-3"><p className="text-sm">{row.data.instructionType || 'Instruction'}</p><div className="flex flex-wrap gap-2"><button className={button} onClick={() => void copyText(row.data.content, row.id, notice)}>Copy content</button>
    <button className={button} onClick={() => downloadText(row.data.content, row.title, 'md')}>Download Markdown</button><button className={button} onClick={() => downloadText(row.data.content, row.title, 'txt')}>Download text</button></div>
    <pre className="whitespace-pre-wrap break-words border border-neutral-200 p-3 text-sm">{row.data.content}</pre></div>
}
function ConfigurationEditor({ row, close }: { row?: Configuration; close: () => void }) {
  const action = useAction()
  return <Modal title={row ? 'Edit model configuration' : 'Add model configuration'} close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    const value = (key: string) => String(values.get(key) ?? '').trim()
    const fields: Omit<ConfigurationData, 'kind' | 'updatedAt'> = { provider: value('provider'), model: value('model'), reasoning: value('reasoning'),
      temperature: value('temperature') ? Number(value('temperature')) : null, maxTokens: value('maxTokens') ? Number(value('maxTokens')) : null, notes: value('notes') }
    void action.run(async () => { await promptLibrary.saveConfiguration(row?.id, value('title'), fields); close() }) }}>
    <Field label="Configuration title"><input name="title" className={input} defaultValue={row?.title} required /></Field>
    <Field label="Provider or platform"><input name="provider" className={input} defaultValue={row?.data.provider} required /></Field>
    <Field label="Model name"><input name="model" className={input} defaultValue={row?.data.model} required /></Field>
    <Field label="Reasoning effort"><input name="reasoning" className={input} defaultValue={row?.data.reasoning} /></Field>
    <Field label="Temperature"><input name="temperature" type="number" min="0" max="2" step="any" className={input} defaultValue={row?.data.temperature ?? ''} /></Field>
    <Field label="Maximum output tokens"><input name="maxTokens" type="number" min="1" step="1" className={input} defaultValue={row?.data.maxTokens ?? ''} /></Field>
    <Field label="Use notes"><textarea name="notes" className={input} defaultValue={row?.data.notes} /></Field>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save configuration</button>
  </form></Modal>
}
function Configurations({ close }: { close: () => void }) {
  const rows = useLiveQuery(() => promptLibrary.configurations()) ?? []
  const [editing, setEditing] = useState<Configuration | 'new'>()
  const [notice, setNotice] = useState('')
  const action = useAction()
  return <Modal title="Model configurations" close={close}><div className="space-y-3"><button className={button} onClick={() => setEditing('new')}>Add configuration</button>
    <ul className="divide-y divide-neutral-200">{rows.map(row => <li key={row.id} className="space-y-1 py-2 text-sm"><h3 className="font-medium">{row.title}</h3><p>{row.data.provider} · {row.data.model} · {row.data.reasoning || 'No reasoning preference'}</p><div className="flex flex-wrap gap-2">
      <button className={button} onClick={() => setEditing(row)}>Edit</button>
      <button className={button} onClick={() => void copyText([row.data.provider, row.data.model, row.data.reasoning, row.data.temperature === null ? '' : 'Temperature: ' + row.data.temperature, row.data.maxTokens === null ? '' : 'Maximum output tokens: ' + row.data.maxTokens, row.data.notes].filter(Boolean).join('\n'), null, setNotice)}>Copy text</button>
      <button className={button} onClick={() => void copyText(JSON.stringify(row.data, null, 2), null, setNotice)}>Copy JSON</button>
      <TrashButton className={button} onClick={() => void action.run(() => library.setTrashed('record', row.id, true))} label={`Trash ${row.title}`} /></div></li>)}</ul>{notice && <p role="status">{notice}</p>}<Feedback error={action.error} /></div>
    {editing && <ConfigurationEditor row={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />}
  </Modal>
}
function Detail({ row, entries, back }: { row: LibraryEntry; entries: LibraryEntry[]; back: () => void }) {
  const [editing, setEditing] = useState(false), [trash, setTrash] = useState(false), [notice, setNotice] = useState('')
  const action = useAction()
  const projectList = useLiveQuery(() => projects.list()) ?? []
  const repos = useLiveQuery(() => linkLibrary.list('github-repos')) ?? []
  return <div className="space-y-4"><button className={button} onClick={back}>Back to library</button><h2 className="text-2xl font-semibold">{row.title}</h2>
    <p className="text-sm text-neutral-600">{labels[row.data.kind]} · {row.data.category || 'Uncategorized'} · {row.data.copyCount} copies</p>
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setEditing(true)}>Edit</button><button className={button} onClick={() => void action.run(() => promptLibrary.duplicate(row.id))}>Duplicate</button>
      {(['favorite', 'pinned', 'archived'] as const).map(key => <button key={key} className={button} onClick={() => void action.run(() => promptLibrary.flag(row.id, key))}>{row.data[key] ? 'Remove ' + key : key === 'archived' ? 'Archive' : 'Mark ' + key}</button>)}
      <TrashButton className={button} onClick={() => setTrash(true)} label="Move to Trash" /></div>
    {row.data.description && <p className="whitespace-pre-wrap text-sm">{row.data.description}</p>}
    {isPrompt(row) ? <PromptView row={row} notice={setNotice} /> : isWorkflow(row) ? <WorkflowView row={row} entries={entries} notice={setNotice} /> : <InstructionView row={row} notice={setNotice} />}
    {row.data.notes && <section className="text-sm"><h3 className="font-semibold">Personal notes</h3><p className="whitespace-pre-wrap">{row.data.notes}</p></section>}
    {row.data.resources.map(url => <a key={url} href={url} target="_blank" rel="noreferrer" className="block break-all text-sm underline">{url}</a>)}
    {row.data.projectIds.length > 0 && <section className="text-sm"><h3 className="font-semibold">Related projects</h3>{row.data.projectIds.map(id => { const project = projectList.find(value => value.id === id); return project ? <Link key={id} className="block underline" to={'/project-and-idea-incubator?item=' + id}>{project.title}</Link> : <p key={id}>Project unavailable</p> })}</section>}
    {row.data.repoIds.length > 0 && <section className="text-sm"><h3 className="font-semibold">Related repositories</h3>{row.data.repoIds.map(id => { const repo = repos.find(value => value.id === id); return repo ? <a key={id} href={repo.data.url} target="_blank" rel="noreferrer" className="block underline">{repo.title}</a> : <p key={id}>Repository unavailable</p> })}</section>}
    <RecordFiles id={row.id} />{notice && <p role="status" className="text-sm">{notice}</p>}<Feedback error={action.error} />
    {editing && <EntryEditor row={row} close={() => setEditing(false)} />}
    {trash && <Modal title="Move entry to Trash?" close={() => setTrash(false)}><p className="mb-3 text-sm">The entry and attachments can be restored from Trash.</p><TrashButton className={button} onClick={() => void action.run(async () => { await library.setTrashed('record', row.id, true); setTrash(false); back() })} label="Move to Trash" /></Modal>}
  </div>
}
export function PromptLibrary() {
  const [params, setParams] = useSearchParams()
  const tab = tabs.find(value => value.key === params.get('tab')) ?? tabs[0]
  const id = params.get('item')
  const entries = useLiveQuery(() => promptLibrary.list()) ?? []
  const row = entries.find(value => value.id === id)
  const [quick, setQuick] = useState<LibraryKind>(), [configs, setConfigs] = useState(false), [query, setQuery] = useState(''), [category, setCategory] = useState(''), [model, setModel] = useState(''), [platform, setPlatform] = useState(''), [favorites, setFavorites] = useState(false), [pinned, setPinned] = useState(false), [archived, setArchived] = useState(false), [sort, setSort] = useState('Recently edited')
  const action = useAction()
  const listed = entries.filter(value => value.data.kind === tab.kind && value.data.archived === archived && (!favorites || value.data.favorite) && (!pinned || value.data.pinned) && (!category || value.data.category === category) && (!model || isPrompt(value) && value.data.model === model) && (!platform || isPrompt(value) && value.data.platform === platform) &&
    [value.title, value.data.description, value.data.category, ...value.data.tags, textOf(value), ...(isPrompt(value) ? [value.data.model, value.data.platform] : [])].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  listed.sort((a, b) => Number(b.data.pinned) - Number(a.data.pinned) || (sort === 'Recently added' ? b.createdAt.localeCompare(a.createdAt) : sort === 'Recently copied' ? b.data.lastCopiedAt.localeCompare(a.data.lastCopiedAt) : sort === 'Most copied' ? b.data.copyCount - a.data.copyCount : sort === 'Alphabetical' ? a.title.localeCompare(b.title) : b.data.updatedAt.localeCompare(a.data.updatedAt)))
  return <div className="space-y-4"><div className="flex flex-wrap gap-2" role="tablist" aria-label="Library sections">{tabs.map(value => <button key={value.key} role="tab" aria-selected={tab.key === value.key} className={button + ' aria-selected:bg-neutral-200'} onClick={() => { setModel(''); setPlatform(''); setCategory(''); setParams({ tab: value.key }) }}>{value.label}</button>)}</div>
    {id ? row ? <Detail row={row} entries={entries} back={() => setParams({ tab: tab.key })} /> : <><button className={button} onClick={() => setParams({ tab: tab.key })}>Back to library</button><p role="status">Entry unavailable. Check Trash.</p></> : <>
      <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setQuick(tab.kind)}>Quick Add</button><label className={button + ' cursor-pointer'}>Import Markdown or text<input type="file" className="sr-only" accept=".md,.markdown,.txt,text/plain,text/markdown" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void action.run(async () => { const saved = await promptLibrary.importText(file, tab.kind === 'prompt' ? 'prompt' : 'instruction'); setParams({ tab: tab.kind === 'prompt' ? 'prompts' : 'instructions', item: saved }) }) }} /></label>
        <button className={button} onClick={() => setConfigs(true)}>Model configurations</button><button className={button} onClick={() => void action.run(() => promptLibrary.exportJson())}>Export library JSON</button>
        <label className={button + ' cursor-pointer'}>Import library JSON<input type="file" className="sr-only" accept=".json,application/json" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void action.run(() => promptLibrary.importJson(file)) }} /></label><OpenTrashButton /></div>
      <div className="flex flex-wrap gap-2"><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>Favorites</button><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={pinned} onClick={() => setPinned(!pinned)}>Pinned</button><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={archived} onClick={() => setArchived(!archived)}>Archived</button></div>
      <div className="grid gap-2 sm:grid-cols-3"><Field label="Search library"><input className={input} type="search" value={query} onChange={event => setQuery(event.target.value)} /></Field>
        <Field label="Category filter"><select className={input} value={category} onChange={event => setCategory(event.target.value)}><option value="">All</option>{[...new Set(entries.filter(value => value.data.kind === tab.kind).map(value => value.data.category).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Model filter"><select className={input} value={model} onChange={event => setModel(event.target.value)}><option value="">All</option>{[...new Set(entries.filter(isPrompt).map(value => value.data.model).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Platform filter"><select className={input} value={platform} onChange={event => setPlatform(event.target.value)}><option value="">All</option>{[...new Set(entries.filter(isPrompt).map(value => value.data.platform).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Sort"><select className={input} value={sort} onChange={event => setSort(event.target.value)}>{['Recently edited', 'Recently added', 'Recently copied', 'Most copied', 'Alphabetical'].map(value => <option key={value}>{value}</option>)}</select></Field></div>
      <ul className="divide-y divide-neutral-200">{listed.map(value => <li key={value.id} className="py-3"><Link className="font-semibold underline" to={'?tab=' + tab.key + '&item=' + value.id}>{value.title}</Link><p className="text-sm text-neutral-600">{value.data.category || 'Uncategorized'} · {value.data.copyCount} copies{value.data.pinned && ' · Pinned'}</p><p className="line-clamp-2 whitespace-pre-wrap text-sm">{value.data.description || textOf(value)}</p></li>)}</ul>
      {listed.length === 0 && <p role="status" className="text-sm">No matching entries.</p>}
      <Feedback error={action.error} />
    </>}
    {quick && <QuickAdd kind={quick} close={() => setQuick(undefined)} saved={saved => { setQuick(undefined); setParams({ tab: tab.key, item: saved }) }} />}
    {configs && <Configurations close={() => setConfigs(false)} />}
  </div>
}
