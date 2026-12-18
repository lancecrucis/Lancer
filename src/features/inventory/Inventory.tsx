import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { db } from '../../data/db'
import { library } from '../../data/library'
import { RecordFiles } from '../capture/Shared'
import { Feedback, Field, useAction } from '../checklist/controls'
import { OpenTrashButton } from '../Trash'
import { commonValues, EditorForm, ResourceLinks, TextDetails } from '../knowledge/Library'
import { itemPath, learningItems, resourceUrls } from '../knowledge/model'
import { roadmaps } from '../roadmaps/service'
import { hobbies, hobbyStatuses, levels, skills, type Hobby, type Skill } from './model'

function Cover({ id }: { id: string }) {
  const file = useLiveQuery(() => id ? db.attachments.get(id) : undefined, [id])
  const [url, setUrl] = useState('')
  useEffect(() => {
    setUrl('')
    if (!file || file.deletedAt || !file.mime.startsWith('image/')) return
    const value = URL.createObjectURL(file.blob)
    setUrl(value)
    return () => URL.revokeObjectURL(value)
  }, [file])
  return url ? <img src={url} alt="Hobby cover" className="max-h-64 max-w-full object-contain" /> : null
}

function InventoryEditor({ type, item, learningId, close, saved }: {
  type: 'skill' | 'hobby'; item?: Skill | Hobby; learningId?: string; close: () => void; saved: (id: string) => void
}) {
  const skill = type === 'skill' ? item as Skill | undefined : undefined
  const hobby = type === 'hobby' ? item as Hobby | undefined : undefined
  const learning = useLiveQuery(() => learningId ? learningItems.read(learningId).then(item => item ?? null) : null, [learningId])
  const learningOptions = useLiveQuery(() => learningItems.list())
  const roads = useLiveQuery(() => roadmaps.list())
  const existingSkills = useLiveQuery(() => skills.list())
  const categories = useLiveQuery(() => (type === 'skill' ? skills : hobbies).categories(), [type])
  const [name, setName] = useState(item?.title ?? '')
  const [coverId, setCoverId] = useState(hobby?.data.coverId ?? '')
  const [skillIds, setSkillIds] = useState(hobby?.data.skillIds ?? [])
  const [warning, setWarning] = useState('')
  const source = skill?.data.learningId ?? learningId ?? ''
  useEffect(() => {
    if (learning && !item) setName(current => current || learning.title)
  }, [learning, item])
  const duplicate = type === 'skill' && existingSkills?.find(entry => entry.id !== skill?.id &&
    (entry.title.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase() || (source && entry.data.learningId === source)))
  if (learningId && learning === undefined) return <p role="status">Loading learning item…</p>
  return <EditorForm title={item ? 'Edit ' + type : 'Add ' + type} close={close} save={async value => {
    const fields = { ...commonValues(value), notes: value('notes'), resources: resourceUrls(value('resources')) }
    if (type === 'skill') {
      const proficiency = value('proficiency')
      const roadmapId = value('roadmap')
      const learningIdValue = value('learning')
      if (duplicate && warning !== duplicate.id) { setWarning(duplicate.id); return }
      const id = await skills.save(name, { ...fields, proficiency, acquired: value('acquired'), roadmapId,
        learningId: learningIdValue }, skill?.id)
      saved(id)
    } else {
      const id = await hobbies.save(name, { ...fields, status: value('status'), skillIds, coverId }, hobby?.id)
      saved(id)
    }
  }}>
    <Field label={type === 'skill' ? 'Skill name' : 'Hobby name'}><input className={input} autoFocus required
      value={name} onChange={event => { setName(event.target.value); setWarning('') }} /></Field>
    {learning && !item && <p className="text-sm">From completed learning item: {learning.title}</p>}
    <Field label="Description"><textarea name="description" rows={2} className={input}
      defaultValue={item?.data.description ?? learning?.data.description ?? ''} /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Category"><input name="category" className={input} list="inventory-categories" defaultValue={item?.data.category ?? learning?.data.category ?? ''} /></Field>
      <Field label="Tags"><input name="tags" className={input} defaultValue={item?.data.tags.join(', ') ?? learning?.data.tags.join(', ') ?? ''} /></Field>
    </div>
    <datalist id="inventory-categories">{categories?.map(category => <option key={category.id} value={category.title} />)}</datalist>
    {type === 'skill' ? <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Proficiency"><select name="proficiency" className={input} defaultValue={skill?.data.proficiency ?? 'Unrated'}>
        {levels.map(level => <option key={level}>{level}</option>)}</select></Field>
      <Field label="Acquired date"><input name="acquired" type="date" className={input} defaultValue={skill?.data.acquired} /></Field>
      <Field label="Related learning item"><select name="learning" className={input} defaultValue={source}>
        <option value="">None</option>{learningOptions?.filter(entry => !entry.deletedAt).map(entry =>
          <option key={entry.id} value={entry.id}>{entry.title}</option>)}
        {source && !learningOptions?.some(entry => entry.id === source) && <option value={source}>Unavailable learning item</option>}
      </select></Field>
      <Field label="Related roadmap"><select name="roadmap" className={input} defaultValue={skill?.data.roadmapId ?? learning?.data.roadmapId ?? ''}>
        <option value="">None</option>{roads?.map(road => <option key={road.id} value={road.id}>{road.title}</option>)}
        {skill?.data.roadmapId && !roads?.some(road => road.id === skill.data.roadmapId) && <option value={skill.data.roadmapId}>Unavailable roadmap</option>}
      </select></Field>
    </div> : <>
      <Field label="Participation status"><select name="status" className={input} defaultValue={hobby?.data.status ?? ''}>
        {hobbyStatuses.map(status => <option key={status} value={status}>{status || 'None'}</option>)}</select></Field>
      <Field label="Related skills"><select className={input} multiple size={Math.min(5, Math.max(2, existingSkills?.length ?? 2))}
        value={skillIds} onChange={event => setSkillIds([...event.currentTarget.selectedOptions].map(option => option.value))}>
        {existingSkills?.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select></Field>
      {hobby && <Field label="Cover image"><select className={input} value={coverId} onChange={event => setCoverId(event.target.value)}>
        <option value="">None</option><CoverOptions id={hobby.id} /></select></Field>}
      {hobby && <p className="text-xs text-neutral-600">Upload an image in Attachments, then edit this hobby to select its cover.</p>}
    </>}
    <Field label="Personal notes"><textarea name="notes" className={input} rows={3} defaultValue={item?.data.notes} /></Field>
    <Field label="Resource links"><textarea name="resources" className={input} rows={2} placeholder="One URL per line" defaultValue={item?.data.resources.join('\n')} /></Field>
    {duplicate && <p role="status" className="text-sm">Possible duplicate skill: {duplicate.title}. {warning === duplicate.id ? 'Save again to create it.' : 'Review before saving.'}</p>}
  </EditorForm>
}

function CoverOptions({ id }: { id: string }) {
  const files = useLiveQuery(() => db.attachments.where('recordId').equals(id).toArray(), [id])
  return files?.filter(file => !file.deletedAt && file.mime.startsWith('image/')).map(file =>
    <option key={file.id} value={file.id}>{file.name}</option>)
}

export function Inventory({ type }: { type: 'skill' | 'hobby' }) {
  const store = type === 'skill' ? skills : hobbies
  const [params, setParams] = useSearchParams()
  const id = params.get('item')
  const learningId = params.get('learning') ?? undefined
  const [editing, setEditing] = useState(false)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [secondary, setSecondary] = useState('')
  const [favorites, setFavorites] = useState(false)
  const [view, setView] = useState<'List' | 'Grid'>('List')
  const [group, setGroup] = useState('None')
  const [sort, setSort] = useState('Manual order')
  const [newCategory, setNewCategory] = useState('')
  const [renaming, setRenaming] = useState<{ id: string; title: string }>()
  const [confirmTrash, setConfirmTrash] = useState(false)
  const action = useAction()
  const entries = useLiveQuery(async (): Promise<(Skill | Hobby)[]> => type === 'skill' ? skills.list() : hobbies.list(), [type])
  const categories = useLiveQuery(() => store.categories(), [type])
  const item = entries?.find(entry => entry.id === id)
  const skillEntries = useLiveQuery(() => type === 'hobby' ? skills.list() : Promise.resolve([]), [type])
  const roads = useLiveQuery(() => type === 'skill' ? roadmaps.list() : Promise.resolve([]), [type])
  const learning = useLiveQuery(() => type === 'skill' && item && 'learningId' in item.data && item.data.learningId
    ? learningItems.read(String(item.data.learningId)) : undefined, [item?.id])
  const query = search.trim().toLocaleLowerCase()
  const rows = (entries ?? []).filter(entry => (!favorites || entry.data.favorite) &&
    (!category || entry.data.category === category) &&
    (!secondary || (type === 'skill' ? (entry as Skill).data.proficiency === secondary : (entry as Hobby).data.status === secondary)) &&
    [entry.title, entry.data.description, entry.data.category, ...entry.data.tags, entry.data.notes]
      .join(' ').toLocaleLowerCase().includes(query))
  rows.sort((a, b) => sort === 'Name' ? a.title.localeCompare(b.title) :
    sort === 'Recently added' ? b.createdAt.localeCompare(a.createdAt) :
    sort === 'Recently updated' ? b.data.updatedAt.localeCompare(a.data.updatedAt) :
    sort === 'Proficiency' ? levels.indexOf((b as Skill).data.proficiency as typeof levels[number]) - levels.indexOf((a as Skill).data.proficiency as typeof levels[number]) :
    (a.data.order ?? 0) - (b.data.order ?? 0) || a.createdAt.localeCompare(b.createdAt))
  const groups = group === 'None' ? [['', rows] as const] : [...new Set(rows.map(entry => group === 'Category' ? entry.data.category || 'Uncategorized' : (entry as Skill).data.proficiency || 'Unrated'))]
    .sort().map(label => [label, rows.filter(entry => (group === 'Category' ? entry.data.category || 'Uncategorized' : (entry as Skill).data.proficiency || 'Unrated') === label)] as const)
  return <div className="space-y-4">
    {id ? <>
      <button className={button} onClick={() => setParams({})}>Back to inventory</button>
      {entries && !item && <p role="status">Item unavailable. Check Trash for deleted items.</p>}
      {item && <article className="space-y-4 border-t border-neutral-200 pt-4">
        <h2 className="break-words text-2xl font-semibold">{item.title}</h2>
        <p className="text-sm text-neutral-600">{[item.data.category, ...(item.data.tags ?? [])].filter(Boolean).join(' · ')}</p>
        <div className="flex flex-wrap gap-2">
          <button className={button} onClick={() => setEditing(true)}>Edit</button>
          <button className={button} onClick={() => void action.run(() => store.favorite(item.id))}>{item.data.favorite ? 'Unfavorite' : 'Favorite'}</button>
          <TrashButton className={button} onClick={() => setConfirmTrash(true)} label="Move to Trash" />
        </div>
        {type === 'skill' ? <>
          <p className="text-sm">Proficiency: {(item as Skill).data.proficiency || 'Unrated'}</p>
          {(item as Skill).data.acquired && <p className="text-sm">Acquired: {(item as Skill).data.acquired}</p>}
          {learning && <Link className="text-sm underline" to={itemPath('learning-tracker', learning.id)}>Open learning item: {learning.title}</Link>}
          {roads?.find(road => road.id === (item as Skill).data.roadmapId) && <Link className="block text-sm underline" to={'/roadmaps?roadmap=' + (item as Skill).data.roadmapId}>Open roadmap: {roads.find(road => road.id === (item as Skill).data.roadmapId)?.title}</Link>}
        </> : <>
          {(item as Hobby).data.status && <p className="text-sm">Status: {(item as Hobby).data.status}</p>}
          <Cover id={(item as Hobby).data.coverId} />
          {(item as Hobby).data.skillIds?.map(skillId => <p key={skillId} className="text-sm">
            {skillEntries?.find(skill => skill.id === skillId) ? <Link className="underline" to={itemPath('skill-inventory', skillId)}>{skillEntries.find(skill => skill.id === skillId)?.title}</Link> : 'Linked skill unavailable'}
          </p>)}
        </>}
        <TextDetails label="Description" value={item.data.description} />
        <TextDetails label="Personal notes" value={item.data.notes} />
        <ResourceLinks links={item.data.resources ?? []} />
        <RecordFiles id={item.id} />
        {confirmTrash && <Modal title="Move to Trash?" close={() => setConfirmTrash(false)}>
          <p className="mb-3">Restore this item from Trash later.</p><Feedback error={action.error} />
          <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(async () => {
            await library.setTrashed('record', item.id, true); setConfirmTrash(false); setParams({})
          })} label="Move to Trash" />
        </Modal>}
      </article>}
    </> : <>
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={() => setEditing(true)}>Add {type === 'skill' ? 'Skill' : 'Hobby'}</button>
        <button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>Favorites</button>
        <OpenTrashButton />
      </div>
      {type === 'skill' && entries && <p className="text-sm">{entries.length} skills · {categories?.length ?? 0} categories · {levels.map(level => level + ' ' + entries.filter(entry => (entry as Skill).data.proficiency === level).length).join(' · ')}</p>}
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Search"><input type="search" className={input} value={search} onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="Category filter"><select className={input} value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>{categories?.map(entry => <option key={entry.id}>{entry.title}</option>)}</select></Field>
        <Field label={type === 'skill' ? 'Proficiency filter' : 'Status filter'}><select className={input} value={secondary} onChange={event => setSecondary(event.target.value)}>
          <option value="">All</option>{(type === 'skill' ? levels : hobbyStatuses.slice(1)).map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Sort"><select className={input} value={sort} onChange={event => setSort(event.target.value)}>
          {['Manual order', 'Name', ...(type === 'skill' ? ['Proficiency'] : []), 'Recently added', 'Recently updated'].map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Group"><select className={input} value={group} onChange={event => setGroup(event.target.value)}>
          {['None', 'Category', ...(type === 'skill' ? ['Proficiency'] : [])].map(value => <option key={value}>{value}</option>)}</select></Field>
        {type === 'skill' && <Field label="View"><select className={input} value={view} onChange={event => setView(event.target.value as 'List' | 'Grid')}><option>List</option><option>Grid</option></select></Field>}
      </div>
      <details className="border-t border-neutral-200 pt-2"><summary className="cursor-pointer text-sm">Manage categories</summary>
        <div className="mt-2 flex flex-wrap gap-2"><input aria-label="New category" className={input + ' max-w-xs'} value={newCategory} onChange={event => setNewCategory(event.target.value)} />
          <button className={button} disabled={action.busy} onClick={() => void action.run(async () => { await store.addCategory(newCategory); setNewCategory('') })}>Add category</button></div>
        {categories?.map(entry => <div key={entry.id} className="mt-2 flex flex-wrap gap-2">
          <span className="min-w-28 text-sm">{entry.title}</span>
          <button className={button} onClick={() => setRenaming({ id: entry.id, title: entry.title })}>Rename</button>
          <button className={button} onClick={() => void action.run(() => store.removeCategory(entry.id))}>Remove</button>
        </div>)}
      </details>
      {entries && !rows.length && <p className="text-sm">No matching {type === 'skill' ? 'skills' : 'hobbies'}.</p>}
      {groups.map(([label, groupRows]) => <section key={label} className="space-y-2">
        {label && <h2 className="border-b border-neutral-200 pb-1 font-semibold">{label}</h2>}
        <ul className={view === 'Grid' && type === 'skill' ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3' : 'divide-y divide-neutral-200'}>
          {groupRows.map(entry => <li key={entry.id} className="min-w-0 space-y-1 py-3">
            <Link className="break-words font-semibold underline" to={itemPath(store.module, entry.id)}>{entry.title}</Link>
            {type === 'hobby' && <Cover id={(entry as Hobby).data.coverId} />}
            <p className="text-sm text-neutral-600">{[entry.data.category, type === 'skill' ? (entry as Skill).data.proficiency : (entry as Hobby).data.status].filter(Boolean).join(' · ')}</p>
            <div className="flex gap-1"><button className={button} aria-label={'Move ' + entry.title + ' up'} disabled={action.busy || (entries?.filter(row => !row.deletedAt).length ?? 0) < 2}
              onClick={() => void action.run(() => store.move(entry.id, Math.max(0, [...entries!].sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0)).findIndex(row => row.id === entry.id) - 1)))}>↑</button>
              <button className={button} aria-label={'Move ' + entry.title + ' down'} disabled={action.busy || (entries?.filter(row => !row.deletedAt).length ?? 0) < 2}
                onClick={() => void action.run(() => store.move(entry.id, Math.min(entries!.length - 1, [...entries!].sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0)).findIndex(row => row.id === entry.id) + 1)))}>↓</button></div>
          </li>)}
        </ul>
      </section>)}
    </>}
    <Feedback error={action.error} />
    {(editing || (learningId && !id)) && <InventoryEditor key={id ?? learningId ?? type} type={type} item={item} learningId={learningId} close={() => { setEditing(false); if (learningId) setParams({}) }}
      saved={savedId => { setEditing(false); setParams({ item: savedId }) }} />}
    {renaming && <Modal title="Rename category" close={() => setRenaming(undefined)}><form onSubmit={event => { event.preventDefault(); void action.run(async () => { await store.renameCategory(renaming.id, renaming.title); setRenaming(undefined) }) }}>
      <Field label="Category name"><input className={input} value={renaming.title} onChange={event => setRenaming({ ...renaming, title: event.target.value })} /></Field>
      <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save category</button>
    </form></Modal>}
  </div>
}
