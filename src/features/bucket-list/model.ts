import type { Json, RecordEntry } from '../../data/db'

export const statuses = ['Someday', 'Planned', 'In Progress', 'Achieved', 'On Hold'] as const
export const priorities = ['None', 'Low', 'Medium', 'High'] as const
export const suggestedCategories = ['Career', 'Financial', 'Family', 'Travel', 'Education', 'Business', 'Fitness',
  'Experiences', 'Material Goals', 'Personal Growth', 'Life Skills', 'Creative Projects', 'Other']
export type GoalStatus = typeof statuses[number]
export type Priority = typeof priorities[number]
export type Deadline = 'none' | 'date' | 'year' | 'age'
export interface Milestone {
  [key: string]: Json
  id: string
  title: string
  description: string
  targetDate: string
  completedAt: string | null
  deletedAt: string | null
  order: number
  taskId: string
}
export interface GoalData {
  [key: string]: Json
  kind: 'bucket-goal'
  description: string
  categoryId: string
  tags: string[]
  status: GoalStatus
  priority: Priority
  deadline: Deadline
  targetDate: string
  targetYear: number | null
  targetAge: number | null
  progress: number | null
  estimatedBudget: number | null
  savedAmount: number | null
  currency: string
  coverId: string
  motivation: string
  notes: string
  reflection: string
  milestones: Milestone[]
  resourceUrls: string[]
  roadmapIds: string[]
  projectIds: string[]
  learningIds: string[]
  skillIds: string[]
  taskIds: string[]
  resourceIds: string[]
  favorite: boolean
  pinned: boolean
  archived: boolean
  order: number
  updatedAt: string
  achievedAt: string | null
  sourceInboxId: string
}
export type Goal = Omit<RecordEntry, 'data'> & { moduleId: 'bucket-list'; data: GoalData }
export type Category = Omit<RecordEntry, 'data'> & { moduleId: 'bucket-list'; data: { kind: 'bucket-category'; updatedAt: string } }
export function isGoal(row: RecordEntry | undefined): row is Goal {
  return row?.moduleId === 'bucket-list' && !!row.data && typeof row.data === 'object' &&
    !Array.isArray(row.data) && row.data.kind === 'bucket-goal'
}
export function isCategory(row: RecordEntry | undefined): row is Category {
  return row?.moduleId === 'bucket-list' && !!row.data && typeof row.data === 'object' &&
    !Array.isArray(row.data) && row.data.kind === 'bucket-category'
}
export function milestoneProgress(goal: Goal) {
  const milestones = goal.data.milestones.filter(item => !item.deletedAt)
  return milestones.length ? Math.round(milestones.filter(item => item.completedAt).length / milestones.length * 100) : null
}
export function remainingBudget(goal: Goal) {
  return goal.data.estimatedBudget === null ? null : Math.max(0, goal.data.estimatedBudget - (goal.data.savedAmount ?? 0))
}
export function targetInfo(goal: Goal, today = new Date()) {
  if (goal.data.deadline === 'age') return goal.data.targetAge === null ? '' : `Target age ${goal.data.targetAge} · no calendar date`
  const date = goal.data.deadline === 'date' ? goal.data.targetDate : goal.data.deadline === 'year' && goal.data.targetYear !== null ? `${goal.data.targetYear}-12-31` : ''
  if (!date) return ''
  const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const [year, month, day] = date.split('-').map(Number)
  const days = Math.ceil((new Date(year, month - 1, day).getTime() - todayDate) / 86_400_000)
  const label = goal.data.deadline === 'year' ? `Target year ${goal.data.targetYear}` : `Target ${date}`
  return days < 0 ? `${label} · past target` : days === 0 ? `${label} · today` : `${label} · ${days} days remaining`
}
