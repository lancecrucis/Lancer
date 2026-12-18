import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { button, primaryButton } from '../../app/ui'
import { errorMessage } from '../../data/db'
import { checklist } from '../checklist/service'
import { dayRange, localDay } from '../time-blocks/model'
import { progress as roadmapProgress } from '../roadmaps/model'
import { currentBlock, focusTasks, loadDashboard } from './data'
import ContributionSkyline from '../../components/ui/contribution-skyline'

const actionLinks = [
  ['Add Task', '/checklist'], ['Add Quick Note', '/quick-notes'], ['Create Time Block', '/time-block-maker'],
  ['Save Doom Scrolled Link', '/doom-scrolled'], ['Save GitHub Repository', '/github-repos'],
  ['Add Learning Item', '/learning-tracker'], ['Capture Project Idea', '/quick-capture'],
  ['Add Event', '/events-tracker'], ['Add Bucket List Goal', '/bucket-list'],
]
function Summary({ label, value, to, tone = 'plain' }: { label: string; value: string | number; to: string; tone?: 'plain' | 'sage' | 'blue' | 'clay' }) {
  const surface = { plain: 'border-[#e0e7df] bg-white', sage: 'border-[#d7e6d5] bg-[#f0f7ee]', blue: 'border-[#dbe7ec] bg-[#f1f7f9]', clay: 'border-[#ebded4] bg-[#fbf5ef]' }[tone]
  return <Link to={to} className={'block rounded-xl border p-4 transition-colors hover:border-[#8eb69a] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#397252] ' + surface}><span className="block text-2xl font-semibold tabular-nums text-[#24352a]">{value}</span><span className="text-sm text-[#516354]">{label}</span></Link>
}
function ChartPanel({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return <section className="min-w-0 space-y-2 rounded-xl border border-[#e0e7df] bg-white p-4"><h3 className="font-semibold">{title}</h3>{children}{note && <p className="text-xs text-[#596c5e]">{note}</p>}</section>
}
export function Dashboard() {
  const [day, setDay] = useState(localDay)
  const [rolling, setRolling] = useState(false)
  const [busyTask, setBusyTask] = useState('')
  const [actionError, setActionError] = useState('')
  useEffect(() => { const timer = window.setInterval(() => { const next = localDay(); setDay(previous => previous === next ? previous : next) }, 60_000)
    return () => window.clearInterval(timer) }, [])
  const result = useLiveQuery(async () => {
    try { return { data: await loadDashboard(day, rolling), error: '' } }
    catch (error) { return { data: null, error: errorMessage(error) } }
  }, [day, rolling])
  if (!result) return <p role="status">Loading your Dashboard…</p>
  if (result.error || !result.data) return <p role="alert">Dashboard data is unavailable. {result.error}</p>
  const data = result.data
  const now = Date.now()
  const current = currentBlock(data.todayBlocks, now)
  const remainingBlocks = data.todayBlocks.filter(block => block.data.end > now)
  const plannedHours = Math.round(data.todayAllocation.planned / 6) / 10
  const todayRange = dayRange(day)
  const uniqueMinutes = (todayRange.end - todayRange.start) / 60_000 - data.todayAllocation.available
  const uniqueHours = Math.round(uniqueMinutes / 6) / 10
  const achieved = data.goals.filter(goal => goal.data.status === 'Achieved').length
  const focus = focusTasks(data)
  return <div className="space-y-7">
    <p className="text-sm text-[#596c5e]">{new Date(day + 'T12:00:00').toLocaleDateString(undefined, { dateStyle: 'full' })} · All figures come from records saved in this browser.</p>
    <ContributionSkyline data={data.contributionDays} endDate={day} />
    <section className="space-y-3"><h2 className="text-xl font-semibold">Overview</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Summary label="Pending today" value={data.pending.length} to="/checklist" tone="sage" />
        <Summary label="Completed today" value={data.completed.length} to="/checklist" tone="sage" />
        <Summary label="Overdue tasks" value={data.overdue.length} to="/checklist" tone="clay" />
        <Summary label="Time blocks today" value={data.todayBlocks.length} to="/time-block-maker" tone="blue" />
        <Summary label="Scheduled hours today" value={uniqueHours} to="/time-block-maker" />
        <Summary label="Currently learning" value={data.activeLearning.length} to="/learning-tracker" />
        <Summary label="Active projects" value={data.activeProjects.length} to="/project-and-idea-incubator" />
        <Summary label="Active roadmaps" value={data.activeRoadmaps.length} to="/roadmaps" />
        <Summary label="Skills" value={data.skillCount} to="/skill-inventory" />
        <Summary label="Life goals achieved" value={achieved} to="/bucket-list" />
      </div>
      <p className="text-xs text-neutral-600">Scheduled hours count overlapping time once. {plannedHours} hours are assigned across blocks, including overlaps. Subscription renewals are unavailable because Subscription Tracker is still a placeholder.</p>
    </section>
    <section className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-3"><h2 className="text-xl font-semibold">Today’s focus</h2>
        {actionError && <p role="alert" className="text-sm">{actionError}</p>}
        {!focus.length && <p className="text-sm text-neutral-600">No pending, high-priority, or overdue tasks.</p>}
        <ul className="divide-y divide-neutral-200">{focus.map(task => <li key={task.id} className="flex items-center gap-2 py-2 text-sm">
          <button className={button} disabled={busyTask === task.id} onClick={() => { setBusyTask(task.id); setActionError(''); void checklist.complete(task.id, true)
            .catch(error => setActionError(errorMessage(error))).finally(() => setBusyTask('')) }}>Complete</button>
          <Link className="min-w-0 flex-1 break-words underline" to={'/checklist?task=' + encodeURIComponent(task.id)}>{task.title}</Link>
          <span className="text-xs text-neutral-600">{task.data.due && task.data.due < day ? 'Overdue' : task.data.priority !== 'None' ? task.data.priority : 'Today'}</span>
        </li>)}</ul>
        {data.completed.length > 0 && <p className="text-sm">{data.completed.length} tasks completed today.</p>}
      </div>
      <div className="space-y-3"><h2 className="text-xl font-semibold">Scheduled activities</h2>
        {current && <p className="rounded border border-neutral-300 p-3 text-sm"><strong>{current.data.start <= now ? 'Current' : 'Next'}:</strong> {current.title} · {new Date(current.data.start).toLocaleTimeString(undefined, { timeStyle: 'short' })}–{new Date(current.data.end).toLocaleTimeString(undefined, { timeStyle: 'short' })}</p>}
        {!remainingBlocks.length && <p className="text-sm text-neutral-600">No remaining time blocks today.</p>}
        <ul className="divide-y divide-neutral-200">{remainingBlocks.map(block => <li key={block.id} className="flex gap-2 py-2 text-sm"><span className="shrink-0 text-neutral-600">{new Date(block.data.start).toLocaleTimeString(undefined, { timeStyle: 'short' })}</span>
          <Link to="/time-block-maker" className="min-w-0 break-words underline">{block.title}</Link><span className="text-neutral-600">{block.data.status}</span></li>)}</ul>
      </div>
    </section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Deadlines and events</h2>
      {!data.deadlines.length && <p className="text-sm text-neutral-600">No deadlines in the next 30 days or recently overdue.</p>}
      <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-left text-sm"><thead><tr className="border-b border-neutral-300"><th className="py-2">Item</th><th>Module</th><th>Type</th><th>Date</th><th>Timing</th></tr></thead>
        <tbody>{data.deadlines.map(row => <tr key={row.id} className="border-b border-neutral-100"><td className="py-2 pr-2"><Link to={row.path} className="underline">{row.title}</Link></td><td className="pr-2">{row.module}</td><td className="pr-2">{row.kind}</td><td className="pr-2">{row.day}</td>
          <td className={row.days < 0 ? 'font-semibold text-red-700' : 'text-neutral-700'}>{row.days < 0 ? `${-row.days} days overdue` : row.days === 0 ? 'Today' : `In ${row.days} days`}</td></tr>)}</tbody></table></div>
    </section>
    <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">Weekly activity</h2><select className="rounded border border-neutral-300 px-3 py-2 text-sm" aria-label="Activity period" value={rolling ? 'rolling' : 'week'} onChange={event => setRolling(event.target.value === 'rolling')}><option value="week">Current week</option><option value="rolling">Last seven days</option></select></div>
      <div className="grid gap-3 lg:grid-cols-2">
        <ChartPanel title="Checklist completions">{data.taskWeek.some(row => row.count) ? <ResponsiveContainer width="100%" height={220}><BarChart data={data.taskWeek}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" name="Completed tasks" fill="#126b4b" /></BarChart></ResponsiveContainer> : <p className="text-sm text-neutral-600">No tasks completed in this period.</p>}</ChartPanel>
        <ChartPanel title="Planned time by category" note="Hours are summed per block and category. Overlapping blocks are counted in each category; this is planned time, not actual time spent.">{data.allocationChart.length ? <ResponsiveContainer width="100%" height={220}><BarChart data={data.allocationChart} layout="vertical"><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" /><YAxis dataKey="category" type="category" width={110} /><Tooltip /><Bar dataKey="hours" name="Planned hours" fill="#299765" /></BarChart></ResponsiveContainer> : <p className="text-sm text-neutral-600">No planned time blocks in this period.</p>}</ChartPanel>
        <ChartPanel title="Completed workouts">{data.workoutWeek.some(row => row.count) ? <ResponsiveContainer width="100%" height={220}><BarChart data={data.workoutWeek}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" name="Completed sessions" fill="#67bd83" /></BarChart></ResponsiveContainer> : <p className="text-sm text-neutral-600">No completed workout sessions in this period.</p>}</ChartPanel>
        <ChartPanel title="Life goals"><p className="text-sm">{achieved} achieved · {data.goals.length - achieved} remaining</p>{data.goals.length ? <progress className="h-3 w-full accent-neutral-700" aria-label="Life goals achieved" value={achieved} max={data.goals.length} /> : <p className="text-sm text-neutral-600">No Bucket List goals saved.</p>}</ChartPanel>
      </div>
    </section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Active progress</h2><div className="grid gap-3 sm:grid-cols-2">
      <div><h3 className="font-medium">Learning</h3>{data.activeLearning.length ? data.activeLearning.slice(0, 5).map(row => <p key={row.id} className="py-1 text-sm"><Link className="underline" to={'/learning-tracker?item=' + row.id}>{row.title}</Link> · {row.data.progress}%</p>) : <p className="text-sm text-neutral-600">Nothing currently marked as learning.</p>}</div>
      <div><h3 className="font-medium">Roadmaps</h3>{data.activeRoadmaps.length ? data.activeRoadmaps.slice(0, 5).map(graph => { const value = roadmapProgress(graph); return <p key={graph.road.id} className="py-1 text-sm"><Link className="underline" to={'/roadmaps?roadmap=' + graph.road.id}>{graph.road.title}</Link> · {value.done}/{value.total} required nodes</p> }) : <p className="text-sm text-neutral-600">No active roadmaps.</p>}</div>
      <div><h3 className="font-medium">Projects</h3>{data.activeProjects.length ? data.activeProjects.slice(0, 5).map(row => <p key={row.id} className="py-1 text-sm"><Link className="underline" to={'/project-and-idea-incubator?item=' + row.id}>{row.title}</Link> · {row.data.status}{row.data.progress !== null && ` · ${row.data.progress}%`}</p>) : <p className="text-sm text-neutral-600">No projects currently building or testing.</p>}</div>
      <div><h3 className="font-medium">Bucket List</h3>{data.activeGoals.length ? data.activeGoals.slice(0, 5).map(row => <p key={row.id} className="py-1 text-sm"><Link className="underline" to={'/bucket-list?item=' + row.id}>{row.title}</Link>{row.data.progress !== null && ` · ${row.data.progress}% manual progress`}</p>) : <p className="text-sm text-neutral-600">No goals marked In Progress.</p>}</div>
    </div></section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Recent activity</h2>{data.recent.length ? <ul className="divide-y divide-neutral-200">{data.recent.map(row => <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><Link className="break-words underline" to={row.path}>{row.title}</Link><span className="text-neutral-600">{row.module} · {new Date(row.at).toLocaleDateString()}</span></li>)}</ul> : <p className="text-sm text-neutral-600">No recent saved records in these modules.</p>}</section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Quick actions</h2><div className="flex flex-wrap gap-2">{actionLinks.map(([label, path], index) => <Link key={label} to={path} className={index === 0 ? primaryButton : button}>{label}</Link>)}</div></section>
  </div>
}
