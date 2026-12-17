import { useRef, useState, type PointerEvent } from 'react'
import {
  BookOpen, Check, ChevronDown, ChevronRight, Circle, FileText, Flag, ListChecks, Maximize,
  Minus, Plus, RotateCcw, Target, TriangleAlert,
} from 'lucide-react'
import { button, input } from '../../app/ui'
import { Field } from '../checklist/controls'
import { byOrder, isRequired, levels, statuses, type Edge, type RoadNode } from './model'

const icons = { Goal: Target, Milestone: Flag, Topic: BookOpen, Task: ListChecks, Resource: FileText, Note: FileText }
const width = 216
const height = 106
const xGap = 34
const yGap = 50
const padding = 24

export type ViewProps = {
  nodes: RoadNode[]; edges: Edge[]; rootId: string
  open: (node: RoadNode) => void; complete: (node: RoadNode) => void
}

function prerequisiteMap({ nodes, edges, rootId }: ViewProps) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const warnings = new Map<string, RoadNode[]>()
  for (const edge of edges) {
    const from = byId.get(edge.data.from)
    if (!from || from.id === rootId || from.data.status === 'Completed' || !isRequired(from)) continue
    const unfinished = warnings.get(edge.data.to) ?? []
    unfinished.push(from)
    warnings.set(edge.data.to, unfinished)
  }
  return warnings
}

function place(props: ViewProps) {
  const depth = levels(props.nodes, props.edges, props.rootId)
  const rows = new Map<number, RoadNode[]>()
  for (const node of props.nodes) {
    const level = depth.get(node.id)!
    const row = rows.get(level) ?? []
    row.push(node)
    rows.set(level, row)
  }
  const columns = Math.max(1, ...[...rows.values()].map(row => row.length))
  const count = Math.max(0, ...rows.keys()) + 1
  const contentWidth = columns * width + (columns - 1) * xGap
  const position = new Map<string, { x: number; y: number; level: number }>()
  for (const [level, row] of rows) {
    const rowWidth = row.length * width + (row.length - 1) * xGap
    for (const [index, node] of row.sort(byOrder).entries()) {
      position.set(node.id, {
        x: padding + (contentWidth - rowWidth) / 2 + index * (width + xGap),
        y: padding + level * (height + yGap),
        level,
      })
    }
  }
  return { position, width: contentWidth + padding * 2, height: count * height + (count - 1) * yGap + padding * 2 }
}

function NodeStatus({ node, missing }: { node: RoadNode; missing: RoadNode[] }) {
  return <span className="flex flex-wrap items-center gap-x-2 text-xs">
    <span>{node.data.status}</span>
    {node.data.optional && <span className="text-neutral-600">Optional</span>}
    {missing.length > 0 && <span className="inline-flex items-center gap-1 text-neutral-700"
      title={'Unfinished required prerequisites: ' + missing.map(item => item.title).join(', ')}>
      <TriangleAlert size={13} aria-hidden="true" /> Prerequisites pending
    </span>}
  </span>
}

export function VisualRoadmap(props: ViewProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; x: number; y: number; left: number; top: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [panning, setPanning] = useState(false)
  const graph = place(props)
  const warnings = prerequisiteMap(props)

  function fit() {
    const element = viewport.current
    if (!element) return
    setZoom(Math.min(1, element.clientWidth / graph.width, element.clientHeight / graph.height))
    element.scrollTo(0, 0)
  }
  function reset() {
    setZoom(1)
    viewport.current?.scrollTo(0, 0)
  }
  function pan(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest('button, a, input'))) return
    drag.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY,
      left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setPanning(true)
  }
  function stopPan(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = null
    setPanning(false)
  }

  return <section aria-label="Visual roadmap" className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-center gap-2" aria-label="Zoom controls" role="group">
      <button className={button} aria-label="Zoom out" title="Zoom out" disabled={zoom <= 0.25}
        onClick={() => setZoom(value => Math.max(0.25, value / 1.25))}><Minus size={16} /></button>
      <output className="min-w-12 text-center text-sm" aria-label="Zoom level">{Math.round(zoom * 100)}%</output>
      <button className={button} aria-label="Zoom in" title="Zoom in" disabled={zoom >= 2}
        onClick={() => setZoom(value => Math.min(2, value * 1.25))}><Plus size={16} /></button>
      <button className={button} onClick={reset}><RotateCcw size={15} /> Reset zoom</button>
      <button className={button} onClick={fit}><Maximize size={15} /> Fit to view</button>
    </div>
    <div ref={viewport} tabIndex={0} aria-label="Scrollable roadmap canvas"
      className={'h-[60dvh] min-h-72 overflow-auto rounded-lg border border-neutral-300 bg-neutral-50 ' +
        (panning ? 'cursor-grabbing select-none' : 'cursor-grab')}
      onPointerDown={pan} onPointerUp={stopPan} onPointerCancel={stopPan} onLostPointerCapture={stopPan}
      onPointerMove={event => {
        const current = drag.current
        if (!current || current.pointer !== event.pointerId) return
        event.currentTarget.scrollLeft = current.left - (event.clientX - current.x)
        event.currentTarget.scrollTop = current.top - (event.clientY - current.y)
      }}>
      <svg width={graph.width * zoom} height={graph.height * zoom} viewBox={`0 0 ${graph.width} ${graph.height}`}
        className="mx-auto block max-w-none">
        {props.edges.map(edge => {
          const from = graph.position.get(edge.data.from)!
          const to = graph.position.get(edge.data.to)!
          const x = from.x + width / 2
          const y = from.y + height
          const endX = to.x + width / 2
          const endY = to.y - 5
          const mid = (y + endY) / 2
          const route = to.level - from.level > 1
            ? `M ${x} ${y} V ${y + 16} H ${graph.width - 10} V ${endY - 16} H ${endX} V ${endY}`
            : `M ${x} ${y} C ${x} ${mid}, ${endX} ${mid}, ${endX} ${endY}`
          return <g key={edge.id} aria-hidden="true">
            <path d={route} className="fill-none stroke-neutral-500 stroke-[1.5]" />
            <path d={`M ${endX - 4} ${endY - 4} L ${endX} ${endY + 1} L ${endX + 4} ${endY - 4}`}
              className="fill-none stroke-neutral-600 stroke-[1.5]" />
          </g>
        })}
        {props.nodes.map(node => {
          const { x, y } = graph.position.get(node.id)!
          const Icon = icons[node.data.type]
          return <foreignObject key={node.id} x={x} y={y} width={width} height={height} data-node={node.id}>
            <div className="grid h-full grid-cols-[1fr_auto] gap-1 rounded-lg border border-neutral-400 bg-white px-2 py-2 text-black">
              <button type="button" aria-label={'Edit ' + node.title} onClick={() => props.open(node)}
                className="min-w-0 cursor-pointer rounded px-1 text-left hover:bg-neutral-100">
                <span className="flex items-center gap-1 text-xs text-neutral-600"><Icon size={13} />{node.data.type}</span>
                <span className="line-clamp-2 break-words text-sm font-semibold">{node.title}</span>
                <NodeStatus node={node} missing={warnings.get(node.id) ?? []} />
              </button>
              <button className="self-start rounded border border-neutral-300 p-1 hover:bg-neutral-100"
                aria-label={(node.data.status === 'Completed' ? 'Reopen ' : 'Complete ') + node.title} onClick={() => props.complete(node)}>
                {node.data.status === 'Completed' ? <Check size={14} /> : <Circle size={14} />}
              </button>
            </div>
          </foreignObject>
        })}
      </svg>
    </div>
  </section>
}

