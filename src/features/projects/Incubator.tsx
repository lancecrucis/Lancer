import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { db } from '../../data/db'
import { library } from '../../data/library'
import { RecordFiles } from '../capture/Shared'
import { Feedback, Field, useAction } from '../checklist/controls'
import { checklist } from '../checklist/service'
import { roadmaps } from '../roadmaps/service'
import { progress as roadmapProgress } from '../roadmaps/model'
import { linkLibrary } from '../link-library/service'
import { isBlock } from '../time-blocks/model'
import { OpenTrashButton } from '../Trash'
import { projects } from './service'
import { featureStatuses, priorities, statuses, type Feature, type Priority, type Project, type Technology } from './model'

const today = () => { const day = new Date(); return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-') }
function Cover({ item }: { item: Project }) {
  const file = useLiveQuery(() => item.data.coverId ? db.attachments.get(item.data.coverId) : undefined, [item.data.coverId])
  const [url, setUrl] = useState('')
  useEffect(() => { if (!file || file.deletedAt || !file.mime.startsWith('image/')) { setUrl(''); return }
    const next = URL.createObjectURL(file.blob); setUrl(next); return () => URL.revokeObjectURL(next) }, [file])
  return url ? <img className="max-h-48 max-w-full object-contain" src={url} alt="Project cover" /> :
    <div className="grid h-24 w-32 place-items-center border border-neutral-200 text-xs text-neutral-500">{item.data.stage === 'idea' ? 'Idea' : 'Project'}</div>
}
function QuickForm({ stage, close, saved }: { stage: 'idea' | 'project'; close: () => void; saved: (id: string) => void }) {
  const action = useAction()
  return <Modal title={stage === 'idea' ? 'Add Idea' : 'Add Project'} close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    void action.run(async () => { const id = await projects.create(String(values.get('title')), String(values.get('description')), String(values.get('resource')), stage); saved(id) }) }}>
    <Field label="Title"><input name="title" className={input} autoFocus required /></Field>
    <Field label="Short description"><textarea name="description" className={input} rows={2} /></Field>
    <Field label="Resource URL"><input name="resource" type="url" className={input} /></Field>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save {stage}</button>
  </form></Modal>
}
const fields = [
  ['description', 'Short description'], ['problem', 'Problem statement'], ['solution', 'Proposed solution'],
  ['audience', 'Target audience'], ['objectives', 'Objectives'], ['requirements', 'Technical requirements'],
  ['alternatives', 'Existing alternatives'], ['risks', 'Risks and challenges'], ['notes', 'Personal notes'], ['team', 'Team information'],
] as const
function Editor({ item, close }: { item: Project; close: () => void }) {
  const action = useAction()
  return <Modal title="Edit project details" close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    const value = (key: string) => String(values.get(key) ?? '').trim()
    void action.run(async () => { await projects.save(item.id, value('title'), {
      stage: value('stage') as 'idea' | 'project', description: value('description'), problem: value('problem'),
      solution: value('solution'), audience: value('audience'), objectives: value('objectives'),
      requirements: value('requirements'), alternatives: value('alternatives'), risks: value('risks'),
      notes: value('notes'), team: value('team'), category: value('category'),
      tags: value('tags').split(',').map(tag => tag.trim()).filter(Boolean), priority: value('priority') as Priority,
      progress: value('progress') ? Number(value('progress')) : null, start: value('start'), target: value('target'),
      release: value('release'), resources: value('resources').split(/\r?\n/).map(url => url.trim()).filter(Boolean),
      deployment: value('deployment'),
    }); close() }) }}>
    <Field label="Title"><input name="title" className={input} defaultValue={item.title} required /></Field>
    <div className="grid gap-2 sm:grid-cols-2">
      <Field label="Type"><select name="stage" className={input} defaultValue={item.data.stage}><option value="idea">Idea</option><option value="project">Project</option></select></Field>
      <Field label="Category"><input name="category" className={input} defaultValue={item.data.category} /></Field>
      <Field label="Tags"><input name="tags" className={input} defaultValue={item.data.tags.join(', ')} placeholder="Comma separated" /></Field>
      <Field label="Priority"><select name="priority" className={input} defaultValue={item.data.priority}>{priorities.map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Progress percentage"><input type="number" min="0" max="100" name="progress" className={input} defaultValue={item.data.progress ?? ''} /></Field>
      <Field label="Start date"><input type="date" name="start" className={input} defaultValue={item.data.start} /></Field>
      <Field label="Target date"><input type="date" name="target" className={input} defaultValue={item.data.target} /></Field>
      <Field label="Release date"><input type="date" name="release" className={input} defaultValue={item.data.release} /></Field>
    </div>
    {fields.map(([key, label]) => <Field key={key} label={label}><textarea name={key} className={input} rows={2} defaultValue={item.data[key]} /></Field>)}
    <Field label="Research resource URLs"><textarea name="resources" className={input} rows={3} defaultValue={item.data.resources.join('\n')} placeholder="One URL per line" /></Field>
    <Field label="Deployment URL"><input name="deployment" type="url" className={input} defaultValue={item.data.deployment} /></Field>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save details</button>
  </form></Modal>
}
function FeatureEditor({ item, feature, close }: { item: Project; feature?: Feature; close: () => void }) {
  const action = useAction()
  return <Modal title={feature ? 'Edit feature' : 'Add feature'} close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    const next: Feature = { id: feature?.id ?? crypto.randomUUID(), title: String(values.get('title')).trim(), description: String(values.get('description')).trim(),
      priority: String(values.get('priority')) as Priority, status: String(values.get('status')), taskId: feature?.taskId ?? '', deletedAt: feature?.deletedAt ?? null }
    void action.run(async () => { await projects.features(item.id, feature ? item.data.features.map(row => row.id === feature.id ? next : row) : [...item.data.features, next]); close() }) }}>
    <Field label="Feature name"><input name="title" className={input} defaultValue={feature?.title} required /></Field>
    <Field label="Description"><textarea name="description" className={input} defaultValue={feature?.description} /></Field>
    <Field label="Priority"><select name="priority" className={input} defaultValue={feature?.priority ?? 'None'}>{priorities.map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Implementation status"><select name="status" className={input} defaultValue={feature?.status ?? 'Proposed'}>{featureStatuses.map(value => <option key={value}>{value}</option>)}</select></Field>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save feature</button>
  </form></Modal>
}
function TechnologyEditor({ item, entry, close }: { item: Project; entry?: Technology; close: () => void }) {
  const action = useAction()
  return <Modal title={entry ? 'Edit technology' : 'Add technology'} close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    const next: Technology = { id: entry?.id ?? crypto.randomUUID(), name: String(values.get('name')).trim(), category: String(values.get('category')).trim(),
      url: String(values.get('url')).trim(), notes: String(values.get('notes')).trim() }
    void action.run(async () => { await projects.stack(item.id, entry ? item.data.stack.map(row => row.id === entry.id ? next : row) : [...item.data.stack, next]); close() }) }}>
    <Field label="Technology name"><input name="name" className={input} defaultValue={entry?.name} required /></Field>
    <Field label="Technology category"><input name="category" list="technology-categories" className={input} defaultValue={entry?.category} /></Field><datalist id="technology-categories">{['Programming Languages', 'Frontend', 'Backend', 'Database', 'Libraries', 'APIs', 'AI Models', 'Development Tools', 'Deployment'].map(value => <option key={value} value={value} />)}</datalist>
    <Field label="Documentation URL"><input name="url" type="url" className={input} defaultValue={entry?.url} /></Field>
    <Field label="Selection notes"><textarea name="notes" className={input} defaultValue={entry?.notes} /></Field>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save technology</button>
  </form></Modal>
}
function TaskEditor({ item, feature, close }: { item: Project; feature?: Feature; close: () => void }) {
  const action = useAction()
  return <Modal title="Create Checklist task" close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    void action.run(async () => { await projects.createTask(item.id, String(values.get('title')), String(values.get('description')), String(values.get('due')), String(values.get('priority')) as Priority, feature?.id); close() }) }}>
    <Field label="Task title"><input name="title" className={input} defaultValue={feature?.title ?? item.title} required /></Field>
    <Field label="Description"><textarea name="description" className={input} defaultValue={feature?.description ?? item.data.description} /></Field>
    <Field label="Due date"><input name="due" type="date" className={input} defaultValue={item.data.target} /></Field>
    <Field label="Priority"><select name="priority" className={input} defaultValue={feature?.priority ?? item.data.priority}>{priorities.map(value => <option key={value}>{value}</option>)}</select></Field>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Create task</button>
  </form></Modal>
}
function Detail({ item, back }: { item: Project; back: () => void }) {
  const [edit, setEdit] = useState(false), [feature, setFeature] = useState<Feature | 'new'>(), [technology, setTechnology] = useState<Technology | 'new'>(), [task, setTask] = useState<Feature | 'project'>(), [trash, setTrash] = useState(false)
  const action = useAction()
  const allTasks = useLiveQuery(() => checklist.listTasks()) ?? []
  const allRoadmaps = useLiveQuery(() => roadmaps.list()) ?? []
  const allRepos = useLiveQuery(() => linkLibrary.list('github-repos')) ?? []
  const allSocial = useLiveQuery(() => linkLibrary.list('doom-scrolled')) ?? []
  const files = useLiveQuery(() => db.attachments.where('recordId').equals(item.id).toArray(), [item.id]) ?? []
  const blocks = useLiveQuery(() => db.records.where('[moduleId+data.kind]').equals(['time-block-maker', 'time-block']).toArray())?.filter(isBlock).filter(row => !row.deletedAt && row.data.projectId === item.id) ?? []
  const linkedTasks = allTasks.filter(row => item.data.taskIds.includes(row.id))
  const minutes = blocks.reduce((total, row) => total + Math.max(0, row.data.end - row.data.start) / 60000, 0)
  const moveFeature = (index: number, direction: number) => { const next = [...item.data.features]; const target = index + direction; if (target < 0 || target >= next.length) return
    const [row] = next.splice(index, 1); next.splice(target, 0, row); void action.run(() => projects.features(item.id, next)) }
  return <div className="space-y-4">
    <button className={button} onClick={back}>Back to projects</button>
    <div className="flex flex-wrap gap-4"><Cover item={item} /><div><h2 className="text-2xl font-semibold">{item.title}</h2><p className="text-sm text-neutral-600">{item.data.stage === 'idea' ? 'Idea' : 'Project'} · {item.data.category || 'Uncategorized'}</p></div></div>
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setEdit(true)}>Edit details</button>
      <button className={button} onClick={() => void action.run(() => projects.duplicate(item.id))}>Duplicate</button>
      {(['favorite', 'pinned', 'archived'] as const).map(key => <button key={key} className={button} onClick={() => void action.run(() => projects.flag(item.id, key))}>{item.data[key] ? 'Remove ' + key : key === 'archived' ? 'Archive' : 'Mark ' + key}</button>)}
      <TrashButton className={button} onClick={() => setTrash(true)} label="Move to Trash" /></div>
    <Field label="Development status"><select className={input + ' max-w-xs'} value={item.data.status} onChange={event => void action.run(() => projects.status(item.id, event.target.value))}>{statuses.map(value => <option key={value}>{value}</option>)}</select></Field>
    <p className="whitespace-pre-wrap text-sm">{item.data.description}</p>
    <dl className="grid gap-2 text-sm sm:grid-cols-3">{[['Priority', item.data.priority], ['Progress', item.data.progress === null ? 'Unspecified' : item.data.progress + '%'], ['Target', item.data.target || 'Unspecified'], ['Start', item.data.start || 'Unspecified'], ['Release', item.data.release || 'Unspecified'], ['Tags', item.data.tags.join(', ') || 'None']].map(([label, value]) => <div key={label}><dt className="text-neutral-600">{label}</dt><dd>{value}</dd></div>)}</dl>
    <section className="space-y-2"><h3 className="font-semibold">Planning</h3>{fields.slice(1).map(([key, label]) => item.data[key] && <div key={key} className="text-sm"><h4 className="font-medium">{label}</h4><p className="whitespace-pre-wrap">{item.data[key]}</p></div>)}</section>
    <details><summary className="cursor-pointer">Status history</summary><ol className="space-y-1 text-sm">{item.data.history.map((row, index) => <li key={index}>{row.status} · {new Date(row.at).toLocaleString()}</li>)}</ol></details>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><div className="flex items-center gap-2"><h3 className="font-semibold">Feature inventory</h3><button className={button} onClick={() => setFeature('new')}>Add feature</button></div>
      <ul className="divide-y divide-neutral-200">{item.data.features.map((row, index) => !row.deletedAt && <li key={row.id} className="flex flex-wrap items-center gap-2 py-2 text-sm"><span className="min-w-32 flex-1">{row.title} · {row.status} · {row.priority}{row.description && <span className="block whitespace-pre-wrap">{row.description}</span>}</span>
        {row.taskId ? <Link className="underline" to={'/checklist?task=' + row.taskId}>Open task</Link> : <><button className={button} onClick={() => setTask(row)}>Create task</button><select aria-label={'Link task to ' + row.title} className={input + ' max-w-40'} value="" onChange={event => { if (event.target.value) void action.run(() => projects.linkFeatureTask(item.id, row.id, event.target.value)) }}><option value="">Link existing task</option>{allTasks.filter(task => !item.data.taskIds.includes(task.id)).map(task => <option key={task.id} value={task.id}>{task.title}</option>)}</select></>}
        <button className={button} onClick={() => setFeature(row)}>Edit</button><button className={button} disabled={index === 0} onClick={() => moveFeature(index, -1)}>↑</button><button className={button} disabled={index === item.data.features.length - 1} onClick={() => moveFeature(index, 1)}>↓</button>
        <TrashButton className={button} onClick={() => void action.run(() => projects.features(item.id, item.data.features.map(entry => entry.id === row.id ? { ...entry, deletedAt: new Date().toISOString() } : entry)))} label={`Trash feature ${row.title}`} /></li>)}</ul>
      {item.data.features.some(row => row.deletedAt) && <details><summary className="cursor-pointer text-sm">Trashed features</summary><ul className="space-y-1 text-sm">{item.data.features.filter(row => row.deletedAt).map(row => <li key={row.id} className="flex items-center gap-2">{row.title}<button className={button} onClick={() => void action.run(() => projects.features(item.id, item.data.features.map(entry => entry.id === row.id ? { ...entry, deletedAt: null } : entry)))}>Restore feature</button></li>)}</ul></details>}</section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><div className="flex items-center gap-2"><h3 className="font-semibold">Technology stack</h3><button className={button} onClick={() => setTechnology('new')}>Add technology</button></div>
      <ul className="space-y-2 text-sm">{item.data.stack.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2"><span className="flex-1">{row.name} · {row.category} {row.notes && '· ' + row.notes}</span>{row.url && <a href={row.url} target="_blank" rel="noreferrer" className="underline">Documentation</a>}
        <button className={button} onClick={() => setTechnology(row)}>Edit</button><button className={button} onClick={() => void action.run(() => projects.stack(item.id, item.data.stack.filter(entry => entry.id !== row.id)))}>Remove</button></li>)}</ul></section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Related Checklist tasks · {linkedTasks.filter(row => row.data.completedAt).length}/{linkedTasks.length} complete</h3>
      <button className={button} onClick={() => setTask('project')}>Create project task</button>
      <Field label="Link existing task"><select className={input + ' max-w-sm'} value="" onChange={event => { if (event.target.value) void action.run(() => projects.tasks(item.id, [...item.data.taskIds, event.target.value])) }}><option value="">Choose task</option>{allTasks.filter(row => !item.data.taskIds.includes(row.id)).map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></Field>
      <ul className="space-y-1 text-sm">{linkedTasks.map(row => <li key={row.id}><Link className="underline" to={'/checklist?task=' + row.id}>{row.title}</Link> · {row.data.completedAt ? 'Completed' : 'Open'} <button className={button} onClick={() => void action.run(() => projects.tasks(item.id, item.data.taskIds.filter(id => id !== row.id)))}>Unlink</button></li>)}</ul></section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Roadmaps</h3><Field label="Link existing roadmap"><select className={input + ' max-w-sm'} value="" onChange={event => { if (event.target.value) void action.run(() => projects.roadmaps(item.id, [...item.data.roadmapIds, event.target.value])) }}><option value="">Choose roadmap</option>{allRoadmaps.filter(row => !item.data.roadmapIds.includes(row.id)).map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></Field>
      {allRoadmaps.filter(row => item.data.roadmapIds.includes(row.id)).map(row => <div key={row.id} className="text-sm"><Link className="underline" to={'/roadmaps?roadmap=' + row.id}>{row.title}</Link> <RoadProgress id={row.id} /> <button className={button} onClick={() => void action.run(() => projects.roadmaps(item.id, item.data.roadmapIds.filter(id => id !== row.id)))}>Unlink</button></div>)}</section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Repositories</h3>
      <Field label="Link saved GitHub repository"><select className={input + ' max-w-sm'} value="" onChange={event => { if (event.target.value) void action.run(() => projects.repositories(item.id, [...item.data.repositories, { id: event.target.value, role: 'Project' }])) }}><option value="">Choose repository</option>{allRepos.filter(row => !item.data.repositories.some(link => link.id === row.id)).map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></Field>
      <RepositoryForm item={item} />
      <ul className="space-y-1 text-sm">{item.data.repositories.map(link => { const row = allRepos.find(repo => repo.id === link.id); return row && <li key={link.id} className="flex flex-wrap items-center gap-2"><a className="underline" href={row.data.url} target="_blank" rel="noreferrer">{row.title}</a><span>{row.data.kind === 'github-repo' ? row.data.repo.description : ''}</span><select aria-label={'Role for ' + row.title} className={input + ' max-w-36'} value={link.role} onChange={event => void action.run(() => projects.repositories(item.id, item.data.repositories.map(value => value.id === link.id ? { ...value, role: event.target.value as 'Project' | 'Reference' } : value)))}><option>Project</option><option>Reference</option></select>
        <button className={button} onClick={() => void action.run(() => projects.repositories(item.id, item.data.repositories.filter(value => value.id !== link.id)))}>Unlink</button></li> })}</ul></section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Research and resources</h3>{item.data.resources.map(url => <a key={url} className="block break-all text-sm underline" href={url} target="_blank" rel="noreferrer">{url}</a>)}
      {item.data.deployment && <a className="block break-all text-sm underline" href={item.data.deployment} target="_blank" rel="noreferrer">Deployment: {item.data.deployment}</a>}
      <Field label="Link saved discovery"><select className={input + ' max-w-sm'} value="" onChange={event => { if (event.target.value) void action.run(() => projects.save(item.id, item.title, { ...item.data, resources: [...item.data.resources, event.target.value] })) }}><option value="">Choose discovery</option>{allSocial.map(row => <option key={row.id} value={row.data.url}>{row.title}</option>)}</select></Field></section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Time blocks</h3><p className="text-sm">Scheduled: {Math.round(minutes / 60 * 10) / 10} h · Actual working time is not tracked.</p>
      <div className="flex flex-wrap gap-2">{['Development', 'Research', 'Planning', 'Testing'].map(purpose => <Link key={purpose} className={button} to={'/time-block-maker?' + new URLSearchParams({ project: item.id, purpose })}>Schedule {purpose.toLowerCase()}</Link>)}</div>
      <ul className="space-y-1 text-sm">{blocks.map(row => <li key={row.id}>{row.title} · {new Date(row.data.start).toLocaleString()} · {Math.round((row.data.end - row.data.start) / 60000)} min</li>)}</ul></section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Cover and attachments</h3><Field label="Cover image"><select className={input + ' max-w-sm'} value={item.data.coverId} onChange={event => void action.run(() => projects.cover(item.id, event.target.value))}><option value="">None</option>{files.filter(file => !file.deletedAt && file.mime.startsWith('image/')).map(file => <option key={file.id} value={file.id}>{file.name}</option>)}</select></Field><p className="text-xs text-neutral-600">Upload an image below, then choose it as the cover.</p><RecordFiles id={item.id} /></section>
    <Feedback error={action.error} />
    {edit && <Editor item={item} close={() => setEdit(false)} />}
    {feature && <FeatureEditor item={item} feature={feature === 'new' ? undefined : feature} close={() => setFeature(undefined)} />}
    {technology && <TechnologyEditor item={item} entry={technology === 'new' ? undefined : technology} close={() => setTechnology(undefined)} />}
    {task && <TaskEditor item={item} feature={task === 'project' ? undefined : task} close={() => setTask(undefined)} />}
    {trash && <Modal title="Move project to Trash?" close={() => setTrash(false)}><p className="mb-3 text-sm">Linked tasks, repositories, roadmaps, and time blocks stay in place.</p><TrashButton className={button} onClick={() => void action.run(async () => { await library.setTrashed('record', item.id, true); setTrash(false); back() })} label="Move to Trash" /></Modal>}
  </div>
}
function RoadProgress({ id }: { id: string }) { const graph = useLiveQuery(() => roadmaps.read(id), [id]); return <span>{graph ? roadmapProgress(graph).percent + '% roadmap progress' : ''}</span> }
function RepositoryForm({ item }: { item: Project }) { const action = useAction(); return <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form)
  void action.run(async () => { await projects.addRepository(item.id, String(data.get('url')), String(data.get('role')) as 'Project' | 'Reference'); form.reset() }) }}>
  <Field label="New GitHub URL"><input name="url" type="url" className={input} required /></Field><Field label="Repository role"><select name="role" className={input}><option>Project</option><option>Reference</option></select></Field><button className={button} disabled={action.busy}>Save repository</button><Feedback error={action.error} /></form> }
