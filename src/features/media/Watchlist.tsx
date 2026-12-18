import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { animate, useReducedMotion, type AnimationPlaybackControls } from 'motion/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Pencil, Plus, Search, Shuffle, Star } from 'lucide-react'
import { button, input, Modal, primaryButton, TrashButton } from '../../app/ui'
import { db, errorMessage } from '../../data/db'
import { library } from '../../data/library'
import { OpenTrashButton } from '../Trash'
import { Editor } from './MediaLibrary'
import { displayStatus, watchStatuses, type MediaEntry } from './model'
import { media } from './service'

const posterColors = [
  'from-slate-700 via-slate-900 to-black', 'from-stone-500 via-stone-700 to-stone-950',
  'from-zinc-500 via-zinc-800 to-black', 'from-neutral-600 via-neutral-800 to-black',
  'from-gray-500 via-gray-800 to-black',
]

function Poster({ row, cover, index, selected, select, buttonRef }: { row: MediaEntry; cover?: string; index: number; selected: boolean; select: () => void; buttonRef: (element: HTMLButtonElement | null) => void }) {
  return <button type="button" onClick={select} aria-pressed={selected} aria-label={`Select ${row.title}`}
    ref={buttonRef}
    className={'group relative flex w-40 shrink-0 flex-col text-left outline-none transition-transform duration-200 ease-out focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-neutral-950 sm:w-48 ' + (selected ? 'z-10 scale-105' : 'scale-90')}>
    <span className={'relative block aspect-[2/3] w-full overflow-hidden rounded-xl border bg-gradient-to-br transition-all duration-300 ' + posterColors[index % posterColors.length] + (selected ? ' border-white ring-4 ring-white shadow-[0_14px_30px_rgba(0,0,0,0.25)]' : ' border-neutral-200 shadow-sm')}>
      {cover ? <img src={cover} alt="" draggable={false} className="h-full w-full select-none object-cover" /> : <span className="flex h-full select-none flex-col justify-between p-4 text-white"><span className="text-[10px] font-semibold uppercase tracking-[0.24em] text-white/65">Lancer collection</span><span className="break-words font-serif text-xl font-semibold leading-tight sm:text-2xl">{row.title}</span><span className="text-[10px] uppercase tracking-[0.18em] text-white/65">{row.data.type}</span></span>}
      {displayStatus(row) === 'Completed' && <span className="absolute right-2 top-2 rounded-full bg-white/95 p-1.5 text-neutral-950 shadow" title="Completed"><Check size={14} aria-hidden="true" /></span>}
    </span>
    <span className="sr-only">{row.title}</span>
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
  const [spinning, setSpinning] = useState(false)
  const reduceMotion = useReducedMotion()
  const spinTimer = useRef<number | undefined>(undefined)
  const wheelTimer = useRef<number | undefined>(undefined)
  const wheelTarget = useRef<number | null>(null)
  const scrollAnimation = useRef<AnimationPlaybackControls | null>(null)
  const drag = useRef<{ pointerId: number; startX: number; scrollLeft: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const gallery = useRef<HTMLDivElement>(null)
  const posterRefs = useRef<Record<string, HTMLButtonElement | null>>({})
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
  useEffect(() => () => { window.clearTimeout(spinTimer.current); window.clearTimeout(wheelTimer.current); scrollAnimation.current?.stop() }, [])
  useEffect(() => {
    if (!filtered.length || selectedId) return
    const frame = window.requestAnimationFrame(() => selectPoster(filtered[Math.floor(filtered.length / 2)].id, 'auto'))
    return () => window.cancelAnimationFrame(frame)
  }, [filtered, selectedId])
  function selectPoster(id: string, behavior: ScrollBehavior = 'smooth') {
    wheelTarget.current = null
    setSelectedId(id)
    const frame = gallery.current
    const poster = posterRefs.current[id]
    if (frame && poster) {
      const target = poster.offsetLeft - frame.offsetLeft - (frame.clientWidth - poster.clientWidth) / 2
      scrollAnimation.current?.stop()
      if (reduceMotion) frame.scrollLeft = target
      else scrollAnimation.current = animate(frame.scrollLeft, target, {
        duration: behavior === 'auto' ? 0.065 : 0.48, ease: [0.22, 1, 0.36, 1],
        onUpdate: value => { frame.scrollLeft = value },
      })
    }
  }
  function centeredPoster(frame: HTMLDivElement) {
    const center = frame.getBoundingClientRect().left + frame.clientWidth / 2
    return filtered.reduce<MediaEntry | undefined>((best, row) => {
      const current = posterRefs.current[row.id]
      const previous = best && posterRefs.current[best.id]
      if (!current) return best
      const distance = Math.abs(current.getBoundingClientRect().left + current.clientWidth / 2 - center)
      const bestDistance = previous ? Math.abs(previous.getBoundingClientRect().left + previous.clientWidth / 2 - center) : Infinity
      return distance < bestDistance ? row : best
    }, undefined)
  }
  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || spinning) return
    scrollAnimation.current?.stop()
    window.clearTimeout(wheelTimer.current)
    wheelTarget.current = null
    drag.current = { pointerId: event.pointerId, startX: event.clientX, scrollLeft: event.currentTarget.scrollLeft, moved: false }
  }
  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = drag.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    const distance = event.clientX - gesture.startX
    if (Math.abs(distance) > 4 && !gesture.moved) {
      gesture.moved = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    if (gesture.moved) {
      event.currentTarget.scrollLeft = gesture.scrollLeft - distance
      const nearest = centeredPoster(event.currentTarget)
      if (nearest) setSelectedId(nearest.id)
    }
  }
  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = drag.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    drag.current = null
    if (!gesture.moved) return
    suppressClick.current = true
    window.setTimeout(() => { suppressClick.current = false }, 0)
    const frame = event.currentTarget
    const nearest = centeredPoster(frame)
    if (nearest) selectPoster(nearest.id)
  }
  function wheelGallery(event: ReactWheelEvent<HTMLDivElement>) {
    if (spinning) return
    const frame = event.currentTarget
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    const target = Math.max(0, Math.min(frame.scrollWidth - frame.clientWidth, (wheelTarget.current ?? frame.scrollLeft) + delta))
    if (target === (wheelTarget.current ?? frame.scrollLeft)) return
    event.preventDefault()
    scrollAnimation.current?.stop()
    window.clearTimeout(wheelTimer.current)
    wheelTarget.current = target
    if (reduceMotion) {
      frame.scrollLeft = target
      const nearest = centeredPoster(frame)
      if (nearest) setSelectedId(nearest.id)
    } else scrollAnimation.current = animate(frame.scrollLeft, target, {
      duration: 0.34, ease: [0.16, 1, 0.3, 1],
      onUpdate: value => {
        frame.scrollLeft = value
        const nearest = centeredPoster(frame)
        if (nearest) setSelectedId(nearest.id)
      },
    })
    wheelTimer.current = window.setTimeout(() => {
      const final = centeredPoster(frame)
      if (final) selectPoster(final.id)
    }, 360)
  }
  function move(direction: number) {
    if (!selected || spinning) return
    const next = filtered.findIndex(row => row.id === selected.id) + direction
    if (next >= 0 && next < filtered.length) selectPoster(filtered[next].id)
  }
  function pickForMe() {
    const candidates = filtered.filter(row => displayStatus(row) === "Haven't watched")
    if (!candidates.length || spinning) return
    const winner = candidates[Math.floor(Math.random() * candidates.length)]
    if (reduceMotion) { selectPoster(winner.id); return }
    if (filtered.length === 1) { selectPoster(winner.id); return }
    setSpinning(true)
    const start = filtered.findIndex(row => row.id === selected?.id)
    const winnerIndex = filtered.findIndex(row => row.id === winner.id)
    const base = Math.min(28, Math.max(16, filtered.length * 2))
    const path: number[] = []
    let index = start
    let direction = start === filtered.length - 1 ? -1 : 1
    do {
      if (index + direction < 0 || index + direction >= filtered.length) direction *= -1
      index += direction
      path.push(index)
    } while (path.length < base || index !== winnerIndex)
    let step = 0
    function tick() {
      const row = filtered[path[step]]
      selectPoster(row.id, 'auto')
      step += 1
      if (step === path.length) { setSpinning(false); return }
      spinTimer.current = window.setTimeout(tick, step < path.length - 7 ? 70 : 70 + (step - (path.length - 7)) * 38)
    }
    tick()
  }
  const requested = params.get('item')
  const editId = editing ?? (requested && rows.some(row => row.id === requested) ? requested : undefined)
  const editRow = editId && editId !== 'new' ? rows.find(row => row.id === editId) : undefined
  const closeEditor = () => { setEditing(undefined); if (requested) setParams({}, { replace: true }) }

  async function update(task: () => Promise<unknown>) {
    setBusy(true); setError('')
    try { await task() } catch (cause) { setError(errorMessage(cause)) } finally { setBusy(false) }
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center gap-3"><button className={primaryButton + ' min-w-32'} onClick={() => setEditing('new')}><Plus size={16} />Add title</button><div className="relative min-w-52 max-w-lg flex-1"><Search className="pointer-events-none absolute left-3 top-3 text-neutral-500" size={17} aria-hidden="true" /><input className={input + ' pl-10'} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search watchlist…" aria-label="Search watchlist" /></div><button className={button} onClick={pickForMe} disabled={spinning || !filtered.some(row => displayStatus(row) === "Haven't watched")}><Shuffle size={16} /><span>{spinning ? 'Picking…' : 'Pick for me'}</span></button><OpenTrashButton /></div>
    <div className="flex flex-wrap gap-2 border-b border-neutral-200 pb-3" role="group" aria-label="Watch status">{[['all', 'All'], ...watchStatuses.map(status => [status, status])].map(([value, label]) => <button key={value} type="button" aria-pressed={section === value} onClick={() => setSection(value)} className={'min-h-10 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ' + (section === value ? 'bg-neutral-100 text-neutral-950' : 'text-neutral-600 hover:bg-neutral-50')}>{label}</button>)}</div>

    {!entries ? <p role="status">Loading watchlist…</p> : filtered.length ? <>
      <section aria-label="Poster carousel" className="relative py-3 sm:py-5">
        <div className="flex items-center justify-center gap-4"><button className={button} onClick={() => move(-1)} disabled={spinning || !selected || filtered.indexOf(selected) === 0} aria-label="Previous title"><ChevronLeft size={18} /></button><span className="flex flex-col items-center text-neutral-950"><span className="text-[11px] font-semibold uppercase tracking-[0.18em]">Selected</span><ChevronDown size={25} fill="currentColor" aria-hidden="true" /></span><button className={button} onClick={() => move(1)} disabled={spinning || !selected || filtered.indexOf(selected) === filtered.length - 1} aria-label="Next title"><ChevronRight size={18} /></button></div>
        <div ref={gallery} onWheel={wheelGallery} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onClickCapture={event => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false } }} className="flex min-h-72 cursor-grab touch-pan-y items-center gap-1 overflow-x-auto px-[calc(50%-5rem)] pb-8 pt-6 active:cursor-grabbing sm:min-h-96 sm:gap-3 sm:px-[calc(50%-6rem)]" aria-label="Drag, scroll, or select a title">
          {filtered.map((row, index) => <Poster key={row.id} row={row} cover={covers[row.data.coverId]} index={index} selected={selected?.id === row.id} select={() => { if (!spinning) selectPoster(row.id) }} buttonRef={element => { posterRefs.current[row.id] = element }} />)}
        </div>
      </section>
      {selected && <section aria-label={`${selected.title} details`} className="rounded-2xl border border-neutral-200 bg-white px-5 py-4 shadow-sm sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0"><h2 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">{selected.title}</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span className="rounded-full bg-neutral-100 px-3 py-1 text-neutral-700">{selected.data.type}</span><span className="rounded-full bg-neutral-100 px-3 py-1 text-neutral-700">{displayStatus(selected)}</span>{selected.data.releaseYear && <span className="text-neutral-500">{selected.data.releaseYear}</span>}</div>
          </div>
          <div className="flex items-center gap-3"><span className="text-2xl tracking-wider text-neutral-950" aria-label={selected.data.rating === null ? 'Not rated' : `${selected.data.rating} out of 5 stars`}>{selected.data.rating === null ? '☆☆☆☆☆' : '★'.repeat(selected.data.rating) + '☆'.repeat(5 - selected.data.rating)}</span></div>
          <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setEditing(selected.id)}><Pencil size={16} />Edit</button><button className={button} onClick={() => setRatingOpen(true)}><Star size={16} />Rate</button><button className={primaryButton} disabled={busy} onClick={() => void update(() => media.status(selected.id, displayStatus(selected) === 'Completed' ? "Haven't watched" : 'Completed'))}><Check size={16} />{displayStatus(selected) === 'Completed' ? 'Mark unwatched' : 'Mark completed'}</button><TrashButton className={button} label={`Trash ${selected.title}`} disabled={busy} onClick={() => { if (window.confirm(`Move ${selected.title} to Trash?`)) void update(() => library.setTrashed('record', selected.id, true)) }} /></div>
        </div>
        <div className="mt-3">
          {selected.data.description && <p className="max-w-2xl text-sm leading-relaxed text-neutral-600">{selected.data.description}</p>}
          {selected.data.sourceUrls[0] && <a className="mt-4 inline-block text-sm font-medium underline underline-offset-4" href={selected.data.sourceUrls[0]} target="_blank" rel="noopener noreferrer">Open source</a>}
        </div>
      </section>}
    </> : <div className="rounded-3xl border border-dashed border-neutral-300 bg-white px-6 py-16 text-center"><h2 className="text-lg font-semibold">{rows.length ? 'No titles match' : 'Your watchlist starts here'}</h2><p className="mt-2 text-sm text-neutral-600">{rows.length ? 'Try another search or status.' : 'Add a movie, show, or anime to begin your collection.'}</p>{!rows.length && <button className={primaryButton + ' mt-5'} onClick={() => setEditing('new')}><Plus size={16} />Add your first title</button>}</div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {editId && <Editor key={editId} moduleId="watchlist" row={editRow} order={rows.length} close={closeEditor} />}
    {ratingOpen && selected && <Modal title={`Rate ${selected.title}`} close={() => setRatingOpen(false)}><p className="mb-4 text-sm text-neutral-600">Choose your rating for this title.</p><div className="flex flex-wrap gap-2" role="group" aria-label="Rating">{[1, 2, 3, 4, 5].map(value => <button key={value} type="button" disabled={busy} aria-label={`${value} star${value === 1 ? '' : 's'}`} aria-pressed={selected.data.rating === value} className="rounded-xl border border-neutral-200 p-2 text-3xl text-amber-500 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-neutral-950" onClick={() => void update(async () => { await media.rating(selected.id, value); setRatingOpen(false) })}>{selected.data.rating !== null && value <= selected.data.rating ? '★' : '☆'}</button>)}</div><button className={button + ' mt-5'} disabled={busy || selected.data.rating === null} onClick={() => void update(async () => { await media.rating(selected.id, null); setRatingOpen(false) })}>Clear rating</button></Modal>}
  </div>
}
