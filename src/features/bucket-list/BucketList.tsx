import { useEffect, useMemo, useState, type ClipboardEvent, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { db, errorMessage } from '../../data/db'
import { library } from '../../data/library'
import { Field, Feedback, useAction } from '../checklist/controls'
import { RecordFiles } from '../capture/Shared'
import { OpenTrashButton } from '../Trash'
import { roadmaps } from '../roadmaps/service'
import { progress as roadmapProgress } from '../roadmaps/model'
import { projects } from '../projects/service'
import { learningItems } from '../knowledge/model'
import { skills } from '../inventory/model'
import { checklist } from '../checklist/service'
import { resourceVault } from '../resource-vault/service'
import { bucket } from './service'
import { milestoneProgress, priorities, remainingBudget, statuses, suggestedCategories, targetInfo,
  type Category, type Goal, type GoalData, type Milestone } from './model'

const viewKey = 'bucket-list:view'
const comma = (value: string) => [...new Set(value.split(',').map(part => part.trim()).filter(Boolean))]
const lines = (value: string) => value.split(/\r?\n/).map(part => part.trim()).filter(Boolean)
const nullable = (value: string) => value.trim() === '' ? null : Number(value)
type Option = { id: string; title: string }
type Relations = { roadmaps: Option[]; projects: Option[]; learning: Option[]; skills: Option[]; tasks: Option[]; resources: Option[] }
const noRelations: Relations = { roadmaps: [], projects: [], learning: [], skills: [], tasks: [], resources: [] }

function Cover({ goal, small = false }: { goal: Goal; small?: boolean }) {
  const file = useLiveQuery(() => goal.data.coverId ? db.attachments.get(goal.data.coverId) : undefined, [goal.data.coverId])
  const [url, setUrl] = useState('')
  useEffect(() => { if (!file || file.deletedAt || !file.mime.startsWith('image/')) { setUrl(''); return }
    const next = URL.createObjectURL(file.blob); setUrl(next); return () => URL.revokeObjectURL(next) }, [file])
  return <div className={(small ? 'h-20 w-20' : 'aspect-[4/3] w-full') + ' grid shrink-0 place-items-center overflow-hidden border border-neutral-200 bg-neutral-100'}>
    {url ? <img src={url} alt={`${goal.title} cover`} className="h-full w-full object-cover" /> : <span className="p-2 text-center text-xs text-neutral-600">Goal</span>}
  </div>
}

function CategoryManager({ categories, close }: { categories: Category[]; close: () => void }) {
  const action = useAction()
  const [name, setName] = useState('')
  const [editing, setEditing] = useState('')
  return <Modal title="Goal categories" close={close}><div className="space-y-3">
    <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void action.run(async () => {
      if (editing) await bucket.renameCategory(editing, name); else await bucket.addCategory(name)
      setName(''); setEditing('') }) }}>
      <input className={input} value={name} onChange={event => setName(event.target.value)} list="suggested-goal-categories" aria-label="Category name" required />
      <datalist id="suggested-goal-categories">{suggestedCategories.map(value => <option key={value} value={value} />)}</datalist>
      <button className={button} disabled={action.busy}>{editing ? 'Rename' : 'Add'}</button>
    </form>
    <p className="text-xs text-neutral-600">Categories are created only when you add one.</p>
    <ul className="divide-y divide-neutral-200">{categories.map(row => <li key={row.id} className="flex items-center gap-2 py-2 text-sm"><span className="min-w-0 flex-1">{row.title}</span>
      <button className={button} onClick={() => { setEditing(row.id); setName(row.title) }}>Rename</button>
      <TrashButton className={button} disabled={action.busy} onClick={() => { if (window.confirm(`Move category ${row.title} to Trash? Goals keep their category reference.`)) void action.run(() => library.setTrashed('record', row.id, true)) }} label={`Trash category ${row.title}`} /></li>)}</ul>
    <Feedback error={action.error} />
  </div></Modal>
}

