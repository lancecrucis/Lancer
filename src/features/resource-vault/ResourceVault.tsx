import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { db } from '../../data/db'
import { library } from '../../data/library'
import { RecordFiles } from '../capture/Shared'
import { Feedback, Field, useAction } from '../checklist/controls'
import { OpenTrashButton } from '../Trash'
import { learningItems, cheatSheets, itemPath } from '../knowledge/model'
import { roadmaps } from '../roadmaps/service'
import { skills, hobbies } from '../inventory/model'
import { projects } from '../projects/service'
import { suggestedTypes, type Collection, type Resource } from './model'
import { resourceVault, type BookmarkPreview } from './service'

const viewKey = 'resource-vault:view'
function Preview({ row, large = false }: { row: Resource; large?: boolean }) {
  const file = useLiveQuery(() => row.data.imageId ? db.attachments.get(row.data.imageId) : undefined, [row.data.imageId])
  const [local, setLocal] = useState(''), [failed, setFailed] = useState(false), [iconFailed, setIconFailed] = useState(false)
  useEffect(() => setFailed(false), [row.data.thumbnailUrl])
  useEffect(() => setIconFailed(false), [row.data.faviconUrl])
  useEffect(() => { setFailed(false); if (!file || file.deletedAt || !file.mime.startsWith('image/')) { setLocal(''); return }
    const url = URL.createObjectURL(file.blob); setLocal(url); return () => URL.revokeObjectURL(url) }, [file])
  const image = local || row.data.thumbnailUrl
  return <div className={(large ? 'h-40 w-full' : 'h-24 w-32 shrink-0') + ' grid place-items-center overflow-hidden border border-neutral-200 bg-neutral-50'}>
    {image && !failed ? <img alt="Resource thumbnail" src={image} onError={() => setFailed(true)} className={large ? 'h-full w-full object-cover' : 'h-full w-full object-contain'} /> :
      row.data.faviconUrl && !iconFailed ? <img alt="Website icon" src={row.data.faviconUrl} onError={() => setIconFailed(true)} className="size-10 object-contain" /> :
        <span className="break-all px-2 text-center text-xs text-neutral-500">{row.data.domain}</span>}
  </div>
}
function Editor({ row, close }: { row: Resource; close: () => void }) {
  const action = useAction()
  const related = useLiveQuery(async () => {
    const [learning, maps, skillList, hobbyList, projectList, sheets] = await Promise.all([
      learningItems.list(), roadmaps.list(), skills.list(), hobbies.list(), projects.list(), cheatSheets.list(),
    ])
    return [
      ...learning.map(entry => ({ moduleId: 'learning-tracker', id: entry.id, title: entry.title })),
      ...maps.map(entry => ({ moduleId: 'roadmaps', id: entry.id, title: entry.title })),
      ...skillList.map(entry => ({ moduleId: 'skill-inventory', id: entry.id, title: entry.title })),
      ...hobbyList.map(entry => ({ moduleId: 'hobby-inventory', id: entry.id, title: entry.title })),
      ...projectList.map(entry => ({ moduleId: 'project-and-idea-incubator', id: entry.id, title: entry.title })),
      ...sheets.map(entry => ({ moduleId: 'cheat-sheet-maker', id: entry.id, title: entry.title })),
    ]
  }) ?? []
  return <Modal title="Edit resource" close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const values = new FormData(event.currentTarget)
    const value = (key: string) => String(values.get(key) ?? '').trim()
    const relations = values.getAll('relation').map(String).map(value => { const [moduleId, recordId] = value.split('|'); return { moduleId, recordId } })
    void action.run(async () => { await resourceVault.edit(row.id, value('url'), value('title'), { description: value('description'),
      resourceType: value('resourceType'), category: value('category'), tags: value('tags').split(',').map(tag => tag.trim()).filter(Boolean),
      notes: value('notes'), thumbnailUrl: value('thumbnailUrl'), faviconUrl: value('faviconUrl'), relations }); close() }) }}>
    <Field label="Resource URL"><input name="url" type="url" className={input} defaultValue={row.data.url} required /></Field>
    <Field label="Title"><input name="title" className={input} defaultValue={row.title} required /></Field>
    <Field label="Description"><textarea name="description" className={input} rows={3} defaultValue={row.data.description} /></Field>
    <div className="grid gap-2 sm:grid-cols-2"><Field label="Resource type"><input name="resourceType" list="resource-types" className={input} defaultValue={row.data.resourceType} /></Field>
      <Field label="Category"><input name="category" className={input} defaultValue={row.data.category} /></Field></div>
    <datalist id="resource-types">{suggestedTypes.map(value => <option key={value} value={value} />)}</datalist>
    <Field label="Tags"><input name="tags" className={input} defaultValue={row.data.tags.join(', ')} placeholder="Comma separated" /></Field>
    <Field label="Personal notes"><textarea name="notes" className={input} rows={3} defaultValue={row.data.notes} /></Field>
    <Field label="Thumbnail URL"><input name="thumbnailUrl" type="url" className={input} defaultValue={row.data.thumbnailUrl} /></Field>
    <Field label="Website icon URL"><input name="faviconUrl" type="url" className={input} defaultValue={row.data.faviconUrl} /></Field>
    <Field label="Related records"><select name="relation" multiple className={input} size={Math.min(8, Math.max(2, related.length))} defaultValue={row.data.relations.map(value => value.moduleId + '|' + value.recordId)}>
      {related.map(value => <option key={value.moduleId + value.id} value={value.moduleId + '|' + value.id}>{value.moduleId}: {value.title}</option>)}</select></Field>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save resource</button>
  </form></Modal>
}
function CollectionEditor({ row, close }: { row?: Collection; close: () => void }) {
  const action = useAction()
  return <Modal title={row ? 'Rename collection' : 'Create collection'} close={close}><form className="space-y-3" onSubmit={event => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get('name') ?? '')
    void action.run(async () => { if (row) await resourceVault.renameCollection(row.id, name); else await resourceVault.collection(name); close() }) }}>
    <Field label="Collection name"><input name="name" className={input} defaultValue={row?.title} autoFocus required /></Field>
    <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save collection</button>
  </form></Modal>
}
function BookmarkImport({ close }: { close: () => void }) {
  const [preview, setPreview] = useState<BookmarkPreview[]>([]), [skip, setSkip] = useState(true), [result, setResult] = useState('')
  const action = useAction()
  return <Modal title="Import browser bookmarks" close={close}><div className="space-y-3">
    <Field label="Bookmarks HTML file"><input type="file" accept=".html,.htm,text/html" className={input} onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void action.run(async () => { setPreview(await resourceVault.importBookmarks(file)); setResult('') }) }} /></Field>
    {preview.length > 0 && <><p className="text-sm">Preview: {preview.length} valid URLs · {preview.filter(row => row.duplicate).length} possible duplicates</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={skip} onChange={event => setSkip(event.target.checked)} />Skip duplicate URLs</label>
      <ul className="max-h-56 overflow-y-auto border-y border-neutral-200 text-sm">{preview.map((row, index) => <li key={index} className="break-all border-b border-neutral-100 py-1">{row.title} · {row.url}{row.folder && ' · ' + row.folder}{row.duplicate && ' · duplicate'}</li>)}</ul>
      <button className={button} disabled={action.busy} onClick={() => void action.run(async () => { const outcome = await resourceVault.commitBookmarks(preview, skip); setResult(`Imported ${outcome.added} resources; skipped ${outcome.skipped}.`); setPreview([]) })}>Import bookmarks</button></>}
    {result && <p role="status">{result}</p>}<Feedback error={action.error} />
  </div></Modal>
}
function Detail({ row, collections, back }: { row: Resource; collections: Collection[]; back: () => void }) {
  const [edit, setEdit] = useState(false), [trash, setTrash] = useState(false), [notice, setNotice] = useState('')
  const action = useAction()
  const files = useLiveQuery(() => db.attachments.where('recordId').equals(row.id).toArray(), [row.id]) ?? []
  const relations = useLiveQuery(async () => Promise.all(row.data.relations.map(async relation => ({ ...relation, record: await db.records.get(relation.recordId) }))), [row.id, row.data.relations]) ?? []
  async function open() { const tab = window.open(row.data.url, '_blank'); if (!tab) { setNotice('The browser blocked the new tab.'); return }
    tab.opener = null; await action.run(() => resourceVault.opened(row.id)) }
  async function copy() { try { await navigator.clipboard.writeText(row.data.url); setNotice('URL copied to clipboard.') } catch { setNotice('Clipboard copy failed. Check browser permissions.') } }
  async function pasteImage(event: React.ClipboardEvent) { const file = [...event.clipboardData.files].find(value => value.type.startsWith('image/'))
    if (file) { event.preventDefault(); await action.run(async () => resourceVault.image(row.id, await library.addAttachment(row.id, file))) } }
  return <div className="space-y-4"><button className={button} onClick={back}>Back to resources</button>
    <div className="flex flex-wrap gap-4"><Preview row={row} /><div className="min-w-0 flex-1"><h2 className="break-words text-2xl font-semibold">{row.title}</h2><p className="text-sm text-neutral-600">{row.data.domain} · {row.data.resourceType || 'Website'} · Opened {row.data.openCount} times</p></div></div>
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => void open()}>Open website</button><button className={button} onClick={() => void copy()}>Copy URL</button><button className={button} onClick={() => setEdit(true)}>Edit</button>
      <button className={button} onClick={() => void action.run(() => resourceVault.duplicate(row.id))}>Duplicate</button>
      {(['favorite', 'pinned', 'archived'] as const).map(key => <button key={key} className={button} onClick={() => void action.run(() => resourceVault.flag(row.id, key))}>{row.data[key] ? 'Remove ' + key : key === 'archived' ? 'Archive' : 'Mark ' + key}</button>)}
      <TrashButton className={button} onClick={() => setTrash(true)} label="Move to Trash" /></div>
    <a href={row.data.url} target="_blank" rel="noreferrer" className="block break-all text-sm underline">{row.data.url}</a>
    {row.data.description && <p className="whitespace-pre-wrap text-sm">{row.data.description}</p>}
    {row.data.notes && <p className="whitespace-pre-wrap text-sm">{row.data.notes}</p>}
    <p className="text-xs text-neutral-600">Metadata: {row.data.metadataStatus === 'unavailable' ? 'Unavailable or blocked by the website' : row.data.metadataStatus === 'available' ? 'Cached' : 'Checking'}{row.data.metadataAt && ' · ' + new Date(row.data.metadataAt).toLocaleString()}</p>
    <button className={button} onClick={() => void action.run(() => resourceVault.refresh(row.id))}>Refresh metadata</button>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Collections</h3>{collections.map(collection => <label key={collection.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={row.data.collectionIds.includes(collection.id)} onChange={event => void action.run(() => resourceVault.membership(row.id, collection.id, event.target.checked))} />{collection.title}</label>)}</section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Related records</h3>{relations.map(relation => <div key={relation.moduleId + relation.recordId} className="text-sm">
      {relation.record && !relation.record.deletedAt ? <Link className="underline" to={relation.moduleId === 'roadmaps' ? '/roadmaps?roadmap=' + relation.recordId : itemPath(relation.moduleId, relation.recordId)}>{relation.record.title}</Link> : <span>Linked record unavailable</span>}
    </div>)}</section>
    <section className="space-y-2 border-t border-neutral-200 pt-3"><h3 className="font-semibold">Thumbnail and attachments</h3>
      <Field label="Selected thumbnail"><select className={input + ' max-w-sm'} value={row.data.imageId} onChange={event => void action.run(() => resourceVault.image(row.id, event.target.value))}><option value="">Use website image or icon</option>{files.filter(file => !file.deletedAt && file.mime.startsWith('image/')).map(file => <option key={file.id} value={file.id}>{file.name}</option>)}</select></Field>
      <div onPaste={event => void pasteImage(event)} tabIndex={0} className="border border-dashed border-neutral-300 p-3 text-sm">Paste a screenshot here, or upload it under Attachments and select it above.</div>
      <RecordFiles id={row.id} /></section>
    {notice && <p role="status">{notice}</p>}<Feedback error={action.error} />
    {edit && <Editor row={row} close={() => setEdit(false)} />}
    {trash && <Modal title="Move resource to Trash?" close={() => setTrash(false)}><p className="mb-3 text-sm">Collections and attachments stay available for restoration.</p><TrashButton className={button} onClick={() => void action.run(async () => { await library.setTrashed('record', row.id, true); setTrash(false); back() })} label="Move to Trash" /></Modal>}
  </div>
}
export function ResourceVault() {
  const resources = useLiveQuery(() => resourceVault.list()) ?? []
  const collections = useLiveQuery(() => resourceVault.collections()) ?? []
  const pref = useLiveQuery(() => db.metadata.get(viewKey))
  const [params, setParams] = useSearchParams(); const id = params.get('item'), selectedCollection = params.get('collection') ?? ''
  const row = resources.find(value => value.id === id)
  const [url, setUrl] = useState(''), [notice, setNotice] = useState(''), [query, setQuery] = useState(''), [type, setType] = useState(''), [category, setCategory] = useState(''), [domain, setDomain] = useState(''), [favorites, setFavorites] = useState(false), [pinned, setPinned] = useState(false), [archived, setArchived] = useState(false), [sort, setSort] = useState('Recently updated'), [collectionEdit, setCollectionEdit] = useState<Collection | 'new'>(), [importing, setImporting] = useState(false), [selected, setSelected] = useState<string[]>([])
  const view = pref?.value === 'List' ? 'List' : 'Visual'
  const action = useAction()
  const collection = collections.find(value => value.id === selectedCollection)
  const rows = resources.filter(value => value.data.archived === archived && (!favorites || value.data.favorite) && (!pinned || value.data.pinned) &&
    (!collection || collection.data.resourceIds.includes(value.id)) && (!type || value.data.resourceType === type) && (!category || value.data.category === category) && (!domain || value.data.domain === domain) &&
    [value.title, value.data.description, value.data.url, value.data.domain, value.data.category, ...value.data.tags, value.data.notes,
      ...value.data.collectionIds.map(id => collections.find(row => row.id === id)?.title ?? '')].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  rows.sort((a, b) => Number(b.data.pinned) - Number(a.data.pinned) || (sort === 'Recently added' ? b.createdAt.localeCompare(a.createdAt) : sort === 'Recently opened' ? b.data.lastOpenedAt.localeCompare(a.data.lastOpenedAt) : sort === 'Most opened' ? b.data.openCount - a.data.openCount : sort === 'Alphabetical' ? a.title.localeCompare(b.title) : sort === 'Manual order' ? collection ? collection.data.resourceIds.indexOf(a.id) - collection.data.resourceIds.indexOf(b.id) : a.data.order - b.data.order : b.data.updatedAt.localeCompare(a.data.updatedAt)))
  async function save(design = false) { const id = await resourceVault.saveUrl(url, '', '', design ? 'Website Design' : ''); setUrl(''); setParams({ item: id }); setNotice(design ? 'Website design saved. Add notes or a screenshot below.' : 'Resource saved.') }
  async function openSelected() { const picked = resources.filter(row => selected.includes(row.id)); if (!picked.length) return
    if (picked.length > 5 && !window.confirm(`Open ${picked.length} websites in separate tabs?`)) return
    let opened = 0; for (const row of picked) { const tab = window.open(row.data.url, '_blank'); if (tab) { tab.opener = null; opened++; await resourceVault.opened(row.id) } }
    setNotice(opened === picked.length ? `Opened ${opened} websites.` : `Opened ${opened} of ${picked.length}; the browser blocked the other tabs.`) }
  async function copySelected() { try { await navigator.clipboard.writeText(resources.filter(row => selected.includes(row.id)).map(row => row.data.url).join('\n')); setNotice('Selected links copied.') }
    catch { setNotice('Clipboard copy failed. Check browser permissions.') } }
  return <div className="space-y-4">
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); void action.run(() => save()) }}><div className="min-w-52 flex-1"><Field label="Quick URL"><input type="url" className={input} value={url} onChange={event => setUrl(event.target.value)} placeholder="https://example.com/page" required /></Field></div>
      <button className={button} disabled={action.busy || !url.trim()}>Save Resource</button>
      <button type="button" className={button} disabled={action.busy || !url.trim()} onClick={() => void action.run(() => save(true))}>Save Website Design</button></form>
    <p className="text-xs text-neutral-600">Website designs try to use the site’s preview image or icon. If none appears, open the saved entry and paste or upload a screenshot.</p>
    {id ? row ? <Detail row={row} collections={collections} back={() => setParams({})} /> : <><button className={button} onClick={() => setParams({})}>Back to resources</button><p role="status">Resource unavailable. Check Trash.</p></> : <>
      <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setCollectionEdit('new')}>New collection</button><button className={button} onClick={() => setImporting(true)}>Import bookmarks</button>
        {(['html', 'json', 'txt'] as const).map(format => <button key={format} className={button} onClick={() => void action.run(() => resourceVault.exportFile(format))}>Export {format.toUpperCase()}</button>)}<OpenTrashButton /></div>
      <div className="flex flex-wrap gap-2"><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={type === 'Website Design'} onClick={() => setType(type === 'Website Design' ? '' : 'Website Design')}>Website Designs</button><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>Favorites</button><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={pinned} onClick={() => setPinned(!pinned)}>Pinned</button><button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={archived} onClick={() => setArchived(!archived)}>Archived</button></div>
      <div className="grid gap-2 sm:grid-cols-3"><Field label="Search resources"><input type="search" className={input} value={query} onChange={event => setQuery(event.target.value)} /></Field>
        <Field label="Collection filter"><select className={input} value={selectedCollection} onChange={event => { setSelected([]); setParams(event.target.value ? { collection: event.target.value } : {}) }}><option value="">All collections</option>{collections.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></Field>
        <Field label="Resource type filter"><select className={input} value={type} onChange={event => setType(event.target.value)}><option value="">All</option>{[...new Set(resources.map(row => row.data.resourceType).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Category filter"><select className={input} value={category} onChange={event => setCategory(event.target.value)}><option value="">All</option>{[...new Set(resources.map(row => row.data.category).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Domain filter"><select className={input} value={domain} onChange={event => setDomain(event.target.value)}><option value="">All</option>{[...new Set(resources.map(row => row.data.domain))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Sort"><select className={input} value={sort} onChange={event => setSort(event.target.value)}>{['Recently updated', 'Recently added', 'Recently opened', 'Most opened', 'Alphabetical', 'Manual order'].map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="View"><select className={input} value={view} onChange={event => void action.run(() => db.metadata.put({ key: viewKey, value: event.target.value }))}><option>Visual</option><option>List</option></select></Field></div>
      {collection && <div className="space-y-2 border-y border-neutral-200 py-2"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{collection.title}</h2><button className={button} onClick={() => setCollectionEdit(collection)}>Rename</button>
        <TrashButton className={button} onClick={() => void action.run(async () => { await library.setTrashed('record', collection.id, true); setParams({}) })} label="Move collection to Trash" /></div>
        <p className="text-sm">{selected.length} websites selected</p><div className="flex flex-wrap gap-2"><button className={button} disabled={!selected.length} onClick={() => void openSelected()}>Open selected</button><button className={button} disabled={!selected.length} onClick={() => void copySelected()}>Copy All Links</button><button className={button} onClick={() => setSelected(rows.map(row => row.id))}>Select all shown</button><button className={button} onClick={() => setSelected([])}>Clear selection</button></div></div>}
      {rows.length === 0 && <p role="status">No matching resources.</p>}
      <ul className={view === 'Visual' ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'divide-y divide-neutral-200'}>{rows.map((row, index) => <li key={row.id} className={view === 'Visual' ? 'space-y-2 border border-neutral-200 p-3' : 'flex flex-wrap items-center gap-3 py-2'}>
        {collection && <input type="checkbox" aria-label={'Select ' + row.title} checked={selected.includes(row.id)} onChange={event => setSelected(event.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} />}
        {view === 'Visual' && <Preview row={row} large={row.data.resourceType === 'Website Design'} />}
        <div className="min-w-0 flex-1"><Link className="break-words font-semibold underline" to={'?item=' + row.id}>{row.title}</Link><p className="text-xs text-neutral-600">{row.data.domain} · {row.data.resourceType || 'Website'}{row.data.pinned && ' · Pinned'}</p>
          {view === 'Visual' && row.data.description && <p className="line-clamp-2 text-sm">{row.data.description}</p>}</div>
        <button className={button} onClick={() => { const tab = window.open(row.data.url, '_blank'); if (tab) { tab.opener = null; void action.run(() => resourceVault.opened(row.id)) } else setNotice('The browser blocked the new tab.') }}>Open</button>
        <button className={button} onClick={() => void navigator.clipboard.writeText(row.data.url).then(() => setNotice('URL copied to clipboard.'), () => setNotice('Clipboard copy failed.'))}>Copy</button>
        <button className={button} onClick={() => void action.run(() => resourceVault.flag(row.id, 'favorite'))}>{row.data.favorite ? 'Unfavorite' : 'Favorite'}</button>
        {sort === 'Manual order' && <><button className={button} disabled={index === 0} onClick={() => void action.run(() => resourceVault.move(row.id, index - 1, collection?.id))}>↑</button><button className={button} disabled={index === rows.length - 1} onClick={() => void action.run(() => resourceVault.move(row.id, index + 1, collection?.id))}>↓</button></>}
        {collection && <button className={button} onClick={() => void action.run(() => resourceVault.membership(row.id, collection.id, false))}>Remove from collection</button>}
      </li>)}</ul>
    </>}
    {notice && <p role="status">{notice}</p>}<Feedback error={action.error} />
    {collectionEdit && <CollectionEditor row={collectionEdit === 'new' ? undefined : collectionEdit} close={() => setCollectionEdit(undefined)} />}
    {importing && <BookmarkImport close={() => setImporting(false)} />}
  </div>
}
