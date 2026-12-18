import { useState, type ReactNode } from 'react'
import type { Area, BentoData, Point } from './bentoData'

const format = (value: number) => value.toLocaleString()
const card = 'relative min-w-0 overflow-hidden rounded-[28px] border border-neutral-200 bg-white p-5 text-neutral-950 shadow-sm sm:p-6'
const muted = 'text-neutral-500'
const mono = 'font-mono tabular-nums tracking-[-0.04em]'
const colors = { green: '#12b863', cyan: '#22D3EE', blue: '#3c2cff', yellow: '#FFB800', pink: '#FF3DA5' }
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function Trend({ value, className = '' }: { value: number | null; className?: string }) {
  return <span className={'inline-flex items-center gap-[3px] text-xs font-semibold tracking-[-0.02em] ' +
    (value === null ? 'text-neutral-500 ' : value < 0 ? 'text-rose-600 ' : 'text-emerald-600 ') + className}>
    {value === null ? '—' : <><svg viewBox="0 0 12 12" className={'size-[11px] ' + (value < 0 ? 'rotate-180' : '')} aria-hidden="true"><path d="M6 10.5V1.5M2 5.5l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>{Math.abs(value)}%</>}
  </span>
}

function smooth(points: [number, number][]) {
  if (points.length < 2) return ''
  const get = (index: number) => points[Math.max(0, Math.min(points.length - 1, index))]
  let path = `M${points[0][0]},${points[0][1]}`
  for (let index = 0; index < points.length - 1; index++) {
    const a = get(index - 1), b = get(index), c = get(index + 1), d = get(index + 2)
    const k = 0.18
    path += `C${b[0] + (c[0] - a[0]) * k},${b[1] + (c[1] - a[1]) * k} ${c[0] - (d[0] - b[0]) * k},${c[1] - (d[1] - b[1]) * k} ${c[0]},${c[1]}`
  }
  return path
}

function TrendChart({ series }: { series: Point[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const width = 380, height = 160
  const highest = Math.max(1, ...series.map(point => point.value))
  const points = series.map((point, index): [number, number] => [14 + index * (width - 54) / Math.max(1, series.length - 1), 130 - (point.value / highest) * 94])
  const active = hover === null ? null : points[hover]
  return <div className="relative min-h-[150px] flex-1 overflow-hidden rounded-[18px] border border-neutral-200 bg-neutral-50/80">
    <div className={'pointer-events-none absolute left-3 top-2.5 text-[11px] ' + muted}>Last 30 days</div>
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-full min-h-[150px] w-full" role="img" aria-label="Checklist completions over the last 30 days">
      <defs><linearGradient id="lancer-bento-line"><stop stopColor={colors.green} /><stop offset="1" stopColor="#46d385" /></linearGradient><linearGradient id="lancer-bento-area" x2="0" y2="1"><stop stopColor={colors.green} stopOpacity="0.18" /><stop offset="1" stopColor={colors.green} stopOpacity="0" /></linearGradient></defs>
      {[1, 2, 3].map(index => <line key={index} x1="0" x2={width} y1={index * 38} y2={index * 38} stroke="#e5e5e5" />)}
      {points.length > 1 && <><path d={`${smooth(points)}L${points.at(-1)![0]},${height}L${points[0][0]},${height}Z`} fill="url(#lancer-bento-area)" /><path d={smooth(points)} fill="none" stroke="url(#lancer-bento-line)" strokeWidth="2.5" strokeLinecap="round" /></>}
      {points.length > 0 && <circle cx={points.at(-1)![0]} cy={points.at(-1)![1]} r="4.5" fill={colors.green} stroke="white" strokeWidth="2" />}
      {active && <><line x1={active[0]} x2={active[0]} y1="0" y2={height} stroke="#a3a3a3" /><circle cx={active[0]} cy={active[1]} r="4.5" fill={colors.green} stroke="white" strokeWidth="2" /><text x={Math.min(active[0] + 8, 285)} y="25" fill="#171717" fontSize="11">{series[hover!].label}: {series[hover!].value}</text></>}
      <rect width={width} height={height} fill="transparent" onPointerMove={event => { const rect = event.currentTarget.getBoundingClientRect(); setHover(Math.min(series.length - 1, Math.max(0, Math.round(((event.clientX - rect.left) / rect.width) * (series.length - 1))))) }} onPointerLeave={() => setHover(null)} />
    </svg>
  </div>
}

function WaveChart({ data }: { data: BentoData['activity'] }) {
  const [hover, setHover] = useState<number | null>(null)
  const width = 520, height = 160, center = height / 2
  const maximum = Math.max(1, ...data.taskHours, ...data.workoutHours, ...data.previousTasks, ...data.previousWorkouts)
  const path = (values: number[], direction: number) => smooth(values.map((value, index): [number, number] => [24 + index * (width - 48) / 24, center + direction * (4 + value / maximum * 62)]))
  const x = hover === null ? 0 : 24 + hover * (width - 48) / 24
  return <div className="relative min-h-[150px] flex-1 overflow-hidden rounded-[18px] border border-neutral-200 bg-neutral-50/80">
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-full min-h-[150px] w-full" role="img" aria-label="Tasks and workouts completed by hour in the last seven days">
      <defs><linearGradient id="lancer-task-wave"><stop stopColor={colors.cyan} /><stop offset="1" stopColor={colors.blue} /></linearGradient><linearGradient id="lancer-workout-wave"><stop stopColor={colors.yellow} /><stop offset="1" stopColor={colors.pink} /></linearGradient></defs>
      {[10, 28, 46, 64, 96, 114, 132, 150].map(y => <g key={y} stroke="#a3a3a3"><line x1="8" x2="14" y1={y} y2={y} /><line x1={width - 14} x2={width - 8} y1={y} y2={y} /></g>)}
      <line x1="24" x2={width - 24} y1={center} y2={center} stroke="#e5e5e5" />
      <path d={path(data.previousTasks, -1)} fill="none" stroke="url(#lancer-task-wave)" strokeWidth="1.6" opacity="0.35" />
      <path d={path(data.previousWorkouts, 1)} fill="none" stroke="url(#lancer-workout-wave)" strokeWidth="1.6" opacity="0.35" />
      <path d={path(data.taskHours, -1)} fill="none" stroke="url(#lancer-task-wave)" strokeWidth="2.5" />
      <path d={path(data.workoutHours, 1)} fill="none" stroke="url(#lancer-workout-wave)" strokeWidth="2.5" />
      {hover !== null && <><line x1={x} x2={x} y1="4" y2={height - 4} stroke="#a3a3a3" /><text x={Math.min(x + 8, 350)} y="25" fill="#171717" fontSize="11">{String(hover).padStart(2, '0')}:00 · {data.taskHours[hover]} tasks, {data.workoutHours[hover]} workouts</text></>}
      <rect width={width} height={height} fill="transparent" onPointerMove={event => { const rect = event.currentTarget.getBoundingClientRect(); setHover(Math.min(24, Math.max(0, Math.round(((event.clientX - rect.left) / rect.width) * 24)))) }} onPointerLeave={() => setHover(null)} />
    </svg>
  </div>
}

type Tile = { name: string; group: Area; value: number; x: number; y: number; width: number; height: number }
function tiles(areas: Area[], period: number) {
  const items = areas.flatMap(group => group.items.map(item => ({ name: item.name, group, value: item.values[period] })))
    .filter(item => item.value > 0).sort((a, b) => b.value - a.value)
  const output: Tile[] = []
  let x = 0, y = 0, width = 700, height = 320
  let remaining = items.reduce((sum, item) => sum + item.value, 0)
  for (let index = 0; index < items.length; index++) {
    const item = items[index], last = index === items.length - 1
    if (width >= height) {
      const tileWidth = last ? width : width * item.value / remaining
      output.push({ ...item, x, y, width: tileWidth, height }); x += tileWidth; width -= tileWidth
    } else {
      const tileHeight = last ? height : height * item.value / remaining
      output.push({ ...item, x, y, width, height: tileHeight }); y += tileHeight; height -= tileHeight
    }
    remaining -= item.value
  }
  return output
}
function Treemap({ areas, period }: { areas: Area[]; period: number }) {
  const entries = tiles(areas, period)
  const total = entries.reduce((sum, item) => sum + item.value, 0)
  if (!entries.length) return <div className="mt-1.5 flex h-[300px] items-center justify-center rounded-[14px] bg-neutral-50 text-sm text-neutral-500 sm:h-[340px]">No items added in this period.</div>
  return <svg viewBox="0 0 700 320" preserveAspectRatio="none" className="mt-1.5 h-[300px] w-full sm:h-[340px]" role="img" aria-label="Saved items by Lancer area">
    {entries.map(item => {
      const width = Math.max(0, item.width - 6), height = Math.max(0, item.height - 6)
      const showValue = width > 65 && height > 50
      const showName = width > 95 && height > 78
      return <g key={item.name}>
        <title>{item.group.name} · {item.name}: {format(item.value)} ({Math.round(item.value / total * 100)}%)</title>
        <rect x={item.x} y={item.y} width={width} height={height} rx="14" fill={item.group.color} />
        {showName && <text x={item.x + 12} y={item.y + 20} fill={item.group.ink === 'light' ? '#fff' : '#171717'} fontSize="11" fontWeight="600">{item.name.length > Math.floor(width / 7) ? item.name.slice(0, Math.floor(width / 7) - 1) + '…' : item.name}</text>}
        {showValue && <text x={item.x + 12} y={item.y + height - 16} fill={item.group.ink === 'light' ? '#fff' : '#171717'} fontSize="27" fontFamily="monospace">{format(item.value)}</text>}
      </g>
    })}
  </svg>
}

function Radar({ values, year }: { values: number[]; year: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const center = 160, radius = 119, highest = Math.max(1, ...values)
  const point = (index: number, multiplier: number): [number, number] => {
    const angle = -Math.PI / 2 + index / 12 * Math.PI * 2
    return [center + Math.cos(angle) * radius * multiplier, center + Math.sin(angle) * radius * multiplier]
  }
  const shape = values.map((value, index) => point(index, 0.2 + value / highest * 0.8))
  const line = shape.map((point, index) => `${index ? 'L' : 'M'}${point[0]},${point[1]}`).join('') + 'Z'
  return <svg viewBox="0 0 320 320" className="mx-auto mt-1.5 block aspect-square w-full max-w-[420px]" role="img" aria-label={`Task and workout completions by month in ${year}`}>
    {[0.33, 0.66, 1].map(size => <circle key={size} cx={center} cy={center} r={radius * size} fill="none" stroke="#e5e5e5" />)}
    {months.map((month, index) => { const inner = point(index, 0.2), outer = point(index, 1), label = point(index, 1.16)
      return <g key={month}><line x1={inner[0]} y1={inner[1]} x2={outer[0]} y2={outer[1]} stroke="#e5e5e5" /><text x={label[0]} y={label[1]} textAnchor="middle" dominantBaseline="central" fill="#737373" fontSize="11">{month}</text></g>
    })}
    <path d={line} fill="none" stroke={colors.green} strokeWidth="2.5" strokeLinejoin="round" />
    <circle cx={center} cy={center} r={radius * 0.2} fill="white" stroke="#e5e5e5" />
    <path d="M160 150l8 5v10l-8 5-8-5v-10z M160 150v20 M152 155l16 10 M168 155l-16 10" fill="none" stroke="#737373" strokeWidth="1.4" />
    {hover !== null && <><circle cx={shape[hover][0]} cy={shape[hover][1]} r="4.5" fill={colors.green} stroke="white" strokeWidth="2" /><text x="160" y="28" textAnchor="middle" fill="#171717" fontSize="11">{months[hover]} {year} · {values[hover]} completions</text></>}
    {shape.map((point, index) => <circle key={index} cx={point[0]} cy={point[1]} r="10" fill="transparent" onPointerEnter={() => setHover(index)} onPointerLeave={() => setHover(null)}><title>{months[index]} {year}: {values[index]} completions</title></circle>)}
  </svg>
}

function LabeledMetric({ label, value, delta, note }: { label: string; value: number; delta: number | null; note: ReactNode }) {
  return <div className="shrink-0"><div className={'text-[13px] tracking-[-0.01em] ' + muted}>{label}</div>
    <div className={'mt-2.5 whitespace-nowrap text-[38px] font-medium leading-none sm:text-[44px] ' + mono}>{format(value)}<Trend value={delta} className="ml-2.5 align-[6px] font-sans" /></div>
    <div className="mt-2 text-[13px] tracking-[-0.01em] text-neutral-500">{note}</div>
  </div>
}

export function AnalyticsBento({ data }: { data: BentoData }) {
  const [period, setPeriod] = useState(0)
  const [year, setYear] = useState(0)
  const selectedYear = data.years[year]
  const annualTotal = selectedYear.values.reduce((sum, value) => sum + value, 0)
  const monthsElapsed = year === 0 ? data.monthsElapsed : 12
  return <div className="w-full text-neutral-950">
    <div className="grid grid-cols-12 gap-4">
      <section className={card + ' col-span-12 flex flex-col lg:col-span-5'} aria-label="Checklist completions">
        <div className="flex flex-1 flex-col gap-5 sm:flex-row"><LabeledMetric label="Checklist completions" value={data.completions.value} delta={data.completions.delta} note="Compared with previous 30 days" /><TrendChart series={data.completions.series} /></div>
      </section>
      <section className={card + ' col-span-12 flex flex-col lg:col-span-7'} aria-label="Completed activity">
        <div className="flex flex-1 flex-col gap-5 sm:flex-row"><div><LabeledMetric label="Completed activity" value={data.activity.value} delta={data.activity.delta} note="Tasks and workouts · last 7 days" />
          <div className="mt-3.5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs tracking-[-0.01em] text-neutral-500"><span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-3.5 rounded-sm bg-gradient-to-r from-cyan-400 to-[#3c2cff]" />Tasks</span><span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-3.5 rounded-sm bg-gradient-to-r from-amber-400 to-pink-500" />Workouts</span><span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-3.5 rounded-sm bg-neutral-400" />Prior week</span></div>
        </div><WaveChart data={data.activity} /></div>
      </section>
      <section className={card + ' col-span-12 lg:col-span-7'} aria-label="Saved items by area">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center"><h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em]">Saved items by area</h2><div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs tracking-[-0.01em] text-neutral-500">{data.areas.map(area => <span key={area.id} className="inline-flex items-center gap-1.5"><svg width="8" height="8" aria-hidden="true"><rect width="8" height="8" rx="2" fill={area.color} /></svg>{area.name}</span>)}</div></div>
        <div className="my-[18px] grid grid-cols-3 gap-1.5 sm:gap-3">{data.periods.map((entry, index) => <button key={entry.label} type="button" aria-pressed={period === index} onClick={() => setPeriod(index)} className="-m-2.5 rounded-[14px] p-2.5 text-left outline-none transition-colors hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-950"><div className="flex items-center gap-1.5 text-[13px] font-semibold tracking-[-0.01em]"><i className={'size-1.5 rounded-full ' + (period === index ? 'bg-emerald-500' : 'bg-neutral-400')} />{entry.label}</div><div className={'mt-1.5 text-xl font-medium leading-none sm:text-[28px] ' + mono}>{format(entry.total)}<Trend value={entry.delta} className="ml-1.5 hidden align-[4px] font-sans sm:inline-flex" /></div><div className="mt-1.5 hidden text-xs tracking-[-0.01em] text-neutral-500 sm:block">{entry.compare}</div></button>)}</div>
        <Treemap areas={data.areas} period={period} />
        <table className="mt-[18px] w-full border-collapse text-sm"><thead><tr>{['Module', 'Weekly', 'Monthly', 'Yearly'].map((heading, index) => <th key={heading} className={'pb-2 text-xs font-medium tracking-[-0.01em] text-neutral-500 ' + (index ? 'text-right' : 'text-left')}>{heading}</th>)}</tr></thead><tbody>{data.areaRows.map(row => <tr key={row.name} className="border-t border-neutral-200"><td className="py-[11px] text-left tracking-[-0.01em] text-neutral-500">{row.name}</td>{row.values.map((value, index) => <td key={index} className={'py-[11px] text-right ' + mono}>{format(value)}</td>)}</tr>)}</tbody></table>
      </section>
      <section className={card + ' col-span-12 lg:col-span-5'} aria-label="Monthly completions">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center"><h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em]">Monthly completions</h2><div role="tablist" aria-label="Year" className="inline-grid h-[30px] auto-cols-fr grid-flow-col rounded-[10px] bg-neutral-100 p-[2px]">{data.years.map((entry, index) => <button key={entry.label} role="tab" type="button" aria-selected={year === index} onClick={() => setYear(index)} className={'rounded-[8px] px-3 text-xs font-medium tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-neutral-950 ' + (year === index ? 'bg-white text-neutral-950 shadow-sm ring-1 ring-neutral-200' : 'text-neutral-500')}>{entry.label}</button>)}</div></div>
        <Radar values={selectedYear.values} year={selectedYear.label} />
        <div className="mt-2 grid grid-cols-2 gap-3"><div><div className="text-[13px] text-neutral-500">Monthly avg</div><div className={'mt-1.5 text-[26px] font-medium leading-none sm:text-[30px] ' + mono}>{format(Math.round(annualTotal / monthsElapsed))}</div><div className="mt-1.5 text-xs text-neutral-500">Tasks + workouts</div></div><div><div className="text-[13px] text-neutral-500">Year total</div><div className={'mt-1.5 text-[26px] font-medium leading-none sm:text-[30px] ' + mono}>{format(annualTotal)}</div><div className="mt-1.5 text-xs text-neutral-500">{year === 0 && <Trend value={data.yearDelta} className="mr-1.5" />}{year === 0 ? 'vs same dates last year' : 'Completed this year'}</div></div></div>
        <div className="mt-3.5">{[{ label: 'Checklist tasks', value: selectedYear.tasks }, { label: 'Workout sessions', value: selectedYear.workouts }].map(row => <div key={row.label} className="flex justify-between border-t border-neutral-200 py-[11px] text-sm"><span className="tracking-[-0.01em] text-neutral-500">{row.label}</span><span className={mono}>{format(row.value)}</span></div>)}</div>
      </section>
    </div>
    <div className="mt-5 flex justify-end"><a href="https://vasnev.art" target="_blank" rel="noopener noreferrer" className="inline-flex h-[34px] items-center gap-[9px] rounded-[17px] border border-black/10 bg-white px-3 text-[13px] font-medium tracking-[-0.02em] text-neutral-950 shadow-sm transition hover:border-[#3c2cff] active:scale-[.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3c2cff]"><span className="grid grid-cols-5 gap-[2px]" aria-hidden="true">{Array.from({ length: 15 }, (_, index) => <i key={index} className={'size-[3px] rounded-full ' + ([0, 4, 6, 8, 12].includes(index) ? 'bg-[#3c2cff]' : 'bg-neutral-300')} />)}</span><span><span className="text-neutral-500">by</span> vasnev.art</span></a></div>
  </div>
}
