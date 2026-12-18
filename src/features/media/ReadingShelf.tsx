import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router'
import { BookOpen, Plus, Search, Shuffle } from 'lucide-react'
import { button, input, primaryButton } from '../../app/ui'
import { db } from '../../data/db'
import { OpenTrashButton } from '../Trash'
import { Bookshelf, type BookshelfBook } from './Bookshelf'
import { Editor, Picker } from './MediaLibrary'
import { displayStatus } from './model'
import { media } from './service'

const cloth = [
  { color: '#5b6248', thickness: 38 }, { color: '#2f3a4a', thickness: 34 },
  { color: '#b5452f', thickness: 28 }, { color: '#e3d7b8', thickness: 52 },
  { color: '#1f4e79', thickness: 48 }, { color: '#3b3b3b', thickness: 36 },
  { color: '#d9a93f', thickness: 30 }, { color: '#3f6b4f', thickness: 42 },
  { color: '#8a8174', thickness: 32 }, { color: '#7a3b2e', thickness: 46 },
] as const

export default function ReadingShelf() {
  const [params, setParams] = useSearchParams()
  const entries = useLiveQuery(() => media.list('reading-shelf'))
  const attachments = useLiveQuery(() => db.attachments.where('moduleId').equals('reading-shelf').toArray())
  const [covers, setCovers] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<string | 'new'>()
  const [openId, setOpenId] = useState<string | null>(null)
  const editTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [picker, setPicker] = useState(false)
  const [section, setSection] = useState('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('manual')
  useEffect(() => {
    const next: Record<string, string> = {}
    for (const file of attachments ?? []) if (!file.deletedAt && file.mime.startsWith('image/')) next[file.id] = URL.createObjectURL(file.blob)
    setCovers(next)
    return () => { Object.values(next).forEach(url => URL.revokeObjectURL(url)) }
  }, [attachments])
  useEffect(() => () => { if (editTimer.current) clearTimeout(editTimer.current) }, [])
  const rows = entries ?? []
  const filtered = useMemo(() => rows.filter(row => {
    const query = search.trim().toLowerCase()
    return (!query || [row.title, row.data.author, row.data.alternativeTitle].some(value => value.toLowerCase().includes(query))) &&
      (section === 'all' || displayStatus(row) === section)
  }).sort((a, b) => sort === 'alphabetical' ? a.title.localeCompare(b.title) :
    sort === 'recent' ? b.createdAt.localeCompare(a.createdAt) : a.data.order - b.data.order), [rows, section, search, sort])
  const books: BookshelfBook[] = filtered.map(row => {
    const palette = cloth[rows.findIndex(entry => entry.id === row.id) % cloth.length]
    return { id: row.id, title: row.title, author: row.data.author || undefined,
      color: row.data.spineColor || palette.color, thickness: palette.thickness, coverImage: covers[row.data.coverId] }
  })
  const requested = params.get('item')
  const editId = editing ?? (requested && rows.some(row => row.id === requested) ? requested : undefined)
  const selected = editId && editId !== 'new' ? rows.find(row => row.id === editId) : undefined
  const closeEditor = () => { setEditing(undefined); if (requested) setParams({}, { replace: true }) }
  const chosen = rows.find(row => row.id === openId)
  const counts = { unread: rows.filter(row => displayStatus(row) === "Haven't read").length,
    completed: rows.filter(row => displayStatus(row) === 'Completed').length, dropped: rows.filter(row => displayStatus(row) === 'Dropped').length }
  function chooseBook(id: string | null) {
    if (editTimer.current) clearTimeout(editTimer.current)
    setOpenId(id)
    if (id) editTimer.current = setTimeout(() => { setEditing(id); editTimer.current = null }, 800)
  }
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-neutral-600">{rows.length} books · {counts.unread} haven't read · {counts.completed} completed · {counts.dropped} dropped</p>
      <div className="flex flex-wrap gap-2"><button className={primaryButton} type="button" onClick={() => setEditing('new')}><Plus size={16} />Add book</button><button className={button} type="button" onClick={() => setPicker(true)}><Shuffle size={16} />Pick for me</button><OpenTrashButton /></div>
    </div>
    <div className="flex flex-col gap-3 sm:flex-row"><div className="relative min-w-0 flex-1"><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-neutral-500" /><input className={input + ' pl-9'} aria-label="Search books" placeholder="Search titles or authors" value={search} onChange={event => setSearch(event.target.value)} /></div>
      <select className={input + ' w-full sm:w-44'} aria-label="Sort books" value={sort} onChange={event => setSort(event.target.value)}><option value="manual">Shelf order</option><option value="recent">Recently added</option><option value="alphabetical">Alphabetical</option></select></div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Reading status">{[['all', 'All'], ["Haven't read", "Haven't read"], ['Completed', 'Completed'], ['Dropped', 'Dropped']].map(([value, label]) => <button key={value} type="button" aria-pressed={section === value} className={'inline-flex min-h-10 items-center justify-center rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ' + (section === value ? 'border-neutral-950 bg-neutral-950 text-white hover:bg-neutral-800' : 'border-neutral-200 bg-white text-neutral-950 hover:bg-neutral-100')} onClick={() => { setSection(value); setOpenId(null) }}>{label}</button>)}</div>
    {!entries ? <p role="status" className="text-sm">Loading books…</p> : filtered.length ? <section aria-label="Bookshelf" className="overflow-hidden rounded-2xl border border-neutral-200 bg-[#f5f5f3] px-3 py-5 text-neutral-950 shadow-sm sm:px-6">
      <Bookshelf books={books} value={openId} onValueChange={chooseBook} height={300} sound className="mx-auto max-w-6xl" />
      <div className="mt-1 flex min-h-10 flex-wrap items-center justify-center gap-3 text-sm text-neutral-600">{chosen ? <><span>{chosen.title}{chosen.data.author && ` · ${chosen.data.author}`} · {displayStatus(chosen)}{chosen.data.rating !== null && ` · ${'★'.repeat(chosen.data.rating)}`}</span><button className={button} onClick={() => setEditing(chosen.id)}>Edit book</button></> : 'Click a book to pull it out.'}</div>
    </section> : <div className="flex min-h-52 flex-col items-center justify-center gap-2 rounded-2xl border border-neutral-200 bg-[#faf9f6] text-center"><BookOpen size={28} className="text-neutral-500" /><p className="font-medium">{rows.length ? 'No books match this view.' : 'Your shelf is empty.'}</p><p className="text-sm text-neutral-500">{rows.length ? 'Try a different search or status.' : 'Add a book to start your shelf.'}</p></div>}
    <p className="text-center text-xs text-neutral-500">Select a book to see it open, then edit its details, mark it read, and rate it.</p>
    {editId && (editId === 'new' || selected) && <Editor key={editId} moduleId="reading-shelf" row={selected} order={rows.length} close={closeEditor} defaultSpineColor={selected ? cloth[rows.findIndex(row => row.id === selected.id) % cloth.length].color : cloth[rows.length % cloth.length].color} />}
    {picker && <Picker moduleId="reading-shelf" entries={rows} close={() => setPicker(false)} />}
  </div>
}
