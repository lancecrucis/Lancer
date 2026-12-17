import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useSearchParams } from 'react-router'
import { ArrowLeft, Download, Plus, Redo2, Star, Trash2, Undo2 } from 'lucide-react'
import { button, input, Modal } from '../../app/ui'
import { downloadBlob, library } from '../../data/library'
import { itemPath, learningItems } from '../knowledge/model'
import { OpenTrashButton } from '../Trash'
import { Feedback, Field, useAction } from '../checklist/controls'
import { RoadForm, NewNode, NodeEditor } from './Editors'
import { isRequired, progress, visibleGraph, type RoadGraph, type RoadNode } from './model'
import { roadmaps, type RoadAction } from './service'
import { ListRoadmap, VisualRoadmap } from './Views'

export function Roadmaps() {
  const [params, setParams] = useSearchParams()
  const id = params.get('roadmap')
  const [create, setCreate] = useState(false)
  const [filter, setFilter] = useState('Active')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [tag, setTag] = useState('')
  const action = useAction()
  const roads = useLiveQuery(() => roadmaps.list())
  const graph = useLiveQuery(async () => id ? await roadmaps.read(id) ?? null : null, [id])

  function open(roadmapId: string, node?: string) {
    setParams(node ? { roadmap: roadmapId, node } : { roadmap: roadmapId }, { replace: true })
  }

  if (id) return <div className="space-y-4">
    <button className={button} onClick={() => setParams({}, { replace: true })}><ArrowLeft size={16} /> All roadmaps</button>
    {graph?.road.id === id ? <Workspace key={id} graph={graph} selected={params.get('node')}
      select={node => open(id, node)} openRoad={open} leave={() => setParams({}, { replace: true })} />
      : graph === null ? <p>This roadmap is unavailable. It may be in Trash.</p> : <p role="status">Loading roadmap…</p>}
  </div>

  const categories = [...new Set(roads?.map(road => road.data.category).filter(Boolean))].sort()
  const tags = [...new Set(roads?.flatMap(road => road.data.tags))].sort()
  const query = search.trim().toLowerCase()
  const rows = roads?.filter(road =>
    (filter === 'Archived' ? road.data.archived : !road.data.archived && (filter !== 'Favorites' || road.data.favorite)) &&
    (!category || road.data.category === category) && (!tag || road.data.tags.includes(tag)) &&
    [road.title, road.data.description, road.data.category, ...road.data.tags].join(' ').toLowerCase().includes(query),
  ).sort((a, b) => Number(b.data.favorite) - Number(a.data.favorite) || b.data.updatedAt.localeCompare(a.data.updatedAt))

  return <div className="space-y-4">
    <div className="flex flex-wrap items-end gap-2">
      <button className={button} onClick={() => setCreate(true)}><Plus size={16} /> Create Roadmap</button>
      <label className={button + ' cursor-pointer focus-within:outline'}>
        Import JSON
        <input type="file" accept=".json,application/json" aria-label="Import roadmap JSON" className="sr-only" disabled={action.busy}
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void action.run(async () => open(await roadmaps.importRoad(file)))
          }} />
      </label>
      <OpenTrashButton />
    </div>
    <Feedback error={action.error} />
    <div className="grid gap-2 sm:grid-cols-3">
      <Field label="Search roadmaps"><input type="search" className={input} value={search} onChange={event => setSearch(event.target.value)} /></Field>
      <Field label="Category"><select className={input} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">All categories</option>{categories.map(value => <option key={value}>{value}</option>)}
      </select></Field>
      <Field label="Tag"><select className={input} value={tag} onChange={event => setTag(event.target.value)}>
        <option value="">All tags</option>{tags.map(value => <option key={value}>{value}</option>)}
      </select></Field>
    </div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Roadmap filters">
      {['Active', 'Favorites', 'Archived'].map(value => <button key={value} className={button + ' aria-pressed:bg-neutral-200'}
        aria-pressed={value === filter} onClick={() => setFilter(value)}>{value}</button>)}
    </div>
    {!rows ? <p role="status">Loading roadmaps…</p> : rows.length ? <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
      {rows.map(road => <li key={road.id} className="flex items-center gap-3 py-3">
        <button className="min-w-0 flex-1 text-left hover:underline" onClick={() => open(road.id)}>
          <span className="break-words font-semibold">{road.title}</span>
          {road.data.description && <span className="block line-clamp-2 text-sm text-neutral-600">{road.data.description}</span>}
          {(road.data.category || road.data.target) && <span className="block text-xs text-neutral-600">
            {[road.data.category, road.data.target].filter(Boolean).join(' · ')}
          </span>}
        </button>
        <button className={button + ' aria-pressed:bg-neutral-200'} disabled={action.busy}
          aria-label={(road.data.favorite ? 'Unfavorite ' : 'Favorite ') + road.title} aria-pressed={road.data.favorite}
          onClick={() => void action.run(() => roadmaps.editRoad(road.id, { favorite: !road.data.favorite }))}><Star size={16} /></button>
      </li>)}
    </ul> : <p className="text-sm text-neutral-600">No matching roadmaps.</p>}
    {create && <RoadForm close={() => setCreate(false)} save={async (title, fields) => open(await roadmaps.create(title, fields))} />}
  </div>
}

