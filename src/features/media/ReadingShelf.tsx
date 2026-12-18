import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router'
import { BookOpen, Plus, Search, Shuffle } from 'lucide-react'
import { button, input, primaryButton } from '../../app/ui'
import { db } from '../../data/db'
import { OpenTrashButton } from '../Trash'
import { Editor, Picker } from './MediaLibrary'
import { displayStatus, type MediaEntry } from './model'
import { media } from './service'

const cloth = [
  { spine: 'bg-[#5b6248]', text: 'text-[#fafaf9]' },
  { spine: 'bg-[#2f3a4a]', text: 'text-[#fafaf9]' },
  { spine: 'bg-[#b5452f]', text: 'text-[#fafaf9]' },
  { spine: 'bg-[#e3d7b8]', text: 'text-[#1c1917]' },
  { spine: 'bg-[#1f4e79]', text: 'text-[#fafaf9]' },
  { spine: 'bg-[#3b3b3b]', text: 'text-[#fafaf9]' },
  { spine: 'bg-[#d9a93f]', text: 'text-[#1c1917]' },
  { spine: 'bg-[#3f6b4f]', text: 'text-[#fafaf9]' },
  { spine: 'bg-[#8a8174]', text: 'text-[#fafaf9]' },
  { spine: 'bg-[#7a3b2e]', text: 'text-[#fafaf9]' },
] as const

function ShelfBook({ entry, index, active, open }: { entry: MediaEntry; index: number; active: boolean; open: () => void }) {
  const file = useLiveQuery(() => entry.data.coverId ? db.attachments.get(entry.data.coverId) : undefined, [entry.data.coverId])
  const [cover, setCover] = useState('')
  useEffect(() => {
    if (!file || file.deletedAt || !file.mime.startsWith('image/')) { setCover(''); return }
    const url = URL.createObjectURL(file.blob)
    setCover(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const palette = cloth[index % cloth.length]
  const rating = entry.data.rating
  return <li className={'group relative h-72 shrink-0 transition-[width,transform] duration-500 ease-out motion-reduce:transition-none ' +
    (active ? 'w-48 -translate-y-2' : 'w-10 hover:-translate-y-2 focus-within:-translate-y-2')}>
    <button type="button" aria-label={`Edit ${entry.title}${entry.data.author ? ` by ${entry.data.author}` : ''}, ${displayStatus(entry)}`} aria-pressed={active} onClick={open}
      className={'relative block h-full w-full overflow-hidden rounded-l-[2px] rounded-r-[3px] text-left shadow-[inset_3px_0_5px_rgba(0,0,0,.25),inset_-3px_0_6px_rgba(0,0,0,.22),6px_8px_15px_rgba(0,0,0,.18)] outline-none transition-shadow duration-300 focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 ' + palette.spine + ' ' + palette.text}>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,.28),rgba(255,255,255,.14)_28%,rgba(255,255,255,0)_55%,rgba(0,0,0,.22))]" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-1 top-2 h-px bg-current opacity-30" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-1 bottom-2 h-px bg-current opacity-30" />
      {!active ? <span className="relative flex h-full flex-col items-center gap-3 overflow-hidden px-2 py-3">
        {entry.data.author && <span className="max-h-[30%] overflow-hidden text-ellipsis whitespace-nowrap text-[10px] uppercase tracking-[0.14em] opacity-75 [writing-mode:vertical-rl]">{entry.data.author}</span>}
        <span className="min-h-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-serif text-sm leading-none [writing-mode:vertical-rl]">{entry.title}</span>
      </span> : <span className="relative flex h-full flex-col justify-between p-5">
        {cover && <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        {!cover && <><span className="relative line-clamp-4 font-serif text-xl leading-tight">{entry.title}</span><span className="relative text-[11px] uppercase tracking-[0.14em] opacity-75">{entry.data.author}</span></>}
        <span className="absolute bottom-3 right-3 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] text-white">{displayStatus(entry)}</span>
        {rating !== null && <span className="absolute bottom-3 left-3 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] tracking-wider text-amber-200" aria-label={`${rating} of 5 stars`}>{'★'.repeat(rating)}</span>}
      </span>}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,.35),rgba(255,255,255,.1)_3%,rgba(0,0,0,.12)_5%,rgba(0,0,0,0)_9%)]" />
    </button>
  </li>
}