export function ListRoadmap(props: ViewProps) {
  const { nodes, edges, rootId, complete, open } = props
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const warnings = prerequisiteMap(props)
  const depth = levels(nodes, edges, rootId)
  const parent = new Map<string, string>()
  for (const { data } of edges) {
    const previous = parent.get(data.to)
    if (!previous || depth.get(data.from)! > depth.get(previous)!) parent.set(data.to, data.from)
  }
  const children = new Map<string, RoadNode[]>()
  for (const node of [...nodes].sort((a, b) => depth.get(a.id)! - depth.get(b.id)! || byOrder(a, b))) {
    const id = parent.get(node.id) ?? ''
    const list = children.get(id) ?? []
    list.push(node)
    children.set(id, list)
  }
  const query = search.trim().toLowerCase()
  const filtered = !!(query || status)
  const shown = new Set<string>()
  if (filtered) {
    for (const node of nodes) {
      if (status && status !== node.data.status) continue
      if (!(node.title + ' ' + node.data.description + ' ' + node.data.tags.join(' ')).toLowerCase().includes(query)) continue
      let id: string | undefined = node.id
      while (id && !shown.has(id)) {
        shown.add(id)
        id = parent.get(id)
      }
    }
  }
  // Flatten the visible tree to keep deep roadmaps usable on small screens.
  const stack = [...(children.get('') ?? [])].reverse()
  const rows = []
  while (stack.length) {
    const node = stack.pop()!
    if (filtered && !shown.has(node.id)) continue
    rows.push(node)
    if (filtered || !collapsed.has(node.id)) stack.push(...[...(children.get(node.id) ?? [])].reverse())
  }
  const indentation = ['pl-0', 'pl-2', 'pl-4', 'pl-6', 'pl-8', 'pl-10', 'pl-12']
  return <section aria-label="Roadmap list" className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2">
      <Field label="Search nodes"><input className={input} type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
      <Field label="Node status"><select className={input} value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">All statuses</option>{statuses.map(item => <option key={item}>{item}</option>)}
      </select></Field>
    </div>
    {rows.length === 0 && <p className="text-sm text-neutral-600">No matching nodes.</p>}
    <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
      {rows.map(node => {
        const branch = (children.get(node.id)?.length ?? 0) > 0
        const folded = collapsed.has(node.id) && !filtered
        const Icon = icons[node.data.type]
        return <li key={node.id} className={'flex items-center gap-2 py-2 ' + indentation[Math.min(depth.get(node.id)!, indentation.length - 1)]}>
          {branch && !filtered ? <button type="button" aria-label={(folded ? 'Expand ' : 'Collapse ') + node.title}
            className="rounded p-1 hover:bg-neutral-100" aria-expanded={!folded} onClick={() => setCollapsed(previous => {
              const next = new Set(previous)
              if (next.has(node.id)) next.delete(node.id)
              else next.add(node.id)
              return next
            })}>{folded ? <ChevronRight size={16} /> : <ChevronDown size={16} />}</button> : <span className="w-6 shrink-0" />}
          <input type="checkbox" aria-label={(node.data.status === 'Completed' ? 'Reopen ' : 'Complete ') + node.title}
            checked={node.data.status === 'Completed'} onChange={() => complete(node)} />
          <button className="min-w-0 flex-1 rounded px-2 py-1 text-left hover:bg-neutral-100" onClick={() => open(node)}>
            <span className="flex items-center gap-1 text-sm"><Icon size={15} className="shrink-0" /> <span className="break-words">{node.title}</span></span>
            <NodeStatus node={node} missing={warnings.get(node.id) ?? []} />
          </button>
        </li>
      })}
    </ul>
  </section>
}