function RelationSelect({ label, name, options, selected }: { label: string; name: string; options: Option[]; selected: string[] }) {
  return <Field label={label}><select className={input} name={name} multiple size={Math.min(5, Math.max(2, options.length))} defaultValue={selected}>
    {options.map(option => <option key={option.id} value={option.id}>{option.title}</option>)}
    {selected.filter(id => !options.some(option => option.id === id)).map(id => <option key={id} value={id}>Unavailable linked record</option>)}
  </select></Field>
}

function GoalEditor({ goal, categories, relations, close }: { goal: Goal; categories: Category[]; relations: Relations; close: () => void }) {
  const action = useAction()
  const [deadline, setDeadline] = useState(goal.data.deadline)
  const [cover, setCover] = useState<File>()
  const [coverId, setCoverId] = useState(goal.data.coverId)
  const [pasted, setPasted] = useState(false)
  const files = useLiveQuery(() => library.listAttachments(goal.id), [goal.id]) ?? []
  const data = goal.data
  function paste(event: ClipboardEvent<HTMLDivElement>) { const image = [...event.clipboardData.files].find(file => file.type.startsWith('image/'))
    if (image) { event.preventDefault(); setCover(image); setPasted(true) } }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget)
    const get = (key: string) => String(form.get(key) ?? '').trim()
    const ids = (key: string) => form.getAll(key).map(String)
    const next: GoalData = { ...data, description: get('description'), categoryId: get('categoryId'), tags: comma(get('tags')),
      status: get('status') as GoalData['status'], priority: get('priority') as GoalData['priority'], deadline,
      targetDate: deadline === 'date' ? get('targetDate') : '', targetYear: deadline === 'year' ? nullable(get('targetYear')) : null,
      targetAge: deadline === 'age' ? nullable(get('targetAge')) : null, progress: nullable(get('progress')),
      estimatedBudget: nullable(get('estimatedBudget')), savedAmount: nullable(get('savedAmount')),
      currency: get('currency').toUpperCase(), coverId, motivation: get('motivation'), notes: get('notes'), reflection: get('reflection'),
      resourceUrls: lines(get('resourceUrls')), roadmapIds: ids('roadmapIds'), projectIds: ids('projectIds'),
      learningIds: ids('learningIds'), skillIds: ids('skillIds'), taskIds: ids('taskIds'), resourceIds: ids('resourceIds'),
      favorite: form.has('favorite'), pinned: form.has('pinned'), archived: form.has('archived') }
    void action.run(async () => { await bucket.save(goal.id, get('title'), next); if (cover) await bucket.cover(goal.id, cover); close() })
  }
  return <Modal title="Edit goal" close={close}><div onPaste={paste} className="max-h-[68dvh] space-y-3 overflow-y-auto pr-1">
    <form className="space-y-3" onSubmit={submit}>
      <Field label="Goal title"><input className={input} name="title" defaultValue={goal.title} required autoFocus /></Field>
      <Field label="Description"><textarea className={input} name="description" defaultValue={data.description} rows={2} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Category"><select className={input} name="categoryId" defaultValue={data.categoryId}><option value="">No category</option>{categories.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}{data.categoryId && !categories.some(row => row.id === data.categoryId) && <option value={data.categoryId}>Unavailable category</option>}</select></Field>
        <Field label="Status"><select className={input} name="status" defaultValue={data.status}>{statuses.map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Priority"><select className={input} name="priority" defaultValue={data.priority}>{priorities.map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Tags, comma separated"><input className={input} name="tags" defaultValue={data.tags.join(', ')} /></Field>
        <Field label="Target"><select className={input} value={deadline} onChange={event => setDeadline(event.target.value as GoalData['deadline'])}><option value="none">No deadline</option><option value="date">Exact date</option><option value="year">Target year</option><option value="age">Target age</option></select></Field>
        {deadline === 'date' && <Field label="Target date"><input className={input} name="targetDate" type="date" defaultValue={data.targetDate} required /></Field>}
        {deadline === 'year' && <Field label="Target year"><input className={input} name="targetYear" type="number" min="1" step="1" defaultValue={data.targetYear ?? ''} required /></Field>}
        {deadline === 'age' && <Field label="Target age"><input className={input} name="targetAge" type="number" min="0" step="1" defaultValue={data.targetAge ?? ''} required /></Field>}
        <Field label="Manual progress (%)"><input className={input} name="progress" type="number" min="0" max="100" step="1" defaultValue={data.progress ?? ''} /></Field>
        <Field label="Estimated budget"><input className={input} name="estimatedBudget" type="number" min="0" step="0.01" defaultValue={data.estimatedBudget ?? ''} /></Field>
        <Field label="Amount saved"><input className={input} name="savedAmount" type="number" min="0" step="0.01" defaultValue={data.savedAmount ?? ''} /></Field>
        <Field label="Currency"><input className={input} name="currency" defaultValue={data.currency} maxLength={10} required /></Field>
      </div>
      <Field label="Personal motivation"><textarea className={input} name="motivation" defaultValue={data.motivation} rows={2} /></Field>
      <Field label="Personal notes"><textarea className={input} name="notes" defaultValue={data.notes} rows={2} /></Field>
      <Field label="Achievement reflection"><textarea className={input} name="reflection" defaultValue={data.reflection} rows={2} /></Field>
      <Field label="Resource links, one URL per line"><textarea className={input} name="resourceUrls" defaultValue={data.resourceUrls.join('\n')} rows={2} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <RelationSelect label="Related roadmaps" name="roadmapIds" options={relations.roadmaps} selected={data.roadmapIds} />
        <RelationSelect label="Related projects" name="projectIds" options={relations.projects} selected={data.projectIds} />
        <RelationSelect label="Related learning items" name="learningIds" options={relations.learning} selected={data.learningIds} />
        <RelationSelect label="Related skills" name="skillIds" options={relations.skills} selected={data.skillIds} />
        <RelationSelect label="Related Checklist tasks" name="taskIds" options={relations.tasks} selected={data.taskIds} />
        <RelationSelect label="Related Resource Vault entries" name="resourceIds" options={relations.resources} selected={data.resourceIds} />
      </div>
      <div className="flex flex-wrap gap-4 text-sm"><label><input type="checkbox" name="favorite" defaultChecked={data.favorite} /> Favorite</label><label><input type="checkbox" name="pinned" defaultChecked={data.pinned} /> Pinned</label><label><input type="checkbox" name="archived" defaultChecked={data.archived} /> Archived</label></div>
      <Field label="Upload or paste cover"><input className={input} type="file" accept="image/*" onChange={event => setCover(event.target.files?.[0])} /></Field>
      {pasted && <p role="status" className="text-xs">Pasted image ready to save.</p>}
      <Field label="Existing cover"><select className={input} value={coverId} onChange={event => setCoverId(event.target.value)}><option value="">No cover</option>{files.filter(file => file.mime.startsWith('image/')).map(file => <option key={file.id} value={file.id}>{file.name}</option>)}</select></Field>
      <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save goal</button>
    </form>
    <RecordFiles id={goal.id} />
  </div></Modal>
}