export default function ReadingShelf() {
  const [params, setParams] = useSearchParams()
  const entries = useLiveQuery(() => media.list('reading-shelf'))
  const [editing, setEditing] = useState<string | 'new'>()
  const [picker, setPicker] = useState(false)
  const [section, setSection] = useState('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('manual')
  const rows = entries ?? []
  const filtered = useMemo(() => rows.filter(row => {
    const query = search.trim().toLowerCase()
    return (!query || [row.title, row.data.author, row.data.alternativeTitle].some(value => value.toLowerCase().includes(query))) &&
      (section === 'all' || displayStatus(row) === section)
  }).sort((a, b) => sort === 'alphabetical' ? a.title.localeCompare(b.title) :
    sort === 'recent' ? b.createdAt.localeCompare(a.createdAt) : a.data.order - b.data.order), [rows, section, search, sort])
  const requested = params.get('item')
  const editId = editing ?? (requested && rows.some(row => row.id === requested) ? requested : undefined)
  const selected = editId && editId !== 'new' ? rows.find(row => row.id === editId) : undefined
  const closeEditor = () => { setEditing(undefined); if (requested) setParams({}, { replace: true }) }
  const counts = { unread: rows.filter(row => displayStatus(row) === "Haven't read").length,
    completed: rows.filter(row => displayStatus(row) === 'Completed').length, dropped: rows.filter(row => displayStatus(row) === 'Dropped').length }
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-neutral-600">{rows.length} books · {counts.unread} haven't read · {counts.completed} completed · {counts.dropped} dropped</p>
      <div className="flex flex-wrap gap-2"><button className={primaryButton} type="button" onClick={() => setEditing('new')}><Plus size={16} />Add book</button><button className={button} type="button" onClick={() => setPicker(true)}><Shuffle size={16} />Pick for me</button><OpenTrashButton /></div>
    </div>
    <div className="flex flex-wrap items-end gap-3"><div className="relative min-w-48 flex-1"><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-neutral-500" /><input className={input + ' pl-9'} aria-label="Search books" placeholder="Search titles or authors" value={search} onChange={event => setSearch(event.target.value)} /></div>
      <select className={input + ' w-auto'} aria-label="Sort books" value={sort} onChange={event => setSort(event.target.value)}><option value="manual">Shelf order</option><option value="recent">Recently added</option><option value="alphabetical">Alphabetical</option></select></div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Reading status">{[['all', 'All'], ["Haven't read", "Haven't read"], ['Completed', 'Completed'], ['Dropped', 'Dropped']].map(([value, label]) => <button key={value} type="button" aria-pressed={section === value} className={button + (section === value ? ' border-neutral-950 bg-neutral-950 text-white hover:bg-neutral-800' : '')} onClick={() => setSection(value)}>{label}</button>)}</div>
    {!entries ? <p role="status" className="text-sm">Loading books…</p> : filtered.length ? <section aria-label="Bookshelf" className="overflow-hidden rounded-2xl border border-neutral-200 bg-[#faf9f6] px-4 pt-8 shadow-sm sm:px-8">
      <div className="overflow-x-auto pb-6"><ul className="flex min-w-max items-end justify-center gap-[3px] px-2 pt-3" aria-label="Books">{filtered.map(entry => <ShelfBook key={entry.id} entry={entry} index={rows.findIndex(row => row.id === entry.id)} active={editId === entry.id} open={() => setEditing(entry.id)} />)}</ul></div>
      <div aria-hidden="true" className="h-4 rounded-t-sm bg-gradient-to-b from-[#b9aa8d] to-[#8b785c] shadow-[0_-5px_12px_rgba(0,0,0,.1),0_12px_20px_rgba(0,0,0,.16)]" />
    </section> : <div className="flex min-h-52 flex-col items-center justify-center gap-2 rounded-2xl border border-neutral-200 bg-[#faf9f6] text-center"><BookOpen size={28} className="text-neutral-500" /><p className="font-medium">{rows.length ? 'No books match this view.' : 'Your shelf is empty.'}</p><p className="text-sm text-neutral-500">{rows.length ? 'Try a different search or status.' : 'Add a book to start your shelf.'}</p></div>}
    <p className="text-center text-xs text-neutral-500">Select a book to edit its details, mark it read, and rate it.</p>
    {editId && (editId === 'new' || selected) && <Editor key={editId} moduleId="reading-shelf" row={selected} order={rows.length} close={closeEditor} />}
    {picker && <Picker moduleId="reading-shelf" entries={rows} close={() => setPicker(false)} />}
  </div>
}