export function Incubator() {
  const entries = useLiveQuery(() => projects.list()) ?? []
  const tasks = useLiveQuery(() => checklist.listTasks()) ?? []
  const [params, setParams] = useSearchParams(); const id = params.get('item'); const item = entries.find(row => row.id === id)
  const [quick, setQuick] = useState<'idea' | 'project'>(), [search, setSearch] = useState(''), [status, setStatus] = useState(''), [category, setCategory] = useState(''), [tag, setTag] = useState(''), [priority, setPriority] = useState(''), [sort, setSort] = useState('Recently updated'), [view, setView] = useState('List'), [favorites, setFavorites] = useState(false), [archived, setArchived] = useState(false)
  const action = useAction(); const query = search.trim().toLowerCase()
  const rows = entries.filter(row => row.data.archived === archived && (!favorites || row.data.favorite) && (!status || row.data.status === status) && (!category || row.data.category === category) && (!tag || row.data.tags.includes(tag)) && (!priority || row.data.priority === priority) &&
    [row.title, row.data.description, row.data.category, ...row.data.tags, ...row.data.stack.map(entry => entry.name)].join(' ').toLowerCase().includes(query))
  rows.sort((a, b) => Number(b.data.pinned) - Number(a.data.pinned) || (sort === 'Recently added' ? b.createdAt.localeCompare(a.createdAt) : sort === 'Priority' ? priorities.indexOf(b.data.priority) - priorities.indexOf(a.data.priority) : sort === 'Target date' ? (a.data.target || '9999').localeCompare(b.data.target || '9999') : b.data.updatedAt.localeCompare(a.data.updatedAt)))
  const linked = new Set(entries.flatMap(row => row.data.taskIds)); const completedTasks = tasks.filter(row => linked.has(row.id) && row.data.completedAt).length
  const counts = [['Ideas and projects', entries.length], ['Building', entries.filter(row => row.data.status === 'Building').length], ['On hold', entries.filter(row => row.data.status === 'On Hold').length], ['Shipped', entries.filter(row => row.data.status === 'Shipped').length], ['Completed tasks', completedTasks], ['Upcoming deadlines', entries.filter(row => row.data.target && row.data.target >= today()).length]]
  return <div className="space-y-4">{id ? item ? <Detail item={item} back={() => setParams({})} /> : <><button className={button} onClick={() => setParams({})}>Back to projects</button><p role="status">Project unavailable. Check Trash.</p></> : <>
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setQuick('idea')}>Add Idea</button><button className={button} onClick={() => setQuick('project')}>Add Project</button><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>Favorites</button><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={archived} onClick={() => setArchived(!archived)}>Archived</button><OpenTrashButton /></div>
    <dl className="flex flex-wrap gap-4 border-y border-neutral-200 py-2 text-sm">{counts.map(([label, value]) => <div key={label}><dt className="text-neutral-600">{label}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>
    <div className="grid gap-2 sm:grid-cols-3"><Field label="Search"><input className={input} type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
      <Field label="Status filter"><select className={input} value={status} onChange={event => setStatus(event.target.value)}><option value="">All</option>{statuses.map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Category filter"><select className={input} value={category} onChange={event => setCategory(event.target.value)}><option value="">All</option>{[...new Set(entries.map(row => row.data.category).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Tag filter"><select className={input} value={tag} onChange={event => setTag(event.target.value)}><option value="">All</option>{[...new Set(entries.flatMap(row => row.data.tags))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Priority filter"><select className={input} value={priority} onChange={event => setPriority(event.target.value)}><option value="">All</option>{priorities.map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Sort"><select className={input} value={sort} onChange={event => setSort(event.target.value)}>{['Recently updated', 'Recently added', 'Priority', 'Target date'].map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="View"><select className={input} value={view} onChange={event => setView(event.target.value)}><option>List</option><option>Kanban</option></select></Field></div>
    {rows.length === 0 && <p role="status">No matching projects.</p>}
    {view === 'Kanban' ? <div className="flex gap-3 overflow-x-auto pb-3">{statuses.map(column => <section key={column} className="w-48 shrink-0 border border-neutral-200 p-2"><h2 className="mb-2 font-semibold">{column} ({rows.filter(row => row.data.status === column).length})</h2>{rows.filter(row => row.data.status === column).map(row => <div key={row.id} className="space-y-2 border-t border-neutral-200 py-2 text-sm"><Link className="font-medium underline" to={'?item=' + row.id}>{row.title}</Link><select aria-label={'Status for ' + row.title} className={input} value={row.data.status} onChange={event => void action.run(() => projects.status(row.id, event.target.value))}>{statuses.map(value => <option key={value}>{value}</option>)}</select></div>)}</section>)}</div> :
      <ul className="divide-y divide-neutral-200">{rows.map(row => <li key={row.id} className="flex gap-3 py-3"><Cover item={row} /><div className="min-w-0 flex-1"><Link className="break-words font-semibold underline" to={'?item=' + row.id}>{row.title}</Link><p className="text-sm text-neutral-600">{row.data.status} · {row.data.stage} · {row.data.category || 'Uncategorized'}{row.data.pinned && ' · Pinned'}</p><p className="line-clamp-2 text-sm">{row.data.description}</p>{row.data.target && <p className="text-xs">Target: {row.data.target}</p>}</div></li>)}</ul>}
    <Feedback error={action.error} />
  </>}{quick && <QuickForm stage={quick} close={() => setQuick(undefined)} saved={saved => { setQuick(undefined); setParams({ item: saved }) }} />}</div>
}