function Milestones({ goal }: { goal: Goal }) {
  const action = useAction()
  const [editing, setEditing] = useState<Milestone>()
  const [newOpen, setNewOpen] = useState(false)
  const current = goal.data.milestones.filter(item => !item.deletedAt).sort((a, b) => a.order - b.order)
  const deleted = goal.data.milestones.filter(item => item.deletedAt)
  const draft = editing ?? { id: crypto.randomUUID(), title: '', description: '', targetDate: '', completedAt: null, deletedAt: null, order: current.length, taskId: '' }
  return <section className="space-y-2 border-t border-neutral-200 pt-3"><div className="flex items-center justify-between"><h3 className="font-semibold">Milestones</h3><button className={button} onClick={() => { setEditing(undefined); setNewOpen(true) }}>Add milestone</button></div>
    <p className="text-xs text-neutral-600">Milestone progress is separate from manual goal progress.</p>
    <ul className="divide-y divide-neutral-200">{current.map((item, index) => <li key={item.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <input type="checkbox" aria-label={`Complete ${item.title}`} checked={Boolean(item.completedAt)} disabled={action.busy} onChange={() => void action.run(() => bucket.milestoneFlag(goal.id, item.id, 'complete'))} />
      <span className="min-w-0 flex-1 break-words">{item.title}{item.targetDate && ` · ${item.targetDate}`}{item.description && ` · ${item.description}`}</span>
      <button className={button} onClick={() => { setEditing(item); setNewOpen(false) }}>Edit</button>
      <button className={button} disabled={index === 0} onClick={() => void action.run(() => bucket.moveMilestone(goal.id, item.id, index - 1))}>↑</button>
      <button className={button} disabled={index === current.length - 1} onClick={() => void action.run(() => bucket.moveMilestone(goal.id, item.id, index + 1))}>↓</button>
      {item.taskId ? <Link className={button} to={'/checklist?task=' + encodeURIComponent(item.taskId)}>Open task</Link> :
        <button className={button} disabled={action.busy} onClick={() => void action.run(() => bucket.createTask(goal.id, item.title, item.id))}>Create task</button>}
      <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(() => bucket.milestoneFlag(goal.id, item.id, 'trash'))} label={`Trash milestone ${item.title}`} />
    </li>)}</ul>
    {(newOpen || editing) && <form key={draft.id} className="grid gap-2 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget)
      void action.run(async () => { await bucket.milestone(goal.id, { ...draft, title: String(form.get('title') ?? '').trim(), description: String(form.get('description') ?? '').trim(), targetDate: String(form.get('targetDate') ?? '') }); setEditing(undefined); setNewOpen(false) }) }}>
      <Field label="Milestone title"><input className={input} name="title" defaultValue={draft.title} required /></Field>
      <Field label="Target date"><input className={input} name="targetDate" type="date" defaultValue={draft.targetDate} /></Field>
      <Field label="Description"><input className={input} name="description" defaultValue={draft.description} /></Field>
      <div className="flex items-end gap-2"><button className={button} disabled={action.busy}>Save milestone</button><button type="button" className={button} onClick={() => { setEditing(undefined); setNewOpen(false) }}>Cancel</button></div>
    </form>}
    {deleted.length > 0 && <details><summary className="cursor-pointer text-sm">Trashed milestones ({deleted.length})</summary><ul>{deleted.map(item => <li key={item.id} className="flex items-center gap-2 py-1 text-sm"><span className="flex-1">{item.title}</span><button className={button} onClick={() => void action.run(() => bucket.milestoneFlag(goal.id, item.id, 'restore'))}>Restore</button></li>)}</ul></details>}
    <Feedback error={action.error} />
  </section>
}

