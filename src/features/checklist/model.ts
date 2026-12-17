import type { RecordEntry } from '../../data/db'

export const priorities = ['None', 'Low', 'Medium', 'High', 'Urgent'] as const
export type Priority = typeof priorities[number]
export const frequencies = ['Daily', 'Weekly', 'Monthly', 'Custom'] as const
export type Frequency = typeof frequencies[number]
export const views = ['Today', 'Upcoming', 'Overdue', 'Unscheduled', 'All Tasks', 'Completed'] as const
export type View = typeof views[number]
export type Recurrence = { frequency: Frequency; interval: number; seriesId: string; anchorDay: number }
export type TaskFields = {
  description: string
  categoryId: string
  tagIds: string[]
  priority: Priority
  scheduled: string
  due: string
}
export type TaskData = TaskFields & {
  roadmapSource?: { roadmapId: string; nodeId: string } | null
  opportunitySource?: { moduleId: 'jobs-tracker' | 'events-tracker'; recordId: string; purpose: string } | null
  projectSource?: { projectId: string; featureId: string } | null
  kind: 'task'
  order: number
  updatedAt: string
  completedAt: string | null
  recurrence: Recurrence | null
}
export type SubtaskData = {
  kind: 'subtask'
  parentId: string
  order: number
  updatedAt: string
  completedAt: string | null
}
export type LabelKind = 'category' | 'tag'
export type LabelData = { kind: LabelKind }
type Entry<T> = Omit<RecordEntry, 'data'> & { data: T }
export type Task = Entry<TaskData>
export type Subtask = Entry<SubtaskData>
export type Label = Entry<LabelData>

export const emptyFields: TaskFields = {
  description: '', categoryId: '', tagIds: [], priority: 'None', scheduled: '', due: '',
}

export function isTask(record: RecordEntry): record is Task {
  return hasKind(record, 'task')
}
export function isSubtask(record: RecordEntry): record is Subtask {
  return hasKind(record, 'subtask')
}
export function isLabel(record: RecordEntry): record is Label {
  return hasKind(record, 'category') || hasKind(record, 'tag')
}
function hasKind({ moduleId, data }: RecordEntry, kind: string) {
  return moduleId === 'checklist' && data !== null && typeof data === 'object' && !Array.isArray(data) && data.kind === kind
}

export function localDay(date = new Date()) {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-')
}

function calendarDate(day: string) {
  const [year, month, date] = day.split('-').map(Number)
  const result = new Date(0)
  result.setUTCFullYear(year, month - 1, date)
  return result
}
function utcDay(date: Date) {
  return date.toISOString().slice(0, 10)
}

export function nextDates(task: TaskData, rule: Recurrence) {
  const base = task.scheduled || task.due
  const start = calendarDate(base)
  const next = new Date(start)
  if (rule.frequency === 'Monthly') {
    next.setUTCDate(1)
    next.setUTCMonth(next.getUTCMonth() + 1)
    const lastDay = new Date(next)
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0)
    next.setUTCDate(Math.min(rule.anchorDay, lastDay.getUTCDate()))
  } else {
    const days = rule.frequency === 'Weekly' ? 7 : rule.frequency === 'Custom' ? rule.interval : 1
    next.setUTCDate(next.getUTCDate() + days)
  }
  const offset = next.getTime() - start.getTime()
  const shift = (value: string) => value ? utcDay(new Date(calendarDate(value).getTime() + offset)) : ''
  return { scheduled: shift(task.scheduled), due: shift(task.due), anchor: utcDay(next) }
}

export function inView(task: Task, view: View, today: string) {
  const { completedAt, scheduled, due } = task.data
  switch (view) {
    case 'Today': return scheduled === today || due === today
    case 'Upcoming': return !completedAt && (scheduled > today || due > today)
    case 'Overdue': return !completedAt && !!due && due < today
    case 'Unscheduled': return !scheduled && !due
    case 'Completed': return completedAt !== null
    case 'All Tasks': return true
  }
}

export function byOrder(a: Task | Subtask, b: Task | Subtask) {
  return a.data.order - b.data.order || a.id.localeCompare(b.id)
}


