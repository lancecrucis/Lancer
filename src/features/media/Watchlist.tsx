import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router'
import { Check, Pencil, Plus, Search, Shuffle, Star } from 'lucide-react'
import { button, input, Modal, primaryButton, TrashButton } from '../../app/ui'
import { db, errorMessage } from '../../data/db'
import { library } from '../../data/library'
import { OpenTrashButton } from '../Trash'
import { Editor, Picker } from './MediaLibrary'
import { displayStatus, watchStatuses, type MediaEntry } from './model'
import { media } from './service'

const posterColors = [
  'from-slate-700 via-slate-900 to-black', 'from-stone-500 via-stone-700 to-stone-950',
  'from-zinc-500 via-zinc-800 to-black', 'from-neutral-600 via-neutral-800 to-black',
  'from-gray-500 via-gray-800 to-black',
]

function Poster({ row, cover, index, selected, select }: { row: MediaEntry; cover?: string; index: number; selected: boolean; select: () => void }) {
  return <button type="button" onClick={select} aria-pressed={selected} aria-label={`Select ${row.title}`}
    className={'group relative flex shrink-0 flex-col gap-3 text-left outline-none transition-all duration-300 focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-neutral-950 ' + (selected ? 'w-44 sm:w-52 lg:w-56' : 'w-36 scale-[0.94] hover:scale-[0.98] sm:w-44 lg:w-48')}>
    <span className={'relative block aspect-[2/3] w-full overflow-hidden rounded-xl border bg-gradient-to-br shadow-lg transition-all duration-300 ' + posterColors[index % posterColors.length] + (selected ? ' border-neutral-900 ring-4 ring-neutral-900/10 shadow-2xl' : ' border-neutral-200 group-hover:shadow-xl')}>
      {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full flex-col justify-between p-4 text-white"><span className="text-[10px] font-semibold uppercase tracking-[0.24em] text-white/65">Lancer collection</span><span className="break-words font-serif text-xl font-semibold leading-tight sm:text-2xl">{row.title}</span><span className="text-[10px] uppercase tracking-[0.18em] text-white/65">{row.data.type}</span></span>}
      {displayStatus(row) === 'Completed' && <span className="absolute right-2 top-2 rounded-full bg-white/95 p-1.5 text-neutral-950 shadow" title="Completed"><Check size={14} aria-hidden="true" /></span>}
    </span>
    <span className="block w-full truncate px-0.5 text-sm font-semibold text-neutral-900">{row.title}</span>
  </button>
}

export default function Watchlist() {
  const [params, setParams] = useSearchParams()
  const entries = useLiveQuery(() => media.list('watchlist'))
  const attachments = useLiveQuery(() => db.attachments.where('moduleId').equals('watchlist').toArray())
  const [covers, setCovers] = useState<Record<string, string>>({})
  const [search, setSearch] = useState('')
  const [section, setSection] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | 'new'>()
  const [ratingOpen, setRatingOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const next: Record<string, string> = {}
    for (const file of attachments ?? []) if (!file.deletedAt && file.mime.startsWith('image/')) next[file.id] = URL.createObjectURL(file.blob)
    setCovers(next)
    return () => { Object.values(next).forEach(url => URL.revokeObjectURL(url)) }
  }, [attachments])

  const rows = entries ?? []
  const filtered = useMemo(() => rows.filter(row => {
    const query = search.trim().toLowerCase()
    return (section === 'all' || displayStatus(row) === section) &&
      (!query || [row.title, row.data.alternativeTitle].some(value => value.toLowerCase().includes(query)))
  }).sort((a, b) => a.data.order - b.data.order || a.createdAt.localeCompare(b.createdAt)), [rows, search, section])
  const selected = filtered.find(row => row.id === selectedId) ?? filtered[0]
  const requested = params.get('item')
  const editId = editing ?? (requested && rows.some(row => row.id === requested) ? requested : undefined)
  const editRow = editId && editId !== 'new' ? rows.find(row => row.id === editId) : undefined
  const closeEditor = () => { setEditing(undefined); if (requested) setParams({}, { replace: true }) }

  async function update(task: () => Promise<unknown>) {
    setBusy(true); setError('')
    try { await task() } catch (cause) { setError(errorMessage(cause)) } finally { setBusy(false) }
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-neutral-600">{rows.length} {rows.length === 1 ? 'title' : 'titles'} in your collection</p>
      <div className="flex flex-wrap gap-2"><button className={primaryButton} onClick={() => setEditing('new')}><Plus size={16} />Add title</button><button className={button} onClick={() => setPickerOpen(true)}><Shuffle size={16} />Pick for me</button><OpenTrashButton /></div>
    </div>
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 text-neutral-500" size={17} aria-hidden="true" /><input className={input + ' pl-10'} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search your watchlist" aria-label="Search watchlist" /></div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Watch status">{[['all', 'All titles'], ...watchStatuses.map(status => [status, status])].map(([value, label]) => <button key={value} type="button" aria-pressed={section === value} onClick={() => setSection(value)} className={'min-h-10 rounded-full px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ' + (section === value ? 'bg-neutral-950 text-white' : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100')}>{label}</button>)}</div>

    {!entries ? <p role="status">Loading watchlist…</p> : filtered.length ? <>
      <section aria-label="Poster gallery" className="rounded-3xl border border-neutral-200 bg-white px-4 py-7 shadow-sm sm:px-7 sm:py-10">
        <div className="mb-7 flex flex-wrap items-baseline justify-between gap-2"><div><h2 className="text-lg font-semibold tracking-tight">Your collection</h2><p className="mt-1 text-sm text-neutral-500">Select a poster to see its details.</p></div><span className="text-sm text-neutral-500">{filtered.length} showing</span></div>
        <div className="flex items-start gap-3 overflow-x-auto px-1 pb-5 pt-2 sm:gap-5 sm:px-2" aria-label="Select a title">
          {filtered.map((row, index) => <Poster key={row.id} row={row} cover={covers[row.data.coverId]} index={index} selected={selected?.id === row.id} select={() => setSelectedId(row.id)} />)}
        </div>
      </section>
      {selected && <section aria-label={`${selected.title} details`} className="grid gap-6 rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-7 md:grid-cols-[8rem_minmax(0,1fr)]">
        <div className={'hidden aspect-[2/3] overflow-hidden rounded-xl bg-gradient-to-br md:block ' + posterColors[filtered.findIndex(row => row.id === selected.id) % posterColors.length]}>{covers[selected.data.coverId] ? <img src={covers[selected.data.coverId]} alt={`${selected.title} cover`} className="h-full w-full object-cover" /> : <div className="flex h-full items-end p-3 font-serif text-lg font-semibold text-white">{selected.title}</div>}</div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500">Selected title</p><h2 className="mt-1 break-words text-2xl font-semibold tracking-tight sm:text-3xl">{selected.title}</h2></div><TrashButton className={button} label={`Trash ${selected.title}`} disabled={busy} onClick={() => { if (window.confirm(`Move ${selected.title} to Trash?`)) void update(() => library.setTrashed('record', selected.id, true)) }} /></div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span className="rounded-full bg-neutral-100 px-3 py-1 text-neutral-700">{selected.data.type}</span><span className="rounded-full bg-neutral-100 px-3 py-1 text-neutral-700">{displayStatus(selected)}</span>{selected.data.releaseYear && <span className="text-neutral-500">{selected.data.releaseYear}</span>}</div>
          {selected.data.description && <p className="mt-4 max-w-2xl text-sm leading-relaxed text-neutral-600">{selected.data.description}</p>}
          <div className="mt-5 flex items-center gap-3"><span className="text-xl tracking-wider text-amber-500" aria-label={selected.data.rating === null ? 'Not rated' : `${selected.data.rating} out of 5 stars`}>{selected.data.rating === null ? '☆☆☆☆☆' : '★'.repeat(selected.data.rating) + '☆'.repeat(5 - selected.data.rating)}</span><span className="text-sm text-neutral-500">{selected.data.rating === null ? 'Not rated yet' : `Your rating: ${selected.data.rating}/5`}</span></div>
          <div className="mt-6 flex flex-wrap gap-2"><button className={primaryButton} onClick={() => setEditing(selected.id)}><Pencil size={16} />Edit details</button><button className={button} onClick={() => setRatingOpen(true)}><Star size={16} />Rate</button><button className={button} disabled={busy} onClick={() => void update(() => media.status(selected.id, displayStatus(selected) === 'Completed' ? "Haven't watched" : 'Completed'))}><Check size={16} />{displayStatus(selected) === 'Completed' ? 'Mark unwatched' : 'Mark completed'}</button></div>
          {selected.data.sourceUrls[0] && <a className="mt-4 inline-block text-sm font-medium underline underline-offset-4" href={selected.data.sourceUrls[0]} target="_blank" rel="noopener noreferrer">Open source</a>}
        </div>
      </section>}
    </> : <div className="rounded-3xl border border-dashed border-neutral-300 bg-white px-6 py-16 text-center"><h2 className="text-lg font-semibold">{rows.length ? 'No titles match' : 'Your watchlist starts here'}</h2><p className="mt-2 text-sm text-neutral-600">{rows.length ? 'Try another search or status.' : 'Add a movie, show, or anime to begin your collection.'}</p>{!rows.length && <button className={primaryButton + ' mt-5'} onClick={() => setEditing('new')}><Plus size={16} />Add your first title</button>}</div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {editId && <Editor key={editId} moduleId="watchlist" row={editRow} order={rows.length} close={closeEditor} />}
    {pickerOpen && <Picker moduleId="watchlist" entries={rows} close={() => setPickerOpen(false)} />}
    {ratingOpen && selected && <Modal title={`Rate ${selected.title}`} close={() => setRatingOpen(false)}><p className="mb-4 text-sm text-neutral-600">Choose your rating for this title.</p><div className="flex flex-wrap gap-2" role="group" aria-label="Rating">{[1, 2, 3, 4, 5].map(value => <button key={value} type="button" disabled={busy} aria-label={`${value} star${value === 1 ? '' : 's'}`} aria-pressed={selected.data.rating === value} className="rounded-xl border border-neutral-200 p-2 text-3xl text-amber-500 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-neutral-950" onClick={() => void update(async () => { await media.rating(selected.id, value); setRatingOpen(false) })}>{selected.data.rating !== null && value <= selected.data.rating ? '★' : '☆'}</button>)}</div><button className={button + ' mt-5'} disabled={busy || selected.data.rating === null} onClick={() => void update(async () => { await media.rating(selected.id, null); setRatingOpen(false) })}>Clear rating</button></Modal>}
  </div>
}