function GoalDetail({ goal, categories, relations, back }: { goal: Goal; categories: Category[]; relations: Relations; back: () => void }) {
  const action = useAction()
  const [edit, setEdit] = useState(false)
  const [notice, setNotice] = useState('')
  const roadmapInfo = useLiveQuery(async () => Promise.all(goal.data.roadmapIds.map(async id => {
    const graph = await roadmaps.read(id).catch(() => undefined)
    return { id, title: graph?.road.title ?? 'Unavailable roadmap', progress: graph ? roadmapProgress(graph) : null }
  })), [goal.data.roadmapIds.join('|')]) ?? []
  const category = categories.find(item => item.id === goal.data.categoryId)?.title ?? (goal.data.categoryId ? 'Unavailable category' : 'Uncategorized')
  const budgetLeft = remainingBudget(goal)
  const saved = goal.data.savedAmount ?? 0
  function relationRows(label: string, ids: string[], options: Option[], path: string): ReactNode {
    return ids.length ? <div className="text-sm"><h3 className="font-medium">{label}</h3><ul className="list-inside list-disc">{ids.map(id => <li key={id}><Link className="underline" to={path + '?' + new URLSearchParams({ [path === '/checklist' ? 'task' : 'item']: id })}>{options.find(item => item.id === id)?.title ?? 'Unavailable record'}</Link></li>)}</ul></div> : null
  }
  return <section className="space-y-4 border-t border-neutral-200 pt-4"><button className={button} onClick={back}>Back to goals</button>
    <div className="flex flex-wrap gap-4"><div className="w-40"><Cover goal={goal} /></div><div className="min-w-0 flex-1 space-y-1"><h2 className="break-words text-2xl font-semibold">{goal.title}</h2>
      <p className="text-sm">{category} · {goal.data.status}{goal.data.priority !== 'None' && ` · ${goal.data.priority} priority`}{goal.data.archived && ' · Archived'}</p>
      {goal.data.achievedAt && <p className="text-sm">{goal.data.status === 'Achieved' ? 'Achieved' : 'Previously achieved'} {new Date(goal.data.achievedAt).toLocaleDateString()}</p>}
      {targetInfo(goal) && <p className="text-sm">{targetInfo(goal)}</p>}
      {goal.data.progress !== null && <p className="text-sm">Manual progress: {goal.data.progress}%</p>}
      {milestoneProgress(goal) !== null && <p className="text-sm">Milestones: {milestoneProgress(goal)}% completed</p>}
      {goal.data.estimatedBudget !== null && <p className="text-sm">Estimated budget: {goal.data.currency} {goal.data.estimatedBudget.toLocaleString()} · Saved: {goal.data.currency} {saved.toLocaleString()} · Estimated remaining: {goal.data.currency} {budgetLeft?.toLocaleString()}{goal.data.estimatedBudget > 0 && ` · ${Math.round(saved / goal.data.estimatedBudget * 100)}% saved`}</p>}
    </div></div>
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setEdit(true)}>Edit goal</button>
      <button className={button} disabled={action.busy} onClick={() => void action.run(() => bucket.status(goal.id, goal.data.status === 'Achieved' ? 'In Progress' : 'Achieved'))}>{goal.data.status === 'Achieved' ? 'Reopen goal' : 'Mark achieved'}</button>
      <button className={button} disabled={action.busy} onClick={() => void action.run(() => bucket.flag(goal.id, 'favorite'))}>{goal.data.favorite ? 'Unfavorite' : 'Favorite'}</button>
      <button className={button} disabled={action.busy} onClick={() => void action.run(() => bucket.flag(goal.id, 'pinned'))}>{goal.data.pinned ? 'Unpin' : 'Pin'}</button>
      <button className={button} disabled={action.busy} onClick={() => void action.run(() => bucket.flag(goal.id, 'archived'))}>{goal.data.archived ? 'Unarchive' : 'Archive'}</button>
      <button className={button} disabled={action.busy} onClick={() => void action.run(async () => { await bucket.duplicate(goal.id); setNotice('Goal duplicated.') })}>Duplicate</button>
      <button className={button} disabled={action.busy} onClick={() => void action.run(() => bucket.createTask(goal.id, goal.title))}>Create Checklist task</button>
      <TrashButton className={button} disabled={action.busy} onClick={() => { if (window.confirm(`Move ${goal.title} to Trash?`)) void action.run(async () => { await library.setTrashed('record', goal.id, true); back() }) }} label="Trash goal" /></div>
    <Feedback error={action.error} />{notice && <p role="status" className="text-sm">{notice}</p>}
    {goal.data.description && <p className="whitespace-pre-wrap break-words">{goal.data.description}</p>}
    {goal.data.motivation && <p className="whitespace-pre-wrap break-words text-sm"><strong>Motivation:</strong> {goal.data.motivation}</p>}
    {goal.data.notes && <p className="whitespace-pre-wrap break-words text-sm"><strong>Notes:</strong> {goal.data.notes}</p>}
    {goal.data.reflection && <p className="whitespace-pre-wrap break-words text-sm"><strong>Reflection:</strong> {goal.data.reflection}</p>}
    {goal.data.tags.length > 0 && <p className="text-sm">Tags: {goal.data.tags.join(', ')}</p>}
    <Milestones goal={goal} />
    {roadmapInfo.length > 0 && <div className="text-sm"><h3 className="font-medium">Roadmaps</h3><ul className="list-inside list-disc">{roadmapInfo.map(item => <li key={item.id}><Link className="underline" to={'/roadmaps?roadmap=' + encodeURIComponent(item.id)}>{item.title}</Link>{item.progress && ` · ${item.progress.done}/${item.progress.total} required nodes · ${item.progress.percent}%`}</li>)}</ul></div>}
    <div className="grid gap-3 sm:grid-cols-2">{relationRows('Projects', goal.data.projectIds, relations.projects, '/project-and-idea-incubator')}{relationRows('Learning items', goal.data.learningIds, relations.learning, '/learning-tracker')}
      {relationRows('Skills', goal.data.skillIds, relations.skills, '/skill-inventory')}{relationRows('Checklist tasks', goal.data.taskIds, relations.tasks, '/checklist')}
      {relationRows('Resource Vault', goal.data.resourceIds, relations.resources, '/resource-vault')}</div>
    {goal.data.resourceUrls.length > 0 && <div className="text-sm"><h3 className="font-medium">Links</h3><ul>{goal.data.resourceUrls.map(url => <li key={url}><a className="break-all underline" href={url} target="_blank" rel="noopener noreferrer">{url}</a></li>)}</ul></div>}
    {goal.data.sourceInboxId && <Link className="text-sm underline" to={'/inbox?item=' + encodeURIComponent(goal.data.sourceInboxId)}>Open source capture</Link>}
    <RecordFiles id={goal.id} />
    {edit && <GoalEditor goal={goal} categories={categories} relations={relations} close={() => setEdit(false)} />}
  </section>
}

