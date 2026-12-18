import { useEffect, useMemo, useState, type ClipboardEvent, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { db, errorMessage } from '../../data/db'
import { library } from '../../data/library'
import { Feedback, Field, useAction } from '../checklist/controls'
import { RecordFiles } from '../capture/Shared'
import { OpenTrashButton } from '../Trash'
import { defaultPicker, displayStatus, duration, percent, pickOne, pickerMatches, planned, statuses, types,
  type MediaData, type MediaEntry, type MediaModule, type PickerFilters, type ProgressUnit } from './model'
import { emptyData, media } from './service'
import { FindCoverImage } from './FindCoverImage'

const comma = (value: string) => value.split(',').map(part => part.trim()).filter(Boolean)
const lines = (value: string) => value.split(/\r?\n/).map(part => part.trim()).filter(Boolean)
const nullable = (value: string) => value.trim() === '' ? null : Number(value)
const viewKey = (moduleId: MediaModule) => `media:${moduleId}:view`
const pickerKey = (moduleId: MediaModule) => `media:${moduleId}:picker`
const pictureClass = 'h-full w-full object-cover'

function Cover({ entry, compact = false }: { entry: MediaEntry; compact?: boolean }) {
  const file = useLiveQuery(() => entry.data.coverId ? db.attachments.get(entry.data.coverId) : undefined, [entry.data.coverId])
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file || file.deletedAt || !file.mime.startsWith('image/')) { setUrl(''); return }
    const value = URL.createObjectURL(file.blob)
    setUrl(value)
    return () => URL.revokeObjectURL(value)
  }, [file])
  return <div className={(compact ? 'h-20 w-14' : 'aspect-[2/3] w-full') + ' grid shrink-0 place-items-center overflow-hidden border border-neutral-200 bg-neutral-100'}>
    {url ? <img src={url} alt={`${entry.title} cover`} className={pictureClass} /> :
      <span className="p-2 text-center text-xs text-neutral-600">{entry.data.type}</span>}
  </div>
}

