import type { RecordEntry } from '../../data/db'
import { priorities, type Priority } from '../checklist/model'

export const nodeTypes = ['Goal', 'Milestone', 'Topic', 'Task', 'Resource', 'Note'] as const
export const statuses = ['Not Started', 'In Progress', 'Completed', 'Blocked'] as const
export type NodeType = typeof nodeTypes[number]
export type Status = typeof statuses[number]
export type RoadmapFields = { description: string; category: string; tags: string[]; target: string }
type RoadmapData = RoadmapFields & { kind: 'roadmap'; rootId: string; favorite: boolean; archived: boolean; updatedAt: string }
export type NodeFields = {
  description: string; type: NodeType; status: Status; priority: Priority; target: string
  duration: string; optional: boolean; tags: string[]; links: string[]; archived: boolean
}
type NodeData = NodeFields & {
  kind: 'roadmap-node'; roadmapId: string; order: number; updatedAt: string; completedAt: string | null; taskId: string | null
}
type EdgeData = { kind: 'roadmap-edge'; roadmapId: string; from: string; to: string; disabled: boolean }
type Entry<T> = Omit<RecordEntry, 'data'> & { data: T }
export type Roadmap = Entry<RoadmapData>
export type RoadNode = Entry<NodeData>
export type Edge = Entry<EdgeData>
export type RoadGraph = { road: Roadmap; nodes: RoadNode[]; edges: Edge[] }

export const emptyRoad: RoadmapFields = { description: '', category: '', tags: [], target: '' }
export const emptyNode: NodeFields = {
  description: '', type: 'Milestone', status: 'Not Started', priority: 'None', target: '',
  duration: '', optional: false, tags: [], links: [], archived: false,
}

function payload(record: RecordEntry) {
  const data = record.data
  return record.moduleId === 'roadmaps' && data && typeof data === 'object' && !Array.isArray(data) ? data : null
}
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string')
const stamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const day = (value: unknown) => typeof value === 'string' && (!value || (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value))

export function safeUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function isRoadmap(record: RecordEntry): record is Roadmap {
  const d = payload(record)
  return !!d && d.kind === 'roadmap' && typeof d.rootId === 'string' &&
    typeof d.description === 'string' && typeof d.category === 'string' && strings(d.tags) &&
    day(d.target) && typeof d.favorite === 'boolean' && typeof d.archived === 'boolean' && stamp(d.updatedAt)
}
export function isRoadNode(record: RecordEntry): record is RoadNode {
  const d = payload(record)
  return !!d && d.kind === 'roadmap-node' && typeof d.roadmapId === 'string' &&
    typeof d.description === 'string' && nodeTypes.some(type => type === d.type) &&
    statuses.some(status => status === d.status) && priorities.some(priority => priority === d.priority) &&
    day(d.target) && typeof d.duration === 'string' && typeof d.optional === 'boolean' &&
    strings(d.tags) && strings(d.links) && d.links.every(safeUrl) && typeof d.archived === 'boolean' &&
    typeof d.order === 'number' && Number.isSafeInteger(d.order) && stamp(d.updatedAt) &&
    (d.completedAt === null || stamp(d.completedAt)) && (d.status === 'Completed') === (d.completedAt !== null) &&
    (d.taskId === null || typeof d.taskId === 'string')
}
export function isEdge(record: RecordEntry): record is Edge {
  const d = payload(record)
  return !!d && d.kind === 'roadmap-edge' && typeof d.roadmapId === 'string' &&
    typeof d.from === 'string' && typeof d.to === 'string' && typeof d.disabled === 'boolean' && !record.deletedAt
}

export function visibleGraph(graph: RoadGraph) {
  const nodes = graph.nodes.filter(node => !node.deletedAt && !node.data.archived)
  const ids = new Set(nodes.map(node => node.id))
  const edges = graph.edges.filter(({ data }) => !data.disabled && ids.has(data.from) && ids.has(data.to))
  return { nodes, edges }
}

export function isRequired(node: RoadNode) {
  return !node.data.optional && node.data.type !== 'Resource' && node.data.type !== 'Note'
}

export function progress(graph: RoadGraph) {
  const required = visibleGraph(graph).nodes.filter(node => node.id !== graph.road.data.rootId && isRequired(node))
  const done = required.filter(node => node.data.status === 'Completed').length
  return { total: required.length, done, remaining: required.length - done,
    percent: required.length ? Math.round(done / required.length * 100) : 0 }
}

export function byOrder(a: RoadNode, b: RoadNode) {
  return a.data.order - b.data.order || a.id.localeCompare(b.id)
}

export function levels(nodes: RoadNode[], edges: Edge[], rootId: string) {
  const degree = new Map(nodes.map(node => [node.id, 0]))
  const outgoing = new Map<string, string[]>()
  const result = new Map(nodes.map(node => [node.id, node.id === rootId ? 0 : 1]))
  for (const { data: { from, to } } of edges) {
    if (!degree.has(from) || !degree.has(to)) throw new Error('A connection references a missing node.')
    degree.set(to, degree.get(to)! + 1)
    const targets = outgoing.get(from) ?? []
    targets.push(to)
    outgoing.set(from, targets)
  }
  const queue = nodes.filter(node => degree.get(node.id) === 0).map(node => node.id)
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i]
    for (const to of outgoing.get(from) ?? []) {
      result.set(to, Math.max(result.get(to)!, result.get(from)! + 1))
      const remaining = degree.get(to)! - 1
      degree.set(to, remaining)
      if (remaining === 0) queue.push(to)
    }
  }
  if (queue.length !== nodes.length) throw new Error('These connections would create a circular dependency.')
  return result
}

export function validateGraph(graph: RoadGraph) {
  const { road, nodes, edges } = graph
  const root = nodes.find(node => node.id === road.data.rootId)
  if (!root || root.deletedAt || root.data.archived || root.data.type !== 'Goal') throw new Error('Roadmap must have an active root goal.')
  const ids = new Set(nodes.map(node => node.id))
  if (!road.title.trim() || nodes.some(node => !node.title.trim() || node.data.roadmapId !== road.id)) {
    throw new Error('Invalid roadmap or node details.')
  }
  const pairs = new Set<string>()
  for (const { data } of edges) {
    const pair = JSON.stringify([data.from, data.to])
    if (data.roadmapId !== road.id || !ids.has(data.from) || !ids.has(data.to) ||
      data.to === root.id || data.from === data.to || pairs.has(pair)) throw new Error('Invalid or duplicate roadmap connection.')
    pairs.add(pair)
  }
  // Include temporarily hidden nodes so restoring them cannot introduce a cycle.
  levels(nodes, edges.filter(edge => !edge.data.disabled), root.id)
}

