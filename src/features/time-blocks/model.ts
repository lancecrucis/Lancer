import type { RecordEntry } from '../../data/db'

export const moduleId = 'time-block-maker'
export const states = ['Planned', 'In Progress', 'Completed', 'Skipped'] as const
export const repeats = ['Daily', 'Weekdays', 'Weekly', 'Monthly', 'Custom interval', 'Selected days'] as const
export const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export const increments = [5, 10, 15, 20, 30, 60] as const
export type Status = typeof states[number]
export type Rule = { type: typeof repeats[number]; interval: number; weekdays: number[]; until: string }
export type Activity = {
  title: string; description: string; categoryId: string; color: string
  taskId: string | null; roadmapId: string | null; nodeId: string | null; learningItemId?: string; workoutRoutineId?: string
  opportunityId?: string; opportunityPurpose?: string
  projectId?: string; projectPurpose?: string
  mediaId?: string
}
export type Draft = Activity & { start: number; end: number; status: Status }
export type Origin = { lineage: string; day: string }
type BlockData = Omit<Draft, 'title'> & { kind: 'time-block'; completedAt: string | null; updatedAt: string; origin: Origin | null }
type CategoryData = { kind: 'time-category'; color: string; updatedAt: string }
export type Segment = {
  kind: 'time-series'; activity: Activity; lineage: string
  anchor: string; first: string; before: string | null
  startMinute: number; endMinute: number; rule: Rule; updatedAt: string
}
export type TemplateItem = Activity & { day: number; startMinute: number; endMinute: number }
type TemplateData = { kind: 'time-template'; categoryId: string; span: 1 | 7; items: TemplateItem[]; updatedAt: string }
type Entry<T> = Omit<RecordEntry, 'data'> & { data: T }
export type Block = Entry<BlockData> & { series?: Entry<Segment>; virtual?: boolean }
export type Series = Entry<Segment>
export type Category = Entry<CategoryData>
export type Template = Entry<TemplateData>
export type Scope = 'occurrence' | 'future' | 'series'
export type Range = { start: number; end: number }
export type Preferences = { visibleStart: number; visibleEnd: number; step: number; hour24: boolean }

export const defaults: Preferences = { visibleStart: 0, visibleEnd: 1440, step: 15, hour24: false }
export const emptyActivity: Activity = {
  title: '', description: '', categoryId: '', color: '', taskId: null, roadmapId: null, nodeId: null,
}

function kind(record: RecordEntry, value: string) {
  const data = record.data
  return record.moduleId === moduleId && data && typeof data === 'object' && !Array.isArray(data) && data.kind === value
}
export const isBlock = (record: RecordEntry): record is Block => !!kind(record, 'time-block')
export const isSeries = (record: RecordEntry): record is Series => !!kind(record, 'time-series')
export const isCategory = (record: RecordEntry): record is Category => !!kind(record, 'time-category')
export const isTemplate = (record: RecordEntry): record is Template => !!kind(record, 'time-template')
export const hexColor = (value: string) => /^#[\da-f]{6}$/i.test(value)
const minuteMs = 60_000
const dayMs = 86_400_000

export function localDay(value: Date | number = new Date()) {
  const date = new Date(value)
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-')
}
export function clock(value: number) {
  return String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0')
}
export function minutes(time: string) {
  if (!/^\d{2}:\d{2}$/.test(time)) return NaN
  const [hour, minute] = time.split(':').map(Number)
  return hour <= 24 && minute <= 59 && (hour < 24 || minute === 0) ? hour * 60 + minute : NaN
}
export function minuteOf(value: number | Date) {
  const date = new Date(value)
  return date.getHours() * 60 + date.getMinutes()
}
function serial(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Choose a valid date.')
  const time = Date.parse(day + 'T00:00:00Z')
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day) throw new Error('Choose a valid date.')
  return time
}
export const dayDifference = (from: string, to: string) => (serial(to) - serial(from)) / dayMs
export const addDays = (day: string, count: number) => new Date(serial(day) + count * dayMs).toISOString().slice(0, 10)
export const weekday = (day: string) => (new Date(serial(day)).getUTCDay() + 6) % 7
export const monday = (day: string) => addDays(day, -weekday(day))

