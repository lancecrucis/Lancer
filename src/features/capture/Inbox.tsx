import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useSearchParams } from 'react-router'
import { pathFor } from '../../app/registry'
import { button, input, TrashButton } from '../../app/ui'
import { library } from '../../data/library'
import { Feedback, Field, useAction } from '../checklist/controls'
import { DestinationLink, RecordFiles, TaskConversion } from './Shared'
import { captures, captureTypes, parseTags, type CaptureItem } from './service'
import { projects } from '../projects/service'
import { resourceVault } from '../resource-vault/service'
import { bucket } from '../bucket-list/service'

export function Inbox() {
  const items = useLiveQuery(() => captures.listInbox())
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState('Unprocessed')
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [category, setCategory] = useState('')
  const [tag, setTag] = useState('')
  if (!items) return <p role="status">Loading Inbox…</p>
  const selected = items.find(item => item.id === params.get('item'))
  const query = search.trim().toLowerCase()
  const categories = [...new Set(items.map(item => item.data.category).filter(Boolean))].sort()
  const tags = [...new Set(items.flatMap(item => item.data.tags))].sort()
  const list = items.filter(({ data }) => {
    const inView = view === 'Archived' ? data.archived : !data.archived && Boolean(data.processedAt) === (view === 'Processed')
    return inView && (!type || type === data.type) && (!category || data.category === category) &&
      (!tag || data.tags.includes(tag)) && (data.content.toLowerCase().includes(query) || data.original.toLowerCase().includes(query))
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">
      <Link className={button} to={pathFor('quick-capture')}>Quick Capture</Link>
      <Link className={button} to={pathFor('trash')} aria-label="Open Trash" title="Open Trash"><Trash2 size={16} aria-hidden="true" /></Link>
    </div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Inbox views">
      {['Unprocessed', 'Processed', 'Archived'].map(option => <button key={option} className={button + ' aria-pressed:bg-neutral-200'}
        aria-pressed={view === option} onClick={() => setView(option)}>{option}</button>)}
    </div>
    <Field label="Search Inbox"><input type="search" className={input} value={search} onChange={event => setSearch(event.target.value)} /></Field>
    <div className="grid gap-2 sm:grid-cols-3">
      <Field label="Filter capture type"><select className={input} value={type} onChange={event => setType(event.target.value)}>
        <option value="">All types</option>{captureTypes.map(value => <option key={value}>{value}</option>)}
      </select></Field>
      <Field label="Filter category"><select className={input} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">All categories</option>{categories.map(value => <option key={value}>{value}</option>)}
      </select></Field>
      <Field label="Filter tag"><select className={input} value={tag} onChange={event => setTag(event.target.value)}>
        <option value="">All tags</option>{tags.map(value => <option key={value}>{value}</option>)}
      </select></Field>
    </div>
    <ul className="divide-y divide-neutral-200 border-y border-neutral-200" aria-label="Inbox items">
      {list.map(item => <li key={item.id}>
        <Link to={'?item=' + encodeURIComponent(item.id)} replace
          aria-current={item.id === selected?.id} className="block break-words px-2 py-2 hover:bg-neutral-100 aria-current:bg-neutral-200">
          <span className="block font-medium">{item.title}</span>
          <span className="text-xs text-neutral-700">
            {[item.data.type, new Date(item.createdAt).toLocaleString(), item.data.category].filter(Boolean).join(' · ')}
          </span>
        </Link>
      </li>)}
    </ul>
    {list.length === 0 && <p className="text-sm">No matching Inbox items.</p>}
    {selected ? <ItemEditor key={selected.id} item={selected} onTrash={() => setParams({}, { replace: true })} /> :
      params.has('item') && <p>This capture is unavailable. It may be in Trash.</p>}
  </div>
}

function ItemEditor({ item, onTrash }: { item: CaptureItem; onTrash: () => void }) {
  const { id, data } = item
  const [editing, setEditing] = useState(false)
  const [convert, setConvert] = useState(false)
  const action = useAction()
  return <section className="space-y-3 border-t border-neutral-300 pt-4" aria-label="Selected Inbox item">
    <h2 className="break-words text-lg font-semibold">{item.title}</h2>
    <p className="text-sm text-neutral-700">
      {data.type} · Captured {new Date(item.createdAt).toLocaleString()} · {data.archived ? 'Archived' : data.processedAt ? 'Processed' : 'Unprocessed'}
    </p>
    {editing ? <form className="space-y-2" onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      void action.run(async () => {
        await captures.editItem(id, {
          content: String(fields.get('content')),
          category: String(fields.get('category')).trim(),
          tags: parseTags(String(fields.get('tags'))),
        })
        setEditing(false)
      })
    }}>
      <Field label="Item content"><textarea className={input} name="content" rows={4} defaultValue={data.content} required /></Field>
      <Field label="Item category"><input className={input} name="category" defaultValue={data.category} /></Field>
      <Field label="Item tags (comma separated)"><input className={input} name="tags" defaultValue={data.tags.join(', ')} /></Field>
      <div className="flex gap-2">
        <button className={button} disabled={action.busy}>Save item</button>
        <button type="button" className={button} disabled={action.busy} onClick={() => setEditing(false)}>Cancel edit</button>
      </div>
    </form> : <>
      <p className="whitespace-pre-wrap break-words">{data.content}</p>
      {(data.category || data.tags.length > 0) && <p className="text-sm text-neutral-700">{[data.category, ...data.tags].filter(Boolean).join(' · ')}</p>}
      {data.original !== data.content && <details>
        <summary className="cursor-pointer text-sm">Original capture</summary>
        <p className="whitespace-pre-wrap break-words text-sm">{data.original}</p>
      </details>}
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={action.busy} onClick={() => setEditing(true)}>Edit item</button>
        <button className={button} disabled={action.busy} onClick={() => void action.run(() => captures.archiveItem(id, !data.archived))}>
          {data.archived ? 'Unarchive item' : 'Archive item'}
        </button>
        <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(async () => {
          await library.setTrashed('record', id, true)
          onTrash()
        })} label="Trash item" />
      </div>
      {data.destination ? <DestinationLink target={data.destination} /> : <div className="flex flex-wrap gap-2">
        <button className={button} disabled={action.busy} onClick={() => void action.run(() => captures.itemToNote(id))}>Convert to note</button>
        <button className={button} disabled={action.busy} onClick={() => setConvert(true)}>Convert to task</button>
        {data.type === 'Idea' && <button className={button} disabled={action.busy} onClick={() => void action.run(() => projects.convertInbox(id))}>Convert to project</button>}
        <button className={button} disabled={action.busy} onClick={() => void action.run(() => bucket.convertInbox(id))}>Convert to Bucket List goal</button>
        {data.type === 'Link' && <button className={button} disabled={action.busy} onClick={() => void action.run(() => resourceVault.convertInbox(id))}>Save to Resource Vault</button>}
      </div>}
    </>}
    <Feedback error={action.error} />
    <RecordFiles id={id} />
    {convert && <TaskConversion title={item.title} content={data.content}
      close={() => setConvert(false)} convert={(title, fields) => captures.toTask('inbox', id, title, fields)} />}
  </section>
}