function GoalCard({ goal, category, mode, open, move, first, last }: { goal: Goal; category: string; mode: string; open: () => void; move: (delta: number) => void; first: boolean; last: boolean }) {
  return <article className={(mode === 'cards' ? 'space-y-2' : 'flex items-center gap-3') + ' min-w-0 border border-neutral-200 p-3'}>
    <div className={mode === 'cards' ? 'w-full' : 'w-20'}><Cover goal={goal} small={mode !== 'cards'} /></div>
    <div className="min-w-0 flex-1 space-y-1"><button className="block break-words text-left font-semibold underline" onClick={open}>{goal.title}</button>
      <p className="text-xs text-neutral-600">{category} · {goal.data.status}{goal.data.pinned && ' · Pinned'}{goal.data.favorite && ' · Favorite'}</p>
      {targetInfo(goal) && <p className="text-xs">{targetInfo(goal)}</p>}
      {goal.data.progress !== null && <p className="text-xs">Manual progress: {goal.data.progress}%</p>}
      {milestoneProgress(goal) !== null && <p className="text-xs">Milestones: {milestoneProgress(goal)}%</p>}
      {goal.data.achievedAt && <p className="text-xs">{goal.data.status === 'Achieved' ? 'Achieved' : 'Previously achieved'} {new Date(goal.data.achievedAt).toLocaleDateString()}</p>}
      <div className="flex flex-wrap gap-1"><button className={button} onClick={open}>Details</button>
        <button className={button} disabled={first} onClick={() => move(-1)} aria-label={`Move ${goal.title} up`}>↑</button>
        <button className={button} disabled={last} onClick={() => move(1)} aria-label={`Move ${goal.title} down`}>↓</button></div>
    </div>
  </article>
}

