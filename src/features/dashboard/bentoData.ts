import { categories } from '../../app/registry'
import type { RecordEntry } from '../../data/db'
import { addDays, localDay } from '../time-blocks/model'
import type { DashboardData } from './data'

export type Point = { label: string; value: number }
export type Area = { id: string; name: string; color: string; ink: 'dark' | 'light'; items: { name: string; values: number[] }[] }

const areaColors = [
  { color: '#7CFF5B', ink: 'dark' }, { color: '#8B3DFF', ink: 'light' },
  { color: '#FFB800', ink: 'dark' }, { color: '#FF5A1F', ink: 'dark' },
  { color: '#22D3EE', ink: 'dark' }, { color: '#d4d4d4', ink: 'dark' },
] as const
const trackedAreas = categories.filter(category => !['Command Center', 'System'].includes(category.name))
const dayOf = (value: string | null | undefined) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? localDay(date) : ''
}
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0)
const change = (current: number, previous: number) => previous ? Math.round(((current - previous) / previous) * 100) : null

export function buildBento(data: DashboardData, today: string) {
  const completed = data.tasks.map(task => task.data.completedAt).filter((value): value is string => !!value)
  const workouts = data.sessionRows.map(row => row.data.finishedAt).filter((value): value is string => !!value)
  const dates = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29))
  const daily = dates.map(date => completed.filter(value => dayOf(value) === date).length)
  const priorDaily = Array.from({ length: 30 }, (_, i) => addDays(today, i - 59))
    .map(date => completed.filter(value => dayOf(value) === date).length)
  const weeklyStart = addDays(today, -6)
  const previousStart = addDays(today, -13)
  const hourly = (values: string[], start: string, end: string) => Array.from({ length: 25 }, (_, hour) =>
    values.filter(value => {
      const date = new Date(value)
      const day = dayOf(value)
      return day >= start && day <= end && date.getHours() === hour
    }).length)
  const taskHours = hourly(completed, weeklyStart, today)
  const workoutHours = hourly(workouts, weeklyStart, today)
  const previousTasks = hourly(completed, previousStart, addDays(today, -7))
  const previousWorkouts = hourly(workouts, previousStart, addDays(today, -7))
  const currentActivity = total(taskHours) + total(workoutHours)
  const priorActivity = total(previousTasks) + total(previousWorkouts)

  const activeRecords = data.allRecords.filter(row => !row.deletedAt && !!dayOf(row.createdAt))
  const starts = [addDays(today, -6), addDays(today, -29), addDays(today, -364)]
  const previous = [addDays(today, -13), addDays(today, -59), addDays(today, -729)]
  const previousEnds = [addDays(today, -7), addDays(today, -30), addDays(today, -365)]
  const countIn = (rows: RecordEntry[], from: string, to: string) => rows.filter(row => {
    const date = dayOf(row.createdAt)
    return date >= from && date <= to
  }).length
  const areas: Area[] = trackedAreas.map((area, index) => {
    const known = area.modules.map(module => module.id)
    const rows = activeRecords.filter(row => known.includes(row.moduleId))
    return {
      id: area.name, name: area.name.replace(' and ', ' & '), ...areaColors[index],
      items: area.modules.map(module => ({
        name: module.name, values: starts.map(start => countIn(rows.filter(row => row.moduleId === module.id), start, today)),
      })),
    }
  })
  const areaRows = areas.flatMap(area => area.items).sort((a, b) => b.values[2] - a.values[2]).slice(0, 3)
  const periods = starts.map((start, index) => {
    const current = countIn(activeRecords, start, today)
    const earlier = countIn(activeRecords, previous[index], previousEnds[index])
    return { label: ['Weekly', 'Monthly', 'Yearly'][index], total: current, delta: change(current, earlier), compare: `vs ${earlier.toLocaleString()} previous period` }
  })
  const thisYear = Number(today.slice(0, 4))
  const years = [thisYear, thisYear - 1].map(year => {
    const taskMonths = Array.from({ length: 12 }, (_, month) => completed.filter(value => {
      const date = new Date(value)
      return date.getFullYear() === year && date.getMonth() === month
    }).length)
    const workoutMonths = Array.from({ length: 12 }, (_, month) => workouts.filter(value => {
      const date = new Date(value)
      return date.getFullYear() === year && date.getMonth() === month
    }).length)
    return { label: String(year), values: taskMonths.map((value, month) => value + workoutMonths[month]), tasks: total(taskMonths), workouts: total(workoutMonths) }
  })
  const priorYearCutoff = String(thisYear - 1) + today.slice(4)
  const thisYearToDate = [...completed, ...workouts].filter(value => dayOf(value) >= `${thisYear}-01-01` && dayOf(value) <= today).length
  const priorYearToDate = [...completed, ...workouts].filter(value => dayOf(value) >= `${thisYear - 1}-01-01` && dayOf(value) <= priorYearCutoff).length
  return {
    completions: {
      value: total(daily), delta: change(total(daily), total(priorDaily)),
      series: dates.map((date, index): Point => ({ label: new Date(date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), value: daily[index] })),
    },
    activity: { value: currentActivity, delta: change(currentActivity, priorActivity), taskHours, workoutHours, previousTasks, previousWorkouts },
    areas, areaRows, periods, years, yearDelta: change(thisYearToDate, priorYearToDate), monthsElapsed: Number(today.slice(5, 7)),
  }
}
export type BentoData = ReturnType<typeof buildBento>
