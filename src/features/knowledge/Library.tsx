import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { library } from '../../data/library'
import { parseTags } from '../capture/service'
import { RecordFiles } from '../capture/Shared'
import { Feedback, Field, useAction } from '../checklist/controls'
import { OpenTrashButton } from '../Trash'
import { itemPath, webUrl, type KnowledgeRecord, type KnowledgeStore } from './model'

type Common = { description: string; category: string; tags: string[] }
export type Values = (name: string) => string
export type EditorProps<T extends Common> = {
  record?: KnowledgeRecord<T>; close: () => void; save: (title: string, fields: T) => Promise<void>
}

export function EditorForm({ title, close, save, children }: {
  title: string; close: () => void; save: (value: Values) => Promise<void>; children: ReactNode
}) {
  const action = useAction()
  return <Modal title={title} close={() => { if (!action.busy) close() }}>
    <form onSubmit={event => {
      event.preventDefault()
      if (action.busy) return
      const data = new FormData(event.currentTarget)
      void action.run(() => save(name => String(data.get(name) ?? '')))
    }}>
      <fieldset className="min-w-0 space-y-3" disabled={action.busy}>
        {children}
        <Feedback error={action.error} />
        <button className={button}>Save</button>
      </fieldset>
    </form>
  </Modal>
}

export function CommonFields({ data }: { data?: Common }) {
  return <>
    <Field label="Description"><textarea name="description" className={input} defaultValue={data?.description} rows={2} /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Category"><input name="category" className={input} defaultValue={data?.category} /></Field>
      <Field label="Tags"><input name="tags" className={input} defaultValue={data?.tags.join(', ')} placeholder="Separate with commas" /></Field>
    </div>
  </>
}

export function commonValues(value: Values): Common {
  return { description: value('description').trim(), category: value('category').trim(), tags: parseTags(value('tags')) }
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const action = useAction()
  return <div className="inline-flex flex-wrap items-center gap-2">
    <button type="button" className={button} disabled={action.busy} onClick={() => void action.run(async () => {
      setCopied(false)
      if (!navigator.clipboard) throw new Error('Clipboard access is unavailable in this browser context.')
      await navigator.clipboard.writeText(value)
      setCopied(true)
    })}>{label}</button>
    {copied && <span role="status" className="text-xs text-neutral-600">Copied.</span>}
    <Feedback error={action.error} />
  </div>
}

export function TextDetails({ label, value }: { label: string; value: string }) {
  return value ? <section className="space-y-1">
    <h3 className="text-sm font-semibold">{label}</h3>
    <p className="whitespace-pre-wrap break-words text-sm">{value}</p>
  </section> : null
}

export function ResourceLinks({ links, title = 'Resources' }: { links: string[]; title?: string }) {
  return links.length > 0 && <section className="space-y-1 text-sm">
    <h3 className="font-semibold">{title}</h3>
    <ul className="space-y-1">{links.map(link => {
      const url = webUrl(link)
      return <li className="break-all" key={link}>{url ?
        <a href={url} target="_blank" rel="noreferrer" className="underline">{link}</a> : link}</li>
    })}</ul>
  </section>
}

type Filter<T> = { label: string; key: string; read: (data: T) => string; options?: readonly string[] }
function searchText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(searchText).join(' ')
  if (value && typeof value === 'object') {
    return Object.entries(value).filter(([key]) => !['id', 'kind', 'roadmapId', 'updatedAt'].includes(key)).map(([, field]) => searchText(field)).join(' ')
  }
  return ''
}

