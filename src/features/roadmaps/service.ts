import { db, type Database, type RecordEntry } from '../../data/db'
import { encodeSnapshot, validateBackup, type Snapshot } from '../../data/backup'
import { createLibrary } from '../../data/library'
import { createChecklist } from '../checklist/service'
import {
  byOrder, emptyNode, emptyRoad, isEdge, isRoadmap, isRoadNode, levels, safeUrl, validateGraph, visibleGraph,
  type Edge, type NodeFields, type RoadGraph, type RoadmapFields, type RoadNode, type Status,
} from './model'

type Change = { before: RecordEntry; after: RecordEntry }
export type RoadAction = { changes: Change[] }
const moduleId = 'roadmaps'
const now = () => new Date().toISOString()

function make(title: string, data: RecordEntry['data'], id: string = crypto.randomUUID()): RecordEntry {
  if (!title.trim()) throw new Error('Enter a title.')
  return { id, title: title.trim(), moduleId, createdAt: now(), deletedAt: null, data }
}
function added(record: RoadNode | Edge): Change {
  const before = isEdge(record)
    ? { ...record, data: { ...record.data, disabled: true } }
    : { ...record, deletedAt: now() }
  return { before, after: record }
}

export function createRoadmaps(database: Database) {
  const { records, attachments } = database
  const checklist = createChecklist(database)
  const shared = createLibrary(database)

  async function read(id: string): Promise<RoadGraph | undefined> {
    const road = await records.get(id)
    if (!road || !isRoadmap(road) || road.deletedAt) return
    const items = await records.where('data.roadmapId').equals(id).toArray()
    return { road, nodes: items.filter(isRoadNode), edges: items.filter(isEdge) }
  }

  async function requiredRoad(id: string) {
    const graph = await read(id)
    if (!graph) throw new Error('This roadmap is unavailable.')
    return graph
  }

  function visibleNode(graph: RoadGraph, id: string, allowArchived = false) {
    const node = graph.nodes.find(node => node.id === id && !node.deletedAt && (allowArchived || !node.data.archived))
    if (!node) throw new Error('This node is unavailable.')
    return node
  }

  function nextOrder(graph: RoadGraph) {
    return graph.nodes.reduce((max, node) => Math.max(max, node.data.order), 0) + 1
  }

  function makeEdge(graph: RoadGraph, from: string, to: string): Edge {
    return make('Connection', { kind: 'roadmap-edge', roadmapId: graph.road.id, from, to, disabled: false }) as Edge
  }

  function makeNode(graph: RoadGraph, title: string, fields: NodeFields): RoadNode {
    const data = {
      ...fields, kind: 'roadmap-node' as const, roadmapId: graph.road.id, order: nextOrder(graph),
      updatedAt: now(), completedAt: fields.status === 'Completed' ? now() : null, taskId: null,
    }
    const record = make(title, data)
    if (!isRoadNode(record)) throw new Error('Check the node details and enter full https:// or http:// resource links.')
    return record
  }

  async function apply(graph: RoadGraph, updates: RecordEntry[]) {
    const combined = new Map<string, RecordEntry>([...graph.nodes, ...graph.edges].map(entry => [entry.id, entry]))
    for (const entry of updates) combined.set(entry.id, entry)
    const values = [...combined.values()]
    const nodes = values.filter(isRoadNode)
    const edges = values.filter(isEdge)
    if (nodes.length + edges.length !== values.length) throw new Error('Check the node and connection details.')
    validateGraph({ road: graph.road, nodes, edges })
    if (updates.length) {
      await records.bulkPut([...updates, { ...graph.road, data: { ...graph.road.data, updatedAt: now() } }])
    }
  }

  function change(id: string, work: (graph: RoadGraph) => Change[] | Promise<Change[]>): Promise<RoadAction> {
    return database.transaction('rw', records, attachments, async () => {
      const graph = await requiredRoad(id)
      const changes = await work(graph)
      await apply(graph, changes.map(entry => entry.after))
      return { changes }
    })
  }

  async function collect(id: string): Promise<Snapshot> {
    return database.transaction('r', records, attachments, async () => {
      const graph = await requiredRoad(id)
      const entries = [graph.road, ...graph.nodes, ...graph.edges]
      const files = await attachments.where('recordId').anyOf(entries.map(entry => entry.id)).toArray()
      return { records: entries, attachments: files, metadata: [] }
    })
  }

  function validatePackage(snapshot: Snapshot) {
    const roots = snapshot.records.filter(isRoadmap)
    const nodes = snapshot.records.filter(isRoadNode)
    const edges = snapshot.records.filter(isEdge)
    if (roots.length !== 1 || snapshot.metadata.length || 1 + nodes.length + edges.length !== snapshot.records.length) {
      throw new Error('This file must contain exactly one roadmap and its nodes and connections.')
    }
    const road = roots[0]
    if (road.deletedAt) throw new Error('The roadmap in this package is in Trash.')
    const parents = new Set([road.id, ...nodes.map(node => node.id)])
    if (snapshot.attachments.some(file => !parents.has(file.recordId))) {
      throw new Error('An attachment does not belong to an exported roadmap or node.')
    }
    validateGraph({ road, nodes, edges })
    return { road, nodes, edges }
  }

  async function copy(snapshot: Snapshot, duplicate: boolean) {
    const { road, nodes, edges } = validatePackage(snapshot)
    const roadmapId = crypto.randomUUID()
    const ids = new Map(nodes.map(node => [node.id, crypto.randomUUID()] as const))
    const entries: RecordEntry[] = [
      { ...road, id: roadmapId, title: road.title + (duplicate ? ' (copy)' : ''),
        createdAt: now(), data: { ...road.data, rootId: ids.get(road.data.rootId)!, updatedAt: now() } },
      ...nodes.map(node => ({
        ...node, id: ids.get(node.id)!, data: { ...node.data, roadmapId, taskId: null },
      })),
      ...edges.map(edge => ({
        ...edge, id: crypto.randomUUID(), data: {
          ...edge.data, roadmapId, from: ids.get(edge.data.from)!, to: ids.get(edge.data.to)!,
        },
      })),
    ]
    const files = snapshot.attachments.map(file => ({
      ...file, id: crypto.randomUUID(), recordId: file.recordId === road.id ? roadmapId : ids.get(file.recordId)!,
    }))
    await database.transaction('rw', records, attachments, async () => {
      await records.bulkAdd(entries)
      await attachments.bulkAdd(files)
    })
    return roadmapId
  }

  return {
    async list() {
      return (await records.where('[moduleId+data.kind]').equals([moduleId, 'roadmap']).toArray())
        .filter(isRoadmap).filter(road => !road.deletedAt)
    },
    read(id: string) {
      return database.transaction('r', records, () => read(id))
    },
    create(title: string, fields: RoadmapFields = emptyRoad) {
      return database.transaction('rw', records, async () => {
        const id = crypto.randomUUID()
        const root = make(title, {
          ...emptyNode, kind: 'roadmap-node', roadmapId: id, type: 'Goal', order: 0,
          updatedAt: now(), completedAt: null, taskId: null,
        })
        const road = make(title, { ...fields, kind: 'roadmap', rootId: root.id, favorite: false, archived: false, updatedAt: now() }, id)
        if (!isRoadmap(road)) throw new Error('Enter valid roadmap details.')
        await records.bulkAdd([root, road])
        return id
      })
    },
    editRoad(id: string, patch: Partial<RoadmapFields & { title: string; archived: boolean; favorite: boolean }>) {
      return database.transaction('rw', records, async () => {
        const { road } = await requiredRoad(id)
        const { title = road.title, ...data } = patch
        const updated = { ...road, title: title.trim(), data: { ...road.data, ...data, updatedAt: now() } }
        if (!updated.title || !isRoadmap(updated)) throw new Error('Enter a title and valid roadmap details.')
        await records.put(updated)
      })
    },
    add(id: string, title: string, fields: NodeFields, parentId: string, sibling = false) {
      return change(id, graph => {
        const parent = visibleNode(graph, parentId)
        if (sibling && parent.id === graph.road.data.rootId) throw new Error('The root goal has no siblings.')
        const node = makeNode(graph, title, fields)
        const parents = sibling ? visibleGraph(graph).edges.filter(edge => edge.data.to === parent.id).map(edge => edge.data.from) : [parent.id]
        return [added(node), ...parents.map(from => added(makeEdge(graph, from, node.id)))]
      })
    },
    editNode(id: string, nodeId: string, title: string, fields: NodeFields) {
      return change(id, graph => {
        const node = visibleNode(graph, nodeId, true)
        if (!title.trim()) throw new Error('Enter a title.')
        const root = node.id === graph.road.data.rootId
        const next = {
          ...node, title: title.trim(), data: {
            ...node.data, ...fields, type: root ? 'Goal' as const : fields.type, archived: root ? false : fields.archived,
            updatedAt: now(), completedAt: fields.status === 'Completed' ? node.data.completedAt ?? now() : null,
          },
        }
        return [{ before: node, after: next }]
      })
    },
    setStatus(id: string, nodeId: string, status: Status) {
      return change(id, graph => {
        const node = visibleNode(graph, nodeId)
        if (status === node.data.status) return []
        return [{ before: node, after: { ...node, data: {
          ...node.data, status, updatedAt: now(), completedAt: status === 'Completed' ? now() : null,
        } } }]
      })
    },
    duplicateNode(id: string, nodeId: string) {
      return change(id, async graph => {
        const node = visibleNode(graph, nodeId)
        const clone = makeNode(graph, node.title + ' (copy)', { ...node.data, archived: false })
        const parents = node.id === graph.road.data.rootId ? [node.id] :
          visibleGraph(graph).edges.filter(edge => edge.data.to === nodeId).map(edge => edge.data.from)
        const files = await attachments.where('recordId').equals(nodeId).toArray()
        await attachments.bulkAdd(files.map(file => ({
          ...file, id: crypto.randomUUID(), recordId: clone.id, createdAt: now(),
        })))
        return [added(clone), ...parents.map(from => added(makeEdge(graph, from, clone.id)))]
      })
    },
    move(id: string, nodeId: string, direction: -1 | 1) {
      return change(id, graph => {
        const { nodes, edges } = visibleGraph(graph)
        const depths = levels(nodes, edges, graph.road.data.rootId)
        const level = depths.get(nodeId)
        if (level === undefined) throw new Error('This node is unavailable.')
        const row = nodes.filter(node => depths.get(node.id) === level).sort(byOrder)
        const index = row.findIndex(node => node.id === nodeId)
        const neighbor = row[index + direction]
        if (!neighbor) return []
        const node = row[index]
        return [
          { before: node, after: { ...node, data: { ...node.data, order: neighbor.data.order, updatedAt: now() } } },
          { before: neighbor, after: { ...neighbor, data: { ...neighbor.data, order: node.data.order, updatedAt: now() } } },
        ]
      })
    },
    connect(id: string, from: string, to: string) {
      return change(id, graph => {
        visibleNode(graph, from)
        visibleNode(graph, to)
        if (from === to) throw new Error('A node cannot connect to itself.')
        if (to === graph.road.data.rootId) throw new Error('The root goal cannot have prerequisites.')
        const previous = graph.edges.find(({ data }) => data.from === from && data.to === to)
        if (!previous) return [added(makeEdge(graph, from, to))]
        if (!previous.data.disabled) throw new Error('These nodes are already connected.')
        return [{ before: previous, after: { ...previous, data: { ...previous.data, disabled: false } } }]
      })
    },
    disconnect(id: string, edgeId: string) {
      return change(id, graph => {
        const edge = graph.edges.find(edge => edge.id === edgeId && !edge.data.disabled)
        if (!edge) throw new Error('This connection is unavailable.')
        return [{ before: edge, after: { ...edge, data: { ...edge.data, disabled: true } } }]
      })
    },
    trashNode(id: string, nodeId: string) {
      return change(id, async graph => {
        if (nodeId === graph.road.data.rootId) throw new Error('Trash the whole roadmap to remove its root goal.')
        const node = visibleNode(graph, nodeId, true)
        await shared.setTrashed('record', node.id, true)
        return [{ before: node, after: (await records.get(node.id))! }]
      })
    },
    replay(id: string, action: RoadAction, undo: boolean) {
      return database.transaction('rw', records, async () => {
        const graph = await requiredRoad(id)
        const expected = action.changes.map(entry => undo ? entry.after : entry.before)
        const current = await records.bulkGet(expected.map(entry => entry.id))
        if (expected.some((entry, index) => JSON.stringify(entry) !== JSON.stringify(current[index]))) {
          throw new Error('These records changed since this edit. This history step could not be applied.')
        }
        await apply(graph, action.changes.map(entry => undo ? entry.before : entry.after))
      })
    },
    toTask(id: string, nodeId: string, transfer: { date: boolean; priority: boolean }) {
      return database.transaction('rw', records, async () => {
        const graph = await requiredRoad(id)
        const node = visibleNode(graph, nodeId)
        if (node.data.taskId) return node.data.taskId
        if (node.data.type !== 'Milestone' && node.data.type !== 'Task') throw new Error('Choose a milestone or task node.')
        const taskId = await checklist.create(node.title, {
          description: node.data.description, due: transfer.date ? node.data.target : '',
          priority: transfer.priority ? node.data.priority : 'None',
        }, { roadmapId: id, nodeId })
        await records.put({ ...node, data: { ...node.data, taskId, updatedAt: now() } })
        return taskId
      })
    },
    async exportRoad(id: string) {
      return encodeSnapshot(await collect(id), 'lancer-roadmap')
    },
    async importRoad(file: Blob) {
      return copy(await validateBackup(file, 'lancer-roadmap'), false)
    },
    async duplicateRoad(id: string) {
      return copy(await collect(id), true)
    },
  }
}

export const roadmaps = createRoadmaps(db)

export function parseLinks(text: string) {
  const links = [...new Set(text.split(/\r?\n/).map(link => link.trim()).filter(Boolean))]
  if (links.some(link => !safeUrl(link))) throw new Error('Resource links must start with https:// or http://.')
  return links
}


