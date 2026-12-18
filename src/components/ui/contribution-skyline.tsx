import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, Grid3X3 } from 'lucide-react'

export type ContributionDay = { date: string; count: number }
type Cell = ContributionDay & { week: number; weekday: number; level: number }
const colors = ['#e8eee9', '#a9d9b2', '#67bd83', '#299765', '#126b4b']
const oneDay = 86_400_000
const dateKey = (time: number) => new Date(time).toISOString().slice(0, 10)
const keyTime = (key: string) => Date.parse(key + 'T00:00:00Z')
const clamp = (value: number) => Math.max(0, Math.min(1, value))

function prepare(data: ContributionDay[], endDate: string) {
  const counts = new Map<string, number>()
  for (const row of data) if (/^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.count) && row.count > 0)
    counts.set(row.date, (counts.get(row.date) ?? 0) + row.count)
  const end = keyTime(endDate)
  const first = end - 364 * oneDay
  const start = first - ((new Date(first).getUTCDay() + 6) % 7) * oneDay
  const cells: Cell[] = []
  for (let time = start, index = 0; time <= end; time += oneDay, index++) {
    const date = dateKey(time)
    cells.push({ date, count: counts.get(date) ?? 0, week: Math.floor(index / 7), weekday: index % 7, level: 0 })
  }
  const active = cells.map(cell => cell.count).filter(Boolean).sort((a, b) => a - b)
  const busy = active[Math.floor((active.length - 1) * .95)] ?? 1
  for (const cell of cells) cell.level = cell.count ? Math.min(4, Math.max(1, Math.ceil(cell.count / busy * 4))) : 0
  let run = 0, longest = 0
  for (const cell of cells) { run = cell.count ? run + 1 : 0; longest = Math.max(longest, run) }
  let cursor = cells.length - 1
  if (cursor >= 0 && !cells[cursor].count) cursor--
  let current = 0
  while (cursor >= 0 && cells[cursor].count) { current++; cursor-- }
  const busiest = cells.reduce<Cell | null>((best, cell) => !best || cell.count > best.count ? cell : best, null)
  return { cells, weeks: Math.ceil(cells.length / 7), total: cells.reduce((sum, cell) => sum + cell.count, 0), busiest, longest, current }
}