function Workspace({ graph, selected, select, openRoad, leave }: {
  graph: RoadGraph; selected: string | null; select: (node?: string) => void
  openRoad: (id: string) => void; leave: () => void
}) {
  const [view, setView] = useState<'Visual' | 'List'>('Visual')
  const [edit, setEdit] = useState(false)
  const [trash, setTrash] = useState(false)
  const [add, setAdd] = useState<{ parent: string; sibling: boolean }>()
  const [completion, setCompletion] = useState<{ node: RoadNode; missing: string[] }>()
  const [history, setHistory] = useState<{ undo: RoadAction[]; redo: RoadAction[] }>({ undo: [], redo: [] })
  const [saved, setSaved] = useState(false)
  const action = useAction()
  const { road } = graph
  const { nodes, edges } = visibleGraph(graph)
  const selectedNode = graph.nodes.find(node => node.id === selected && !node.deletedAt)
  const archived = graph.nodes.filter(node => !node.deletedAt && node.data.archived)
  const stats = progress(graph)

  function run(job: () => Promise<unknown>) {
    return action.run(async () => {
      await job()
      setSaved(true)
    })
  }

  function commit(job: () => Promise<RoadAction>) {
    return run(async () => {
      const entry = await job()
      if (!entry.changes.length) return
      setHistory(previous => ({ undo: [...previous.undo.slice(-39), entry], redo: [] }))
    })
  }

  function replay(undo: boolean) {
    const entry = (undo ? history.undo : history.redo).at(-1)
    if (!entry) return
    void run(async () => {
      await roadmaps.replay(road.id, entry, undo)
      setHistory(previous => undo
        ? { undo: previous.undo.slice(0, -1), redo: [...previous.redo, entry] }
        : { redo: previous.redo.slice(0, -1), undo: [...previous.undo, entry] })
    })
  }

  function complete(node: RoadNode) {
    if (action.busy) return
    if (node.data.status === 'Completed') {
      void commit(() => roadmaps.setStatus(road.id, node.id, 'Not Started'))
      return
    }
    const incoming = new Set(edges.filter(edge => edge.data.to === node.id).map(edge => edge.data.from))
    const missing = nodes.filter(other => incoming.has(other.id) && other.id !== road.data.rootId &&
      isRequired(other) && other.data.status !== 'Completed').map(other => other.title)
    if (missing.length) setCompletion({ node, missing })
    else void commit(() => roadmaps.setStatus(road.id, node.id, 'Completed'))
  }

  function child(parent: string, sibling: boolean) {
    select(undefined)
    setAdd({ parent, sibling })
  }

  const learning = useLiveQuery(() => learningItems.byRoadmap(road.id), [road.id])
  const props = { nodes, edges, rootId: road.data.rootId, complete, open: (node: RoadNode) => select(node.id) }
  return <>
    <div className="space-y-2">
      <h2 className="break-words text-2xl font-semibold">{road.title}</h2>
      {road.data.description && <p className="max-w-prose whitespace-pre-wrap break-words text-sm text-neutral-700">{road.data.description}</p>}
      {(road.data.category || road.data.target || road.data.archived) && <p className="text-sm text-neutral-600">
        {[road.data.category, road.data.target && 'Target ' + road.data.target, road.data.archived && 'Archived'].filter(Boolean).join(' · ')}
      </p>}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <progress aria-label="Roadmap progress" className="h-2 w-36 accent-neutral-900" value={stats.done} max={Math.max(1, stats.total)} />
        <span>{stats.percent}% · {stats.done} completed · {stats.remaining} remaining required</span>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button className={button} disabled={action.busy} onClick={() => setAdd({ parent: road.data.rootId, sibling: false })}><Plus size={16} /> Add Node</button>
      <button className={button} disabled={action.busy || !history.undo.length} onClick={() => replay(true)}><Undo2 size={16} /> Undo</button>
      <button className={button} disabled={action.busy || !history.redo.length} onClick={() => replay(false)}><Redo2 size={16} /> Redo</button>
      <div className="flex gap-1" role="group" aria-label="Roadmap views">
        {(['Visual', 'List'] as const).map(value => <button key={value} className={button + ' aria-pressed:bg-neutral-200'}
          aria-pressed={view === value} onClick={() => setView(value)}>{value} View</button>)}
      </div>
      <span role="status" className="text-xs text-neutral-600">{action.busy ? 'Saving…' : action.error ? 'Operation failed' : saved ? 'Saved' : ''}</span>
    </div>
    <Feedback error={action.error} />
    {view === 'Visual' ? <VisualRoadmap {...props} /> : <ListRoadmap {...props} />}
    {learning && learning.length > 0 && <details className="text-sm">
      <summary className="cursor-pointer">Linked learning items ({learning.length})</summary>
      <ul className="mt-2 space-y-1">
        {learning.map(item => <li key={item.id} className="break-words">
          <Link className="underline" to={itemPath('learning-tracker', item.id)}>{item.title}</Link>
          {item.data.archived && ' (archived)'}
        </li>)}
      </ul>
    </details>}
    {archived.length > 0 && <details className="text-sm">
      <summary className="cursor-pointer">Archived nodes ({archived.length})</summary>
      <ul className="mt-2 space-y-1">{archived.map(node => <li key={node.id}>
        <button className={button} onClick={() => select(node.id)}>{node.title}</button>
      </li>)}</ul>
    </details>}
    <details className="rounded border border-neutral-200 p-3">
      <summary className="cursor-pointer text-sm font-medium">Roadmap actions</summary>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={button} disabled={action.busy} onClick={() => setEdit(true)}>Edit roadmap</button>
        <button className={button} disabled={action.busy} aria-pressed={road.data.favorite}
          onClick={() => void run(() => roadmaps.editRoad(road.id, { favorite: !road.data.favorite }))}>
          <Star size={16} /> {road.data.favorite ? 'Unfavorite' : 'Favorite'}
        </button>
        <button className={button} disabled={action.busy}
          onClick={() => void run(() => roadmaps.editRoad(road.id, { archived: !road.data.archived }))}>{road.data.archived ? 'Unarchive' : 'Archive'}</button>
        <button className={button} disabled={action.busy}
          onClick={() => void run(async () => openRoad(await roadmaps.duplicateRoad(road.id)))}>Duplicate roadmap</button>
        <button className={button} disabled={action.busy} onClick={() => void run(async () => {
          const { blob } = await roadmaps.exportRoad(road.id)
          downloadBlob(blob, 'lancer-roadmap-' + road.title.replace(/[^a-z0-9 -]/gi, '').slice(0, 64) + '.json')
        })}><Download size={16} /> Export JSON</button>
        <button className={button} disabled={action.busy} onClick={() => setTrash(true)}><Trash2 size={16} /> Trash roadmap</button>
      </div>
    </details>
    {edit && <RoadForm road={road} close={() => setEdit(false)} save={(title, fields) => roadmaps.editRoad(road.id, { title, ...fields })} />}
    {add && <NewNode graph={graph} {...add} error={action.error} close={() => setAdd(undefined)}
      save={(id, title, fields) => commit(() => roadmaps.add(road.id, title, fields, id, add.sibling))} />}
    {selectedNode && <NodeEditor key={selectedNode.id} graph={graph} node={selectedNode} close={() => select(undefined)}
      run={run} commit={commit} child={child} error={action.error} busy={action.busy} />}
    {selected && !selectedNode && <p role="status">This node is unavailable. It may be in Trash.</p>}
    {trash && <Modal title="Move roadmap to Trash?" close={() => { if (!action.busy) setTrash(false) }}>
      <p className="mb-3">Move {road.title} to Trash? Its nodes, connections, and files will be kept.</p>
      <Feedback error={action.error} />
      <button className={button} disabled={action.busy} onClick={() => void run(async () => {
        await library.setTrashed('record', road.id, true)
        leave()
      })}>Move roadmap to Trash</button>
    </Modal>}
    {completion && <Modal title="Unfinished prerequisites" close={() => { if (!action.busy) setCompletion(undefined) }}>
      <p className="mb-3">Still unfinished: {completion.missing.join(', ')}.</p>
      <Feedback error={action.error} />
      <button className={button} disabled={action.busy} onClick={() => void commit(() =>
        roadmaps.setStatus(road.id, completion.node.id, 'Completed')).then(ok => { if (ok) setCompletion(undefined) })}>Complete anyway</button>
    </Modal>}
  </>
}