export function KnowledgeLibrary<T extends Common>({
  store, addLabel, Editor, Summary, Detail, Stats, filters = [], canArchive = false, canPin = false,
}: {
  store: KnowledgeStore<T>; addLabel: string
  Editor: (props: EditorProps<T>) => ReactNode
  Summary: (props: { record: KnowledgeRecord<T> }) => ReactNode
  Detail: (props: { record: KnowledgeRecord<T> }) => ReactNode
  Stats?: (props: { records: KnowledgeRecord<T>[] }) => ReactNode
  filters?: Filter<T>[]; canArchive?: boolean; canPin?: boolean
}) {
  const [params, setParams] = useSearchParams()
  const id = params.get('item')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [favorites, setFavorites] = useState(false)
  const [archived, setArchived] = useState(false)
  const [edit, setEdit] = useState<'new' | 'edit'>()
  const [confirmTrash, setConfirmTrash] = useState(false)
  const action = useAction()
  const records = useLiveQuery(() => store.list(), [store])
  const record = records?.find(entry => entry.id === id)
  const browse = () => setParams({})
  const open = (item: string) => setParams({ item })
  const list = records?.filter(entry => entry.data.archived === archived) ?? []
  const allFilters = [...filters, { label: 'Category', key: 'category', read: (data: T) => data.category }]
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const visible = list.filter(({ title, data }) => {
    if (favorites && !data.favorite) return false
    if (!allFilters.every(({ key, read }) => !selected[key] || read(data) === selected[key])) return false
    if (!terms.length) return true
    const text = (title + ' ' + searchText(data)).toLowerCase()
    return terms.every(term => text.includes(term))
  }).sort((a, b) => Number(b.data.pinned) - Number(a.data.pinned) ||
    b.data.updatedAt.localeCompare(a.data.updatedAt) || a.title.localeCompare(b.title))

  return <div className="space-y-4">
    {id ? <>
      <button className={button} onClick={browse}>Back to library</button>
      {records && !record && <p role="status">This record is unavailable. Check Trash for deleted records.</p>}
      {record && <article className="min-w-0 space-y-4 border-t border-neutral-200 pt-4">
        <div className="space-y-1">
          <h2 className="break-words text-2xl font-semibold">{record.title}</h2>
          <Metadata record={record} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={action.busy} onClick={() => setEdit('edit')}>Edit</button>
          <button className={button} disabled={action.busy} onClick={() => void action.run(async () => {
            const copy = await store.duplicate(record.id)
            setArchived(false)
            open(copy)
          })}>Duplicate</button>
          <button className={button} aria-pressed={record.data.favorite} disabled={action.busy}
            onClick={() => void action.run(() => store.toggle(record.id, 'favorite'))}>{record.data.favorite ? 'Unfavorite' : 'Favorite'}</button>
          {canPin && <button className={button} aria-pressed={record.data.pinned} disabled={action.busy}
            onClick={() => void action.run(() => store.toggle(record.id, 'pinned'))}>{record.data.pinned ? 'Unpin' : 'Pin'}</button>}
          {canArchive && <button className={button} disabled={action.busy} onClick={() => void action.run(async () => {
            await store.toggle(record.id, 'archived')
            setArchived(!record.data.archived)
            browse()
          })}>{record.data.archived ? 'Unarchive' : 'Archive'}</button>}
          <TrashButton className={button} disabled={action.busy} onClick={() => setConfirmTrash(true)} label="Move to Trash" />
        </div>
        <Detail key={record.id} record={record} />
        <RecordFiles id={record.id} />
        {confirmTrash && <Modal title="Move to Trash?" close={() => { if (!action.busy) setConfirmTrash(false) }}>
          <p className="mb-3 break-words">You can restore {record.title} and its attachments from Trash.</p>
          <Feedback error={action.error} />
          <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(async () => {
            await library.setTrashed('record', record.id, true)
            setConfirmTrash(false)
            browse()
          })} label="Move to Trash" />
        </Modal>}
      </article>}
    </> : <>
      <div className="flex flex-wrap items-center gap-2">
        <button className={button} onClick={() => setEdit('new')}>{addLabel}</button>
        <button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>Favorites</button>
        {canArchive && <button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={archived} onClick={() => {
          setArchived(!archived)
          setSelected({})
        }}>Archive</button>}
        <OpenTrashButton />
      </div>
      {Stats && records && <Stats records={records} />}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-44 flex-1">
          <Field label="Search"><input type="search" className={input} value={query} onChange={event => setQuery(event.target.value)} /></Field>
        </div>
        {allFilters.map(({ label, key, read, options }) => {
          const values = options ?? [...new Set(list.map(entry => read(entry.data)).filter(Boolean))].sort((a, b) => a.localeCompare(b))
          const active = selected[key]
          return <Field key={key} label={label}><select className={input} value={active ?? ''}
            onChange={event => setSelected({ ...selected, [key]: event.target.value })}>
            <option value="">All</option>
            {active && !values.includes(active) && <option>{active}</option>}
            {values.map(value => <option key={value}>{value}</option>)}
          </select></Field>
        })}
      </div>
      {records && !visible.length && <p className="border-t border-neutral-200 pt-3 text-sm" role="status">
        {list.length ? 'No records match these filters.' : archived ? 'No archived records.' : 'No records yet.'}
      </p>}
      <ul className="divide-y divide-neutral-200">
        {visible.map(entry => <li key={entry.id} className="space-y-1 py-3">
          <Link className="break-words font-semibold underline underline-offset-2" to={itemPath(store.moduleId, entry.id)}>{entry.title}</Link>
          <Metadata record={entry} />
          <Summary record={entry} />
        </li>)}
      </ul>
    </>}
    {!records && <p role="status">Loading library…</p>}
    {!confirmTrash && <Feedback error={action.error} />}
    {(edit === 'new' || (edit === 'edit' && record)) && <Editor key={edit === 'new' ? 'new' : record?.id}
      record={edit === 'edit' ? record : undefined} close={() => setEdit(undefined)} save={async (title, fields) => {
        const saved = await store.save(title, fields, edit === 'edit' ? record?.id : undefined)
        setEdit(undefined)
        open(saved)
      }} />}
  </div>
}

function Metadata<T extends Common>({ record }: { record: KnowledgeRecord<T> }) {
  const { category, tags, favorite, pinned, archived } = record.data
  const fields = [category, ...tags, favorite && 'Favorite', pinned && 'Pinned', archived && 'Archived'].filter(Boolean)
  return fields.length > 0 && <p className="break-words text-xs text-neutral-600">{fields.join(' · ')}</p>
}