function polygon(ctx: CanvasRenderingContext2D, points: [number, number][], fill: string) {
  ctx.beginPath()
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

export default function ContributionSkyline({ data, endDate }: { data: ContributionDay[]; endDate: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const centers = useRef<{ x: number; y: number }[]>([])
  const progress = useRef(0)
  const frame = useRef(0)
  const drawRef = useRef<() => void>(() => {})
  const selectedRef = useRef<number | null>(null)
  const orbit = useRef(0)
  const [view, setView] = useState<'2d' | '3d'>('2d')
  const [selected, setSelected] = useState<number | null>(null)
  const drag = useRef<{ x: number; orbit: number } | null>(null)
  const model = useMemo(() => prepare(data, endDate), [data, endDate])
  useEffect(() => { selectedRef.current = selected; drawRef.current() }, [selected])
  function setOrbit(value: number) { orbit.current = value; drawRef.current() }

  useEffect(() => {
    const element = canvas.current, wrapper = stage.current
    const ctx = element?.getContext('2d')
    if (!element || !wrapper || !ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let width = 0, height = 0
    function draw() {
      if (!ctx || !element) return
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      if (element.width !== Math.round(width * ratio) || element.height !== Math.round(height * ratio)) {
        element.width = Math.round(width * ratio); element.height = Math.round(height * ratio)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const morph = progress.current
      const angle = morph * (Math.PI / 4 + orbit.current)
      const elevation = Math.PI / 2 - morph * .96
      const cs = Math.cos(angle), sn = Math.sin(angle), se = Math.sin(elevation), ce = Math.cos(elevation)
      const point = (x: number, y: number, z = 0): [number, number] => [x * cs - y * sn, (x * sn + y * cs) * se - z * ce]
      const bounds = [[0, 0, 0], [model.weeks, 0, 0], [0, 7, 0], [model.weeks, 7, 0], [0, 0, 8], [model.weeks, 7, 8]]
        .map(([x, y, z]) => point(x, y, z))
      const xs = bounds.map(value => value[0]), ys = bounds.map(value => value[1])
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
      const scale = Math.min((width - 28) / (maxX - minX + 1), (height - 24) / (maxY - minY + 1))
      const left = (width - (maxX - minX) * scale) / 2 - minX * scale
      const top = (height - (maxY - minY) * scale) / 2 - minY * scale
      const screen = (x: number, y: number, z = 0): [number, number] => { const [px, py] = point(x, y, z); return [left + px * scale, top + py * scale] }
      const maxCount = Math.max(1, model.busiest?.count ?? 1)
      const centerList: { x: number; y: number }[] = []
      for (let index = 0; index < model.cells.length; index++) {
        const cell = model.cells[index]
        const x = cell.week + .08, y = cell.weekday + .08, size = .78
        const wave = clamp((morph - cell.week / Math.max(1, model.weeks - 1) * .38) / .62)
        const rise = cell.count ? (.22 + Math.pow(cell.count / maxCount, .8) * 7.2) * wave : 0
        const a = screen(x, y, rise), b = screen(x + size, y, rise), c = screen(x + size, y + size, rise), d = screen(x, y + size, rise)
        const baseB = screen(x + size, y), baseC = screen(x + size, y + size), baseD = screen(x, y + size)
        if (rise > .03) {
          polygon(ctx, [b, c, baseC, baseB], '#176847')
          polygon(ctx, [d, c, baseC, baseD], '#238357')
        }
        polygon(ctx, [a, b, c, d], colors[cell.level])
        if (selectedRef.current === index) { ctx.strokeStyle = '#143d2e'; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.lineTo(...d); ctx.closePath(); ctx.stroke() }
        centerList.push({ x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2 })
      }
      centers.current = centerList
    }
    drawRef.current = draw
    const observer = new ResizeObserver(() => { width = wrapper.clientWidth; height = wrapper.clientHeight; draw() })
    observer.observe(wrapper)
    width = wrapper.clientWidth; height = wrapper.clientHeight; draw()
    const target = view === '3d' ? 1 : 0
    if (reduced.matches || Math.abs(progress.current - target) < .001) { progress.current = target; draw() }
    else {
      const start = performance.now(), from = progress.current
      const tick = (now: number) => {
        const t = clamp((now - start) / 750)
        progress.current = from + (target - from) * (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
        draw()
        if (t < 1) frame.current = requestAnimationFrame(tick)
      }
      frame.current = requestAnimationFrame(tick)
    }
    return () => { observer.disconnect(); cancelAnimationFrame(frame.current) }
  }, [model, view])

  function selectAt(x: number, y: number) {
    const wrapper = stage.current
    if (!wrapper) return
    const rect = wrapper.getBoundingClientRect()
    const localX = x - rect.left, localY = y - rect.top
    let nearest = -1, distance = Infinity
    centers.current.forEach((point, index) => { const next = (point.x - localX) ** 2 + (point.y - localY) ** 2; if (next < distance) { distance = next; nearest = index } })
    setSelected(distance < 250 && nearest >= 0 ? nearest : null)
  }
  const chosen = selected === null ? null : model.cells[selected]
  const monthFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' })
  const months = model.cells.filter(cell => cell.date.endsWith('-01')).map(cell => ({ date: cell.date, label: monthFormatter.format(keyTime(cell.date)) }))
  return <section className="overflow-hidden rounded-2xl border border-emerald-900/15 bg-white p-4 shadow-sm sm:p-6" aria-label="Checklist contribution skyline">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-xl font-semibold tracking-tight text-emerald-950">Checklist skyline</h2><p className="text-sm text-slate-600">{model.total} tasks completed in the last year</p></div>
      <div className="flex rounded-xl border border-emerald-900/15 bg-emerald-50 p-1" role="group" aria-label="Chart view">
        <button type="button" onClick={() => setView('2d')} aria-label="Flat heat map" aria-pressed={view === '2d'} className={'rounded-lg p-2 focus-visible:outline-2 focus-visible:outline-emerald-700 ' + (view === '2d' ? 'bg-emerald-800 text-white' : 'text-emerald-900')}><Grid3X3 size={17} /></button>
        <button type="button" onClick={() => setView('3d')} aria-label="3D skyline" aria-pressed={view === '3d'} className={'rounded-lg p-2 focus-visible:outline-2 focus-visible:outline-emerald-700 ' + (view === '3d' ? 'bg-emerald-800 text-white' : 'text-emerald-900')}><Box size={17} /></button>
      </div>
    </div>
    <div ref={stage} className="h-56 w-full overflow-hidden rounded-xl bg-emerald-50/50 sm:h-64">
      <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Checklist activity for the past year, ${model.total} completed tasks`}
        className="h-full w-full touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        onPointerMove={event => { if (drag.current && view === '3d') setOrbit(clamp((drag.current.orbit + (event.clientX - drag.current.x) / 420 + .6) / 1.2) * 1.2 - .6); else selectAt(event.clientX, event.clientY) }}
        onPointerDown={event => { if (view === '3d') drag.current = { x: event.clientX, orbit: orbit.current } }} onPointerUp={() => { drag.current = null }}
        onPointerLeave={() => { drag.current = null; setSelected(null) }} onClick={event => selectAt(event.clientX, event.clientY)} onDoubleClick={() => setOrbit(0)}
        onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return; event.preventDefault(); setSelected(index => Math.max(0, Math.min(model.cells.length - 1, (index ?? model.cells.length - 1) + (event.key === 'ArrowLeft' ? -7 : event.key === 'ArrowRight' ? 7 : event.key === 'ArrowUp' ? -1 : 1)))) }} />
    </div>
    <div className="mt-2 flex justify-between text-[11px] text-slate-500" aria-hidden="true">{months.map(month => <span key={month.date}>{month.label}</span>)}</div>
    <div className="mt-4 grid gap-3 border-t border-emerald-900/10 pt-4 text-sm sm:grid-cols-4">
      <div><span className="block text-slate-500">Year total</span><strong className="text-xl text-emerald-900">{model.total}</strong></div>
      <div><span className="block text-slate-500">Busiest day</span><strong className="text-xl text-emerald-900">{model.busiest?.count ?? 0}</strong></div>
      <div><span className="block text-slate-500">Longest streak</span><strong className="text-xl text-emerald-900">{model.longest} days</strong></div>
      <div><span className="block text-slate-500">Current streak</span><strong className="text-xl text-emerald-900">{model.current} days</strong></div>
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"><span aria-live="polite">{chosen ? `${chosen.count} completed on ${chosen.date}` : view === '3d' ? 'Drag to orbit · double-click to reset' : 'Hover or use arrow keys to inspect a day'}</span><span className="flex items-center gap-1">Less{colors.map((_, index) => <span key={index} className={['size-3 rounded-sm', ['bg-[#e8eee9]', 'bg-[#a9d9b2]', 'bg-[#67bd83]', 'bg-[#299765]', 'bg-[#126b4b]'][index]].join(' ')} />)}More</span></div>
  </section>
}