// Resolve wall times on the selected date. Nonexistent DST times are rejected.
export function at(day: string, minute: number) {
  if (!Number.isSafeInteger(minute) || minute < 0) throw new Error('Choose a valid time.')
  const date = addDays(day, Math.floor(minute / 1440))
  const time = clock(minute % 1440)
  const result = new Date(date + 'T' + time + ':00')
  if (!Number.isFinite(result.getTime()) || localDay(result) !== date || minuteOf(result) !== minute % 1440) {
    throw new Error('This local time does not exist on ' + date + '.')
  }
  return result.getTime()
}
export const localInput = (value: number) => localDay(value) + 'T' + clock(minuteOf(value))
export function readInput(value: string) {
  const [day, time] = value.split('T')
  return at(day, minutes(time))
}
export function wallEnd(start: number, end: number) {
  return dayDifference(localDay(start), localDay(end)) * 1440 + minuteOf(end)
}
export function dayRange(day: string, span = 1): Range {
  // Midnight can be skipped in some zones. Date resolves to the first instant of that day.
  const boundary = (value: string) => new Date(value + 'T00:00:00').getTime()
  return { start: boundary(day), end: boundary(addDays(day, span)) }
}
export function intersects(a: Range, b: Range) { return a.start < b.end && a.end > b.start }
export function checkDraft(draft: Draft) {
  if (!draft.title.trim()) throw new Error('Enter an activity title.')
  if (!Number.isFinite(draft.start) || !Number.isFinite(draft.end) || draft.end <= draft.start) {
    throw new Error('End time must be later than start time.')
  }
  if (draft.color && !hexColor(draft.color)) throw new Error('Choose a valid color.')
  if (!states.includes(draft.status)) throw new Error('Choose a valid activity status.')
}
export function checkRule(rule: Rule, anchor: string) {
  if (!repeats.includes(rule.type)) throw new Error('Choose a valid recurrence.')
  if (rule.type === 'Custom interval' && (!Number.isSafeInteger(rule.interval) || rule.interval < 1 || rule.interval > 3650)) {
    throw new Error('Enter a repeat interval from 1 to 3650 days.')
  }
  if (rule.type === 'Selected days' && (!rule.weekdays.length || rule.weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6))) {
    throw new Error('Select at least one weekday.')
  }
  if (rule.until && dayDifference(anchor, rule.until) < 0) throw new Error('The recurrence end date must follow the first day.')
}
export function matches(series: Segment, day: string) {
  if (day < series.first || day < series.anchor || (series.before && day >= series.before) ||
      (series.rule.until && day > series.rule.until)) return false
  const elapsed = dayDifference(series.anchor, day)
  switch (series.rule.type) {
    case 'Daily': return true
    case 'Weekdays': return weekday(day) < 5
    case 'Weekly': return elapsed % 7 === 0
    case 'Custom interval': return elapsed % series.rule.interval === 0
    case 'Selected days': return series.rule.weekdays.includes(weekday(day))
    case 'Monthly': {
      const [, month, date] = day.split('-').map(Number)
      const last = new Date(Date.UTC(Number(day.slice(0, 4)), month, 0)).getUTCDate()
      return date === Math.min(Number(series.anchor.slice(-2)), last)
    }
  }
}
export const occurrenceId = ({ lineage, day }: Origin) => 'time-slot:' + lineage + ':' + day

export function activityOf(block: Block): Activity {
  const { description, categoryId, color, taskId, roadmapId, nodeId } = block.data
  const { learningItemId, workoutRoutineId, opportunityId, opportunityPurpose, projectId, projectPurpose, mediaId } = block.data
  return { title: block.title, description, categoryId, color, taskId, roadmapId, nodeId,
    ...(learningItemId ? { learningItemId } : {}), ...(workoutRoutineId ? { workoutRoutineId } : {}),
    ...(opportunityId ? { opportunityId, opportunityPurpose } : {}), ...(projectId ? { projectId, projectPurpose } : {}),
    ...(mediaId ? { mediaId } : {}) }
}
export const draftOf = (block: Block): Draft => ({ ...activityOf(block), start: block.data.start, end: block.data.end, status: block.data.status })

export function relative(block: Block, origin: string): TemplateItem {
  return { ...activityOf(block), day: dayDifference(origin, localDay(block.data.start)),
    startMinute: minuteOf(block.data.start), endMinute: wallEnd(block.data.start, block.data.end) }
}
export function materialize(item: TemplateItem, origin: string): Draft {
  const { day, startMinute, endMinute, ...activity } = item
  const startDay = addDays(origin, day)
  return { ...activity, start: at(startDay, startMinute), end: at(startDay, endMinute), status: 'Planned' }
}
export const minutesBetween = (start: number, end: number) => Math.max(0, end - start) / minuteMs

export function allocation(blocks: Block[], range: Range, plan: Range) {
  const counted = blocks.filter(block => block.data.status !== 'Skipped' && intersects(block.data, range))
  let planned = 0
  let done = 0
  let completed = 0
  const categories = new Map<string, number>()
  const intervals: Range[] = []
  for (const { data } of counted) {
    const time = minutesBetween(Math.max(data.start, range.start), Math.min(data.end, range.end))
    planned += time
    if (data.status === 'Completed') { completed++; done += time }
    categories.set(data.categoryId, (categories.get(data.categoryId) ?? 0) + time)
    const start = Math.max(data.start, plan.start)
    const end = Math.min(data.end, plan.end)
    if (start < end) intervals.push({ start, end })
  }
  let occupied = 0
  let cursor = plan.start
  for (const interval of intervals.sort((a, b) => a.start - b.start)) {
    occupied += minutesBetween(Math.max(cursor, interval.start), interval.end)
    cursor = Math.max(cursor, interval.end)
  }
  return { planned, done, completed, remaining: counted.length - completed, categories,
    available: minutesBetween(plan.start, plan.end) - occupied, percent: counted.length ? Math.round(completed / counted.length * 100) : 0 }
}