export function BucketList() {
  const goals = useLiveQuery(() => bucket.list())
  const categories = useLiveQuery(() => bucket.categories()) ?? []
  const preference = useLiveQuery(() => db.metadata.get(viewKey))
  const relations = useLiveQuery(async (): Promise<Relations> => {
    const [maps, projectsList, learning, skillList, tasks, resources] = await Promise.all([
      roadmaps.list(), projects.list(), learningItems.list(), skills.list(), checklist.listTasks(), resourceVault.list(),
    ])
    const options = (rows: Option[]) => rows.map(row => ({ id: row.id, title: row.title }))
    return { roadmaps: options(maps), projects: options(projectsList), learning: options(learning), skills: options(skillList),
      tasks: options(tasks), resources: options(resources) }
  }) ?? noRelations
  const [params, setParams] = useSearchParams()
  const [quick, setQuick] = useState('')
  const [view, setView] = useState('list')
  const [section, setSection] = useState('All Goals')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [tag, setTag] = useState('')
  const [year, setYear] = useState('')
  const [favorites, setFavorites] = useState(false)
  const [sort, setSort] = useState('manual')
  const [manager, setManager] = useState(false)
  const [notice, setNotice] = useState('')
  const action = useAction()
  useEffect(() => { if (['list', 'cards', 'grouped'].includes(preference?.value ?? '')) setView(preference!.value) }, [preference?.value])
  const rows = goals ?? []
  const selected = rows.find(row => row.id === params.get('item'))
  const categoryName = (id: string) => categories.find(item => item.id === id)?.title ?? (id ? 'Unavailable category' : 'Uncategorized')
  const tags = [...new Set(rows.flatMap(row => row.data.tags))].sort()
  const years = [...new Set(rows.map(row => row.data.deadline === 'year' ? row.data.targetYear : row.data.deadline === 'date' ? Number(row.data.targetDate.slice(0, 4)) : null).filter((value): value is number => !!value))].sort((a, b) => a - b)
  const filtered = useMemo(() => rows.filter(row => {
    if (section === 'Archived' ? !row.data.archived : row.data.archived) return false
    if (section === 'Favorites' && !row.data.favorite || statuses.includes(section as GoalData['status']) && row.data.status !== section) return false
    const query = search.trim().toLowerCase()
    if (query && ![row.title, row.data.description, row.data.motivation, row.data.notes, ...row.data.tags].some(value => value.toLowerCase().includes(query))) return false
    if (category && row.data.categoryId !== category || status && row.data.status !== status || priority && row.data.priority !== priority ||
      tag && !row.data.tags.includes(tag) || favorites && !row.data.favorite) return false
    if (year && !(row.data.deadline === 'year' && row.data.targetYear === Number(year) || row.data.deadline === 'date' && row.data.targetDate.startsWith(year))) return false
    return true
  }).sort((a, b) => (sort === 'manual' ? 0 : Number(b.data.pinned) - Number(a.data.pinned)) || (sort === 'recent' ? b.createdAt.localeCompare(a.createdAt) :
    sort === 'updated' ? b.data.updatedAt.localeCompare(a.data.updatedAt) : sort === 'target' ? (a.data.targetDate || String(a.data.targetYear ?? '9999')).localeCompare(b.data.targetDate || String(b.data.targetYear ?? '9999')) :
    sort === 'priority' ? priorities.indexOf(b.data.priority) - priorities.indexOf(a.data.priority) : sort === 'alphabetical' ? a.title.localeCompare(b.title) : a.data.order - b.data.order)),
    [rows, section, search, category, status, priority, tag, year, favorites, sort])
  const ordered = [...rows].sort((a, b) => a.data.order - b.data.order)
  const achieved = rows.filter(row => row.data.status === 'Achieved').length
  const inProgress = rows.filter(row => row.data.status === 'In Progress').length
  const upcoming = rows.filter(row => row.data.deadline === 'date' && row.data.targetDate >= new Date().toISOString().slice(0, 10) && row.data.status !== 'Achieved').length
  const grouped = view === 'grouped' ? [...new Set(filtered.map(row => row.data.categoryId))].sort((a, b) => categoryName(a).localeCompare(categoryName(b))) : ['']
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => document.getElementById('bucket-quick')?.focus()}>Add Goal</button><button className={button} onClick={() => setManager(true)}>Manage categories</button><OpenTrashButton /></div>
    <form className="flex gap-2" onSubmit={event => { event.preventDefault(); if (!quick.trim()) return
      void action.run(async () => { const id = await bucket.create(quick); setQuick(''); setParams({ item: id }); setNotice('Goal saved. Add details whenever you want.') }) }}>
      <input id="bucket-quick" className={input} value={quick} onChange={event => setQuick(event.target.value)} placeholder="A life goal or experience…" aria-label="Quick goal title" required />
      <button className={button} disabled={action.busy}>Save goal</button>
    </form>
    <Feedback error={action.error} />{notice && <p role="status" className="text-sm">{notice}</p>}
    {!goals ? <p role="status">Loading goals…</p> : <>
      <p className="text-sm">{rows.length} life goals · {inProgress} in progress · {achieved} achieved · {rows.length - achieved} remaining · {upcoming} upcoming exact target dates · {rows.filter(row => row.data.archived).length} archived</p>
      <details className="text-sm"><summary className="cursor-pointer">Goals by category</summary><ul className="list-inside list-disc">{[...new Set(rows.map(row => row.data.categoryId))].map(id => <li key={id}>{categoryName(id)}: {rows.filter(row => row.data.categoryId === id).length}</li>)}</ul></details>
      <div className="flex flex-wrap gap-2 border-b border-neutral-200 pb-3">{['All Goals', ...statuses, 'Favorites', 'Archived'].map(value => <button key={value} className={button + (section === value ? ' bg-neutral-200' : '')} onClick={() => { setSection(value); setParams({}) }}>{value}</button>)}</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Search goals"><input className={input} type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="Category"><select className={input} value={category} onChange={event => setCategory(event.target.value)}><option value="">All categories</option>{categories.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></Field>
        <Field label="Status"><select className={input} value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{statuses.map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Priority"><select className={input} value={priority} onChange={event => setPriority(event.target.value)}><option value="">All priorities</option>{priorities.map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Tag"><select className={input} value={tag} onChange={event => setTag(event.target.value)}><option value="">All tags</option>{tags.map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Target year"><select className={input} value={year} onChange={event => setYear(event.target.value)}><option value="">Any year</option>{years.map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Sort"><select className={input} value={sort} onChange={event => setSort(event.target.value)}><option value="manual">Manual order</option><option value="recent">Recently added</option><option value="updated">Recently updated</option><option value="target">Target date</option><option value="priority">Priority</option><option value="alphabetical">Alphabetical</option></select></Field>
        <Field label="View"><select className={input} value={view} onChange={event => { setView(event.target.value); void db.metadata.put({ key: viewKey, value: event.target.value }).catch(error => setNotice(errorMessage(error))) }}><option value="list">Compact list</option><option value="cards">Visual cards</option><option value="grouped">Grouped by category</option></select></Field>
      </div>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={favorites} onChange={event => setFavorites(event.target.checked)} />Favorites only</label>
      {selected ? <GoalDetail key={selected.id} goal={selected} categories={categories} relations={relations} back={() => setParams({})} /> : <>
        <p className="text-sm text-neutral-600">Showing {filtered.length} goals</p>
        {!filtered.length && <p className="text-sm">No goals match this view.</p>}
        {grouped.map(group => <section key={group} className="space-y-2">{view === 'grouped' && <h2 className="font-semibold">{categoryName(group)}</h2>}
          <div className={view === 'cards' ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2'}>{filtered.filter(row => view !== 'grouped' || row.data.categoryId === group).map((row, index, peers) => <GoalCard key={row.id} goal={row} category={categoryName(row.data.categoryId)} mode={view} open={() => setParams({ item: row.id })}
            first={index === 0} last={index === peers.length - 1} move={delta => { const neighbor = peers[index + delta]; if (!neighbor) return
              void bucket.move(row.id, ordered.findIndex(item => item.id === neighbor.id)).catch(error => setNotice(errorMessage(error))) }} />)}</div>
        </section>)}
      </>}
    </>}
    {manager && <CategoryManager categories={categories} close={() => setManager(false)} />}
  </div>
}
