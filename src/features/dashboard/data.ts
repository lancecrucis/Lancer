import { db, type RecordEntry } from '../../data/db'
import { checklist } from '../checklist/service'
import { type Task } from '../checklist/model'
import { scheduler } from '../time-blocks/service'
import { addDays, allocation, dayDifference, dayRange, localDay, monday, type Block } from '../time-blocks/model'
import { learningItems } from '../knowledge/model'
import { projects } from '../projects/service'
import { roadmaps } from '../roadmaps/service'
import { progress as roadmapProgress, type RoadGraph } from '../roadmaps/model'
import { skills } from '../inventory/model'
import { opportunities } from '../opportunities/service'
import { workouts } from '../workouts/service'
import { bucket } from '../bucket-list/service'

export type Deadline = { id: string; title: string; module: string; kind: string; day: string; days: number; path: string }
export type Recent = { id: string; title: string; module: string; at: string; path: string }
const item = (module: string, id: string) => `/${module}?item=${encodeURIComponent(id)}`
const dateKey = (value: string) => {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? localDay(date) : ''
}
const recentKinds = new Map<string, string[]>([
  ['doom-scrolled', ['social-link']], ['github-repos', ['github-repo']], ['resource-vault', ['vault-resource']],
  ['quick-notes', ['note']], ['project-and-idea-incubator', ['incubator-project']],
  ['prompt-library', ['prompt', 'workflow', 'instruction']],
])
function recentRecord(row: RecordEntry): Recent | null {
  if (row.deletedAt || !row.data || typeof row.data !== 'object' || Array.isArray(row.data) ||
    !recentKinds.get(row.moduleId)?.includes(String(row.data.kind))) return null
  const at = typeof row.data.updatedAt === 'string' ? row.data.updatedAt : row.createdAt
  if (!Number.isFinite(Date.parse(at))) return null
  const path = row.moduleId === 'quick-notes' ? `/quick-notes?note=${encodeURIComponent(row.id)}` :
    row.moduleId === 'doom-scrolled' || row.moduleId === 'github-repos' ? `/${row.moduleId}` :
      row.moduleId === 'prompt-library' ? `/prompt-library?tab=${row.data.kind === 'workflow' ? 'workflows' : row.data.kind === 'instruction' ? 'instructions' : 'prompts'}&item=${encodeURIComponent(row.id)}` : item(row.moduleId, row.id)
  return { id: row.id, title: row.title, module: row.moduleId, at, path }
}
export async function loadDashboard(today = localDay(), rolling = false) {
  const weekStart = rolling ? addDays(today, -6) : monday(today)
  const week = dayRange(weekStart, 7)
  const [tasks, blocks, categories, learning, projectRows, roadRows, skillRows, jobs, events, sessions, goals, recentRows, allRecords] = await Promise.all([
    checklist.listTasks(), scheduler.range(week), scheduler.categories(), learningItems.list(), projects.list(), roadmaps.list(),
    skills.list(), opportunities.jobs(), opportunities.events(), workouts.sessions(), bucket.list(),
    db.records.where('moduleId').anyOf([...recentKinds.keys()]).filter(row => !row.deletedAt).toArray(),
    db.records.toArray(),
  ])
  const roadmapGraphs = (await Promise.all(roadRows.filter(row => !row.data.archived).map(row => roadmaps.read(row.id))))
    .filter((graph): graph is RoadGraph => !!graph)
  const todayRange = dayRange(today)
  const todayBlocks = blocks.filter(block => block.data.status !== 'Skipped' && block.data.start < todayRange.end && block.data.end > todayRange.start)
    .sort((a, b) => a.data.start - b.data.start)
  const todayTasks = tasks.filter(task => task.data.scheduled === today || task.data.due === today)
  const pending = todayTasks.filter(task => !task.data.completedAt)
  const completed = tasks.filter(task => task.data.completedAt && dateKey(task.data.completedAt) === today)
  const overdue = tasks.filter(task => !task.data.completedAt && task.data.due && task.data.due < today)
  const highPriority = tasks.filter(task => !task.data.completedAt && ['High', 'Urgent'].includes(task.data.priority))
  const activeLearning = learning.filter(row => !row.data.archived && row.data.status === 'Currently Learning')
  const activeProjects = projectRows.filter(row => !row.data.archived && row.data.stage === 'project' && ['Building', 'Testing'].includes(row.data.status))
  const activeRoadmaps = roadmapGraphs.filter(graph => roadmapProgress(graph).remaining > 0)
  const activeGoals = goals.filter(row => !row.data.archived && row.data.status === 'In Progress')
  const deadlineRows: Deadline[] = []
  function add(id: string, title: string, module: string, kind: string, value: string, path: string) {
    const day = dateKey(value)
    if (!day) return
    deadlineRows.push({ id: `${module}:${id}:${kind}:${day}`, title, module, kind, day, days: dayDifference(today, day), path })
  }
  for (const row of tasks.filter(row => !row.data.completedAt)) add(row.id, row.title, 'Checklist', 'Due', row.data.due, `/checklist?task=${encodeURIComponent(row.id)}`)
  for (const row of jobs.filter(row => !row.data.archived)) {
    add(row.id, row.title, 'Jobs Tracker', 'Application deadline', row.data.deadline, item('jobs-tracker', row.id))
    row.data.interviews.forEach((value, index) => add(row.id + index, row.title, 'Jobs Tracker', 'Interview', value, item('jobs-tracker', row.id)))
  }
  for (const row of events.filter(row => !row.data.archived)) {
    const path = item('events-tracker', row.id)
    add(row.id, row.title, 'Events Tracker', 'Registration', row.data.registrationDeadline, path)
    add(row.id, row.title, 'Events Tracker', 'Submission', row.data.submissionDeadline, path)
    add(row.id, row.title, 'Events Tracker', 'Event', row.data.start, path)
  }
  for (const row of projectRows.filter(row => !row.data.archived && row.data.status !== 'Shipped' && row.data.status !== 'Abandoned'))
    add(row.id, row.title, 'Project and Idea Incubator', 'Target', row.data.target, item('project-and-idea-incubator', row.id))
  for (const row of learning.filter(row => !row.data.archived && row.data.status !== 'Completed'))
    add(row.id, row.title, 'Learning Tracker', 'Target', row.data.targetDate, item('learning-tracker', row.id))
  for (const graph of roadmapGraphs) {
    add(graph.road.id, graph.road.title, 'Roadmaps', 'Target', graph.road.data.target, `/roadmaps?roadmap=${encodeURIComponent(graph.road.id)}`)
    for (const node of graph.nodes.filter(node => !node.deletedAt && !node.data.archived && node.data.type === 'Milestone' && node.data.status !== 'Completed'))
      add(node.id, node.title, 'Roadmaps', 'Milestone', node.data.target, `/roadmaps?roadmap=${encodeURIComponent(graph.road.id)}&node=${encodeURIComponent(node.id)}`)
  }
  for (const row of goals.filter(row => !row.data.archived && row.data.status !== 'Achieved' && row.data.deadline === 'date'))
    add(row.id, row.title, 'Bucket List', 'Target', row.data.targetDate, item('bucket-list', row.id))
  const deadlines = deadlineRows.filter(row => row.days >= -30 && row.days <= 30)
    .sort((a, b) => Math.abs(a.days) - Math.abs(b.days) || a.days - b.days).slice(0, 25)
  const taskWeek = Array.from({ length: 7 }, (_, index) => {
    const key = addDays(weekStart, index)
    const day = new Date(key + 'T12:00:00')
    return { day: key, label: day.toLocaleDateString(undefined, { weekday: 'short' }), count: tasks.filter(task => task.data.completedAt && dateKey(task.data.completedAt) === key).length }
  })
  const contributionCounts = new Map<string, number>()
  for (const task of tasks) if (task.data.completedAt) {
    const completedDay = dateKey(task.data.completedAt)
    if (completedDay && dayDifference(completedDay, today) >= 0 && dayDifference(completedDay, today) < 365)
      contributionCounts.set(completedDay, (contributionCounts.get(completedDay) ?? 0) + 1)
  }
  const contributionDays = [...contributionCounts].map(([date, count]) => ({ date, count }))
  const workoutWeek = taskWeek.map(day => ({ ...day, count: sessions.filter(row => row.data.finishedAt && dateKey(row.data.finishedAt) === day.day).length }))
  const weekAllocation = allocation(blocks, week, week)
  const allocationChart = [...weekAllocation.categories].map(([id, minutes]) => ({
    category: categories.find(row => row.id === id)?.title ?? (id ? 'Unavailable category' : 'Uncategorized'), hours: Math.round(minutes / 6) / 10,
  })).filter(row => row.hours > 0)
  const recent = recentRows.map(recentRecord).filter((row): row is Recent => !!row)
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8)
  return {
    today, weekStart, tasks, pending, completed, overdue, highPriority, todayBlocks, todayAllocation: allocation(todayBlocks, todayRange, todayRange),
    activeLearning, activeProjects, activeRoadmaps, activeGoals, skillCount: skillRows.length, goals, deadlines,
    taskWeek, contributionDays, workoutWeek, allocationChart, recent, sessionCount: sessions.filter(row => !!row.data.finishedAt).length,
    sessionRows: sessions, allRecords,
  }
}
export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>
export function focusTasks(data: DashboardData) {
  const seen = new Set<string>()
  return [...data.overdue, ...data.highPriority, ...data.pending].filter((row: Task) => {
    if (seen.has(row.id)) return false
    seen.add(row.id)
    return true
  }).slice(0, 12)
}
export function currentBlock(blocks: Block[], time = Date.now()) {
  return blocks.find(block => block.data.start <= time && block.data.end > time) ?? blocks.find(block => block.data.start > time)
}