export function Editor({ moduleId, row, order, close, defaultSpineColor }: { moduleId: MediaModule; row?: MediaEntry; order: number; close: () => void; defaultSpineColor?: string }) {
  const action = useAction()
  const data = row?.data ?? emptyData(moduleId, order)
  const [coverFile, setCoverFile] = useState<File>()
  const [foundCoverUrl, setFoundCoverUrl] = useState('')
  const [savedId, setSavedId] = useState<string>()
  const [pasted, setPasted] = useState('')
  const [coverId, setCoverId] = useState(data.coverId)
  const [spineColor, setSpineColor] = useState(data.spineColor || defaultSpineColor || '#5b6248')
  const [type, setType] = useState(data.type)
  const [status, setStatus] = useState(displayStatus({ ...row, moduleId, data } as MediaEntry))
  const [unit, setUnit] = useState<ProgressUnit>(data.progressUnit)
  const [rating, setRating] = useState<number | null>(data.rating)
  const attached = useLiveQuery(() => row ? library.listAttachments(row.id) : Promise.resolve([]), [row?.id]) ?? []
  function paste(event: ClipboardEvent<HTMLDivElement>) {
    const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'))
    if (file) { event.preventDefault(); setCoverFile(file); setPasted('Pasted image ready to save.') }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const get = (key: string) => String(form.get(key) ?? '').trim()
    const next: MediaData = { ...data, alternativeTitle: get('alternativeTitle'), author: get('author'), type,
      description: get('description'), coverId, spineColor: moduleId === 'reading-shelf' ? spineColor : data.spineColor || '', releaseYear: nullable(get('releaseYear')),
      tags: comma(get('tags')), status,
      runtimeMinutes: nullable(get('runtimeMinutes')), episodeMinutes: nullable(get('episodeMinutes')),
      totalSeasons: nullable(get('totalSeasons')), currentSeason: nullable(get('currentSeason')),
      progressUnit: unit, progress: Number(get('progress') || 0), total: nullable(get('total')),
      sessionMinutes: nullable(get('sessionMinutes')), rating, sourceUrls: lines(get('sourceUrls')),
      quotes: get('quotes'), notes: get('notes'), favorite: form.has('favorite'), startDate: get('startDate'),
      completedDate: moduleId === 'reading-shelf' && status === 'Completed' ? get('completedDate') || new Date().toISOString().slice(0, 10) : get('completedDate') }
    void action.run(async () => {
      const id = await media.save(moduleId, get('title'), next, row?.id ?? savedId)
      setSavedId(id)
      if (coverFile || foundCoverUrl) {
        let image = coverFile
        if (!image) {
          const response = await fetch(foundCoverUrl)
          if (!response.ok) throw new Error('Could not download the selected cover. Try another image or upload your own.')
          const blob = await response.blob()
          if (!blob.type.startsWith('image/')) throw new Error('The selected cover is not an image.')
          image = new File([blob], `${get('title') || 'movie'}-cover.jpg`, { type: blob.type })
        }
        await media.cover(id, image)
      }
      close()
    })
  }
  return <Modal title={moduleId === 'reading-shelf' ? row ? 'Edit book' : 'Add book' : row ? 'Edit title' : 'Add Title'} close={close}>
    <div onPaste={paste} className="max-h-[68dvh] overflow-y-auto pr-1">
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Title"><input className={input} name="title" defaultValue={row?.title} required autoFocus /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Alternative title"><input className={input} name="alternativeTitle" defaultValue={data.alternativeTitle} /></Field>
          {moduleId === 'reading-shelf' && <Field label="Author"><input className={input} name="author" defaultValue={data.author} /></Field>}
          <Field label="Type"><select className={input} value={type} onChange={event => setType(event.target.value)}>{types(moduleId).map(value => <option key={value}>{value}</option>)}</select></Field>
          <Field label="Status"><select className={input} value={status} onChange={event => setStatus(event.target.value)}>{statuses(moduleId).map(value => <option key={value}>{value}</option>)}</select></Field>
        </div>
        {moduleId === 'reading-shelf' && <label className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm"><input type="checkbox" checked={status === 'Completed'} onChange={event => setStatus(event.target.checked ? 'Completed' : "Haven't read")} />Already read</label>}
        {moduleId === 'reading-shelf' && <Field label="Book color"><div className="flex items-center gap-3"><input className="h-10 w-14 cursor-pointer rounded-lg border border-neutral-300 bg-white p-1" type="color" value={spineColor} onChange={event => setSpineColor(event.target.value)} /><span className="text-sm text-neutral-600">{spineColor}</span></div></Field>}
        <Field label="Description"><textarea className={input} name="description" rows={2} defaultValue={data.description} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tags, comma separated"><input className={input} name="tags" defaultValue={data.tags.join(', ')} /></Field>
          <div><p className="mb-1 text-sm">Your rating</p><div className="flex gap-1" role="group" aria-label="Your rating">{[1, 2, 3, 4, 5].map(value =>
            <button key={value} type="button" className="rounded p-1 text-2xl hover:bg-neutral-100" aria-label={`${value} star${value === 1 ? '' : 's'}`} aria-pressed={rating === value} onClick={() => setRating(rating === value ? null : value)}>{rating !== null && value <= rating ? '★' : '☆'}</button>)}</div></div>
        </div>
        {moduleId === 'watchlist' && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Release year"><input className={input} type="number" min="0" step="1" name="releaseYear" defaultValue={data.releaseYear ?? ''} /></Field>
          <Field label="Movie runtime (minutes)"><input className={input} type="number" min="0" name="runtimeMinutes" defaultValue={data.runtimeMinutes ?? ''} /></Field>
          <Field label="Episode duration (minutes)"><input className={input} type="number" min="0" name="episodeMinutes" defaultValue={data.episodeMinutes ?? ''} /></Field>
          <Field label="Total seasons"><input className={input} type="number" min="0" name="totalSeasons" defaultValue={data.totalSeasons ?? ''} /></Field>
          <Field label="Current season"><input className={input} type="number" min="0" name="currentSeason" defaultValue={data.currentSeason ?? ''} /></Field>
        </div>}
        {moduleId === 'reading-shelf' && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Progress unit"><select className={input} value={unit} onChange={event => setUnit(event.target.value as ProgressUnit)}>
            <option value="chapters">Chapters</option><option value="pages">Pages</option><option value="percent">Percent</option>
          </select></Field>
          <Field label="Estimated session (minutes)"><input className={input} type="number" min="0" name="sessionMinutes" defaultValue={data.sessionMinutes ?? ''} /></Field>
        </div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={unit === 'percent' ? 'Current progress (%)' : `Current ${unit}`}><input key={unit} className={input} type="number" min="0" max={unit === 'percent' ? 100 : undefined} step="1" name="progress" defaultValue={unit === data.progressUnit ? data.progress : 0} /></Field>
          {unit !== 'percent' && <Field label={`Total ${unit} (optional)`}><input key={unit} className={input} type="number" min="0" step="1" name="total" defaultValue={unit === data.progressUnit ? data.total ?? '' : ''} /></Field>}
          <Field label="Start date"><input className={input} type="date" name="startDate" defaultValue={data.startDate} /></Field>
          <Field label="Completion date"><input className={input} type="date" name="completedDate" defaultValue={data.completedDate} /></Field>
        </div>
        <Field label="Source URLs, one per line"><textarea className={input} name="sourceUrls" rows={2} defaultValue={data.sourceUrls.join('\n')} /></Field>
        {moduleId === 'reading-shelf' && <Field label="Favorite quotes"><textarea className={input} name="quotes" rows={2} defaultValue={data.quotes} /></Field>}
        <Field label="Personal notes"><textarea className={input} name="notes" rows={2} defaultValue={data.notes} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="favorite" defaultChecked={data.favorite} />Favorite</label>
        {moduleId === 'watchlist' && type === 'Movie' && <FindCoverImage title={row?.title ?? ''} selectedUrl={foundCoverUrl} onSelect={url => { setFoundCoverUrl(url); setCoverFile(undefined) }} />}
        <Field label="Upload or paste cover image"><input className={input} type="file" accept="image/*" onChange={event => { setCoverFile(event.target.files?.[0]); setFoundCoverUrl('') }} /></Field>
        {pasted && <p role="status" className="text-sm">{pasted}</p>}
        {row && <Field label="Existing cover"><select className={input} value={coverId} onChange={event => setCoverId(event.target.value)}>
          <option value="">No cover</option>{attached.filter(file => file.mime.startsWith('image/')).map(file => <option key={file.id} value={file.id}>{file.name}</option>)}
        </select></Field>}
        <Feedback error={action.error} />
        <div className="flex items-center gap-2"><button className={button} disabled={action.busy}>Save title</button>
          {moduleId === 'reading-shelf' && row && <TrashButton className={button} type="button" label={`Trash ${row.title}`} disabled={action.busy} onClick={() => {
            if (window.confirm(`Move ${row.title} to Trash?`)) void action.run(async () => { await library.setTrashed('record', row.id, true); close() })
          }} />}
        </div>
      </form>
      {row && <div className="mt-4"><RecordFiles id={row.id} /></div>}
    </div>
  </Modal>
}

export function Picker({ moduleId, entries, close }: { moduleId: MediaModule; entries: MediaEntry[]; close: () => void }) {
  const saved = useLiveQuery(() => db.metadata.get(pickerKey(moduleId)), [moduleId])
  const [filters, setFilters] = useState<PickerFilters>(defaultPicker)
  const [chosen, setChosen] = useState<MediaEntry>()
  const [lastId, setLastId] = useState('')
  useEffect(() => { if (saved?.value) { try {
    const next = { ...defaultPicker, ...JSON.parse(saved.value) } as PickerFilters
    setFilters({ ...next, status: statuses(moduleId).some(value => value === next.status) ? next.status : '' })
  } catch { /* older preference */ } } }, [saved?.value, moduleId])
  const matches = entries.filter(entry => pickerMatches(entry, filters))
  function update(patch: Partial<PickerFilters>) {
    const next = { ...filters, ...patch }
    setFilters(next); setChosen(undefined)
    void db.metadata.put({ key: pickerKey(moduleId), value: JSON.stringify(next) })
  }
  function pick() { const next = pickOne(matches, lastId); setChosen(next); setLastId(next?.id ?? '') }
  return <Modal title="Pick for Me" close={close}><div className="max-h-[68dvh] space-y-3 overflow-y-auto pr-1">
    <p className="text-sm">Each matching title has an equal chance. Dropped and trashed titles are excluded unless Dropped is selected explicitly.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <Field label="Type"><select className={input} value={filters.type} onChange={event => update({ type: event.target.value })}><option value="">Any type</option>{types(moduleId).map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Status"><select className={input} value={filters.status} onChange={event => update({ status: event.target.value })}><option value="">Haven't started</option>{statuses(moduleId).map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Available minutes"><input className={input} type="number" min="1" value={filters.minutes} onChange={event => update({ minutes: event.target.value })} /></Field>
    </div>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={filters.favorites} onChange={event => update({ favorites: event.target.checked })} />Favorites only</label>
    {!filters.status && <label className="flex gap-2 text-sm"><input type="checkbox" checked={filters.includeCompleted} onChange={event => update({ includeCompleted: event.target.checked })} />Include completed</label>}
    {filters.minutes && <label className="flex gap-2 text-sm"><input type="checkbox" checked={filters.includeUnknown} onChange={event => update({ includeUnknown: event.target.checked })} />Include titles with unknown duration</label>}
    <p role="status" className="text-sm font-medium">{matches.length} matching {matches.length === 1 ? 'title' : 'titles'}{filters.minutes && ` · ${matches.filter(entry => duration(entry) === null).length} with unknown duration`}</p>
    <button className={button} disabled={!matches.length} onClick={pick}>{chosen ? 'Pick Again' : 'Pick a title'}</button>
    {!matches.length && <p className="text-sm">No titles match these filters. Change a filter to see more.</p>}
    {chosen && <div className="flex gap-3 border-t border-neutral-200 pt-3"><div className="w-24"><Cover entry={chosen} /></div><div className="min-w-0 space-y-1 text-sm">
      <h3 className="break-words text-lg font-semibold">{chosen.title}</h3>
      <p>{chosen.data.type} · {displayStatus(chosen)}</p>
      <p>{chosen.data.description || 'No description'}</p>
      <p>{chosen.data.progress} {chosen.data.progressUnit}{chosen.data.total !== null ? ` / ${chosen.data.total}` : ' · total unknown'}</p>
      <p>{duration(chosen) === null ? 'Duration unknown' : `${duration(chosen)} minute session`}</p>
      {chosen.data.sourceUrls[0] && <a className={button} href={chosen.data.sourceUrls[0]} target="_blank" rel="noopener noreferrer">Open source</a>}
    </div></div>}
  </div></Modal>
}

function LibraryCard({ entry, compact, edit, changed, reorder }: { entry: MediaEntry; compact: boolean; edit: () => void;
  changed: (message: string) => void; reorder?: { up: () => void; down: () => void; first: boolean; last: boolean } }) {
  const action = useAction()
  const progress = percent(entry)
  const episodic = entry.moduleId === 'reading-shelf' || !['Movie', 'Documentary'].includes(entry.data.type)
  async function adjust(change: number) { await action.run(async () => {
    const reached = await media.progress(entry.id, change)
    if (reached && window.confirm('Known total reached. Mark as Completed?')) await media.status(entry.id, 'Completed')
  }) }
  return <article className={(compact ? 'flex gap-3' : 'flex flex-col') + ' min-w-0 gap-2 border border-neutral-200 p-3'}>
    <div className={compact ? 'w-14' : 'w-full'}><Cover entry={entry} compact={compact} /></div>
    <div className="min-w-0 flex-1 space-y-2 text-sm">
      <div><h3 className="break-words font-semibold">{entry.title}</h3><p className="text-neutral-600">{entry.data.type} · {displayStatus(entry)}</p>{entry.data.rating !== null && <p aria-label={`${entry.data.rating} out of 5 stars`} className="text-lg tracking-wide text-amber-700">{'★'.repeat(entry.data.rating)}{'☆'.repeat(5 - entry.data.rating)}</p>}</div>
      {episodic && <p>{entry.data.progress} {entry.data.progressUnit}{entry.data.total !== null ? ` / ${entry.data.total}` : ' · total unknown'}{progress !== null && ` · ${progress}%`}</p>}
      <div className="flex flex-wrap gap-1">
        {episodic && <><button className={button} disabled={action.busy || entry.data.progress === 0} aria-label={`Decrease progress for ${entry.title}`} onClick={() => void adjust(-1)}>−</button>
          <button className={button} disabled={action.busy || entry.data.total !== null && entry.data.progress >= entry.data.total || entry.data.progressUnit === 'percent' && entry.data.progress >= 100} aria-label={`Increase progress for ${entry.title}`} onClick={() => void adjust(1)}>+</button></>}
        <button className={button} disabled={action.busy} aria-label={`${entry.data.favorite ? 'Unfavorite' : 'Favorite'} ${entry.title}`} onClick={() => void action.run(() => media.favorite(entry.id))}>{entry.data.favorite ? '★' : '☆'}</button>
        <button className={button} onClick={edit}>Edit</button>
        {reorder && <><button className={button} disabled={reorder.first} onClick={reorder.up} aria-label={`Move ${entry.title} up`}>↑</button><button className={button} disabled={reorder.last} onClick={reorder.down} aria-label={`Move ${entry.title} down`}>↓</button></>}
      </div>
      <div className="flex flex-wrap gap-1"><select aria-label={`Status for ${entry.title}`} className={input} value={displayStatus(entry)} onChange={event => void action.run(() => media.status(entry.id, event.target.value))}>{statuses(entry.moduleId).map(value => <option key={value}>{value}</option>)}</select>
        {entry.data.sourceUrls[0] && <a className={button} href={entry.data.sourceUrls[0]} target="_blank" rel="noopener noreferrer">Open source</a>}
        <Link className={button} to={'/time-block-maker?' + new URLSearchParams({ media: entry.id })}>Schedule session</Link>
        <TrashButton className={button} onClick={() => { if (window.confirm(`Move ${entry.title} to Trash?`)) void action.run(async () => { await library.setTrashed('record', entry.id, true); changed('Moved to Trash.') }) }} label={`Trash ${entry.title}`} /></div>
      <Feedback error={action.error} />
    </div>
  </article>
}

export function MediaLibrary({ moduleId }: { moduleId: MediaModule }) {
  const [params, setParams] = useSearchParams()
  const entries = useLiveQuery(() => media.list(moduleId), [moduleId])
  const viewPreference = useLiveQuery(() => db.metadata.get(viewKey(moduleId)), [moduleId])
  const [view, setView] = useState('grid')
  const [section, setSection] = useState('all')
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [favorites, setFavorites] = useState(false)
  const [sort, setSort] = useState('recent')
  const [editing, setEditing] = useState<string | 'new'>()
  const [picker, setPicker] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(() => { if (viewPreference?.value === 'grid' || viewPreference?.value === 'list') setView(viewPreference.value) }, [viewPreference?.value])
  const rows = entries ?? []
  const filtered = useMemo(() => rows.filter(row => {
    const query = search.trim().toLowerCase()
    if (query && ![row.title, row.data.alternativeTitle, row.data.author, row.data.description, row.data.notes,
      ...row.data.genres, ...row.data.tags].some(value => value.toLowerCase().includes(query))) return false
    if (type && row.data.type !== type || status && displayStatus(row) !== status || favorites && !row.data.favorite) return false
    if (section === 'planned' && displayStatus(row) !== planned(moduleId) || section === 'dropped' && displayStatus(row) !== 'Dropped' ||
      section === 'completed' && displayStatus(row) !== 'Completed' || section === 'favorites' && !row.data.favorite) return false
    return true
  }).sort((a, b) => sort === 'alphabetical' ? a.title.localeCompare(b.title) : sort === 'updated' ? b.data.updatedAt.localeCompare(a.data.updatedAt) :
      sort === 'manual' ? a.data.order - b.data.order : b.createdAt.localeCompare(a.createdAt)),
    [rows, search, type, status, favorites, section, sort, moduleId])
  const saved = rows.length
  const plannedCount = rows.filter(row => displayStatus(row) === planned(moduleId)).length
  const dropped = rows.filter(row => displayStatus(row) === 'Dropped').length
  const completed = rows.filter(row => row.data.status === 'Completed').length
  const episodes = moduleId === 'watchlist' ? rows.filter(row => !['Movie', 'Documentary'].includes(row.data.type)).reduce((sum, row) => sum + row.data.progress, 0) : 0
  const pages = moduleId === 'reading-shelf' ? rows.filter(row => row.data.progressUnit === 'pages').reduce((sum, row) => sum + row.data.progress, 0) : 0
  const chapters = moduleId === 'reading-shelf' ? rows.filter(row => row.data.progressUnit === 'chapters').reduce((sum, row) => sum + row.data.progress, 0) : 0
  const requested = params.get('item')
  const editId = editing ?? (requested && rows.some(row => row.id === requested) ? requested : undefined)
  const selected = editId && editId !== 'new' ? rows.find(row => row.id === editId) : undefined
  const closeEditor = () => { setEditing(undefined); if (requested) setParams({}, { replace: true }) }
  const manualRows = [...rows].sort((a, b) => a.data.order - b.data.order)
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setEditing('new')}>Add Title</button><button className={button} onClick={() => setPicker(true)}>Pick for Me</button><OpenTrashButton /></div>
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {!entries ? <p role="status">Loading titles…</p> : <>
      <p className="text-sm">{saved} saved · {plannedCount} haven't {moduleId === 'watchlist' ? 'watched' : 'read'} · {dropped} dropped · {completed} completed{moduleId === 'watchlist' ? ` · ${episodes} episodes watched` : ` · ${pages} pages · ${chapters} chapters read`}</p>
      <div className="flex flex-wrap gap-2 border-b border-neutral-200 pb-3">{[['all', 'All'], ['planned', planned(moduleId)], ['dropped', 'Dropped'], ['completed', 'Completed'], ['favorites', 'Favorites']].map(([key, label]) =>
        <button key={key} className={button + (section === key ? ' bg-neutral-200' : '')} onClick={() => setSection(key)}>{label}</button>)}</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Search"><input className={input} value={search} onChange={event => setSearch(event.target.value)} placeholder="Titles, authors, notes…" /></Field>
        <Field label="Type"><select className={input} value={type} onChange={event => setType(event.target.value)}><option value="">All types</option>{types(moduleId).map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Status"><select className={input} value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{statuses(moduleId).map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Sort"><select className={input} value={sort} onChange={event => setSort(event.target.value)}><option value="recent">Recently added</option><option value="updated">Recently updated</option><option value="alphabetical">Alphabetical</option><option value="manual">Manual order</option></select></Field>
        <Field label="View"><select className={input} value={view} onChange={event => { setView(event.target.value); void db.metadata.put({ key: viewKey(moduleId), value: event.target.value }).catch(error => setNotice(errorMessage(error))) }}><option value="grid">Cover grid</option><option value="list">Compact list</option></select></Field>
      </div>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={favorites} onChange={event => setFavorites(event.target.checked)} />Favorites only</label>
      <p className="text-sm text-neutral-600">Showing {filtered.length} of {saved} titles</p>
      {!filtered.length && <p className="border-t border-neutral-200 pt-4 text-sm">No titles match this view.</p>}
      <div className={view === 'grid' ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'space-y-2'}>
        {filtered.map((entry, index) => <LibraryCard key={entry.id} entry={entry} compact={view === 'list'} edit={() => setEditing(entry.id)} changed={setNotice}
          reorder={sort === 'manual' ? { up: () => void media.move(entry.id, manualRows.findIndex(row => row.id === filtered[index - 1]?.id)).catch(error => setNotice(errorMessage(error))),
            down: () => void media.move(entry.id, manualRows.findIndex(row => row.id === filtered[index + 1]?.id)).catch(error => setNotice(errorMessage(error))), first: index === 0, last: index === filtered.length - 1 } : undefined} />)}
      </div>
    </>}
    {editId && (editId === 'new' || selected) && <Editor key={editId} moduleId={moduleId} row={selected} order={rows.length} close={closeEditor} />}
    {picker && <Picker moduleId={moduleId} entries={rows} close={() => setPicker(false)} />}
  </div>
}
