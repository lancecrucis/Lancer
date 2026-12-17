import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import FullCalendar from '@fullcalendar/react'
import type { DatesSetArg, EventChangeArg, EventInput, FormatterInput } from '@fullcalendar/core'
import interaction, { Draggable, type DropArg } from '@fullcalendar/interaction'
import timeGrid from '@fullcalendar/timegrid'
import dayGrid from '@fullcalendar/daygrid'
import { ChevronLeft, ChevronRight, Plus, Settings } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input } from '../../app/ui'
import { OpenTrashButton } from '../Trash'
import { Feedback, Field } from '../checklist/controls'
import { checklist } from '../checklist/service'
import { learningItems } from '../knowledge/model'
import { workouts } from '../workouts/service'
import { opportunities } from '../opportunities/service'
import { projects } from '../projects/service'
import { media } from '../media/service'
import { roadmaps } from '../roadmaps/service'
import { visibleGraph } from '../roadmaps/model'
import { BlockForm, ConflictDialog, OptionsDialog, useScheduleEditor } from './Editing'
import { CopySchedule, Templates } from './Templates'
import {
  allocation, at, clock, dayRange, defaults, draftOf, emptyActivity, hexColor, localDay,
  minuteOf, minutesBetween, monday, type Activity, type Block, type Draft, type Preferences,
} from './model'
import { scheduler } from './service'

const plugins = [timeGrid, dayGrid, interaction]
const views = { Day: 'timeGridDay', Week: 'timeGridWeek', Month: 'dayGridMonth' } as const
const labels = Object.keys(views) as (keyof typeof views)[]
const duration = (minute: number) => ({ minutes: minute })
const noTasks: Awaited<ReturnType<typeof checklist.listTasks>> = []
const noCategories: Awaited<ReturnType<typeof scheduler.categories>> = []
const noBlocks: Block[] = []

function contrast(color: string) {
  const rgb = color.slice(1).match(/../g)?.map(part => parseInt(part, 16) / 255) ?? [0, 0, 0]
  const linear = rgb.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722 > 0.179 ? '#000000' : '#ffffff'
}
function hours(minutes: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(minutes / 60) + ' h'
}
function planningRange(day: string, prefs: Preferences) {
  const range = dayRange(day)
  return {
    start: prefs.visibleStart === 0 ? range.start : new Date(day + 'T' + clock(prefs.visibleStart) + ':00').getTime(),
    end: prefs.visibleEnd === 1440 ? range.end : new Date(day + 'T' + clock(prefs.visibleEnd) + ':00').getTime(),
  }
}
function suitableStart(day: string, prefs: Preferences) {
  const preferred = day === localDay() ? Math.ceil(minuteOf(new Date()) / prefs.step) * prefs.step : 9 * 60
  const lower = prefs.visibleStart
  const upper = Math.max(lower, prefs.visibleEnd - prefs.step)
  try { return at(day, Math.max(lower, Math.min(upper, preferred))) } catch { return dayRange(day).start }
}
function initialDraft(day: string, prefs: Preferences, activity: Activity = emptyActivity, start?: number, end?: number): Draft {
  const began = start ?? suitableStart(day, prefs)
  return { ...activity, start: began, end: end ?? began + 60 * 60_000, status: 'Planned' }
}

export function TimeBlockMaker() {
  const calendar = useRef<FullCalendar>(null)
  const taskPanel = useRef<HTMLUListElement>(null)
  const [day, setDay] = useState(localDay)
  const [view, setView] = useState<keyof typeof views>('Day')
  const [display, setDisplay] = useState(() => dayRange(localDay()))
  const [category, setCategory] = useState('')
  const [dialog, setDialog] = useState<'settings' | 'templates' | 'copy' | 'yesterday'>()
  const [params, setParams] = useSearchParams()
  const learningRequest = params.get('learning')
  const workoutRequest = params.get('workout')
  const opportunityRequest = params.get('opportunity')
  const opportunityPurpose = params.get('purpose') ?? 'Preparation'
  const projectRequest = params.get('project')
  const mediaRequest = params.get('media')
  const [localEditor, setEditor] = useState<{ draft: Draft; block?: Block }>()
  const [roadId, setRoadId] = useState('')
  const [message, setMessage] = useState('')
  const action = useScheduleEditor()

  const prefs = useLiveQuery(() => scheduler.preferences()) ?? defaults
  const learningId = localEditor?.draft.learningItemId ?? learningRequest
  const linkedLearning = useLiveQuery(async () => learningId ? await learningItems.read(learningId) ?? null : null, [learningId])
  const workoutId = localEditor?.draft.workoutRoutineId ?? workoutRequest
  const linkedWorkout = useLiveQuery(async () => workoutId ? (await workouts.routines()).find(item => item.id === workoutId) ?? null : null, [workoutId])
  const opportunityId = localEditor?.draft.opportunityId ?? opportunityRequest
  const linkedOpportunity = useLiveQuery(async () => opportunityId ? await opportunities.read(opportunityId).catch(() => null) : null, [opportunityId])
  const projectId = localEditor?.draft.projectId ?? projectRequest
  const linkedProject = useLiveQuery(async () => projectId ? await projects.read(projectId).catch(() => null) : null, [projectId])
  const mediaId = localEditor?.draft.mediaId ?? mediaRequest
  const linkedMedia = useLiveQuery(async () => mediaId ? await media.read(mediaId).catch(() => null) : null, [mediaId])
  const requestedLearning = learningRequest && linkedLearning?.id === learningRequest ? linkedLearning : null
  const requestedWorkout = workoutRequest && linkedWorkout?.id === workoutRequest ? linkedWorkout : null
  const requestedOpportunity = opportunityRequest && linkedOpportunity?.id === opportunityRequest ? linkedOpportunity : null
  const requestedProject = projectRequest && linkedProject?.id === projectRequest ? linkedProject : null
  const requestedMedia = mediaRequest && linkedMedia?.id === mediaRequest ? linkedMedia : null
  const editor = localEditor ?? (requestedLearning ? {
    block: undefined,
    draft: initialDraft(day, prefs, { ...emptyActivity, title: requestedLearning.title,
      description: requestedLearning.data.description, learningItemId: requestedLearning.id }),
  } : requestedWorkout ? { block: undefined, draft: initialDraft(day, prefs, { ...emptyActivity,
    title: requestedWorkout.title, description: requestedWorkout.data.description, workoutRoutineId: requestedWorkout.id }) } :
    requestedOpportunity ? { block: undefined, draft: initialDraft(
      ('interviews' in requestedOpportunity.data && opportunityPurpose === 'Interview' ? requestedOpportunity.data.interviews[0] :
        'start' in requestedOpportunity.data && opportunityPurpose === 'Event participation' ? requestedOpportunity.data.start : '')?.slice(0, 10) || day,
      prefs, { ...emptyActivity, title: opportunityPurpose + ': ' + requestedOpportunity.title,
        description: requestedOpportunity.data.description, opportunityId: requestedOpportunity.id, opportunityPurpose }) } :
    requestedProject ? { block: undefined, draft: initialDraft(requestedProject.data.target || day, prefs,
      { ...emptyActivity, title: (params.get('purpose') ?? 'Development') + ': ' + requestedProject.title,
        description: requestedProject.data.description, projectId: requestedProject.id,
        projectPurpose: params.get('purpose') ?? 'Development' }) } :
    requestedMedia ? { block: undefined, draft: initialDraft(day, prefs,
      { ...emptyActivity, title: (requestedMedia.moduleId === 'watchlist' ? 'Watch: ' : 'Read: ') + requestedMedia.title,
        description: requestedMedia.data.description, mediaId: requestedMedia.id }) } : undefined)
  function closeEditor() {
    setEditor(undefined)
    if (learningRequest || workoutRequest || opportunityRequest || projectRequest || mediaRequest) setParams({}, { replace: true })
  }
  const categories = useLiveQuery(() => scheduler.categories()) ?? noCategories
  const allTasks = useLiveQuery(() => checklist.listTasks()) ?? noTasks
  const incomplete = allTasks.filter(task => !task.data.completedAt)
  const roads = useLiveQuery(() => roadmaps.list())
  const graph = useLiveQuery(async () => roadId ? await roadmaps.read(roadId) : undefined, [roadId])
  const linkedRoad = useLiveQuery(async () => editor?.draft.roadmapId ? await roadmaps.read(editor.draft.roadmapId) : undefined,
    [editor?.draft.roadmapId])
  const nodes = graph && graph.road.id === roadId ? visibleGraph(graph).nodes.filter(node =>
    node.id !== graph.road.data.rootId && ['Milestone', 'Topic', 'Task'].includes(node.data.type) && node.data.status !== 'Completed') : []
  const week = dayRange(monday(day), 7)
  const selectedDay = dayRange(day)
  const readStart = Math.min(display.start, week.start, selectedDay.start)
  const readEnd = Math.max(display.end, week.end, selectedDay.end)
  const blocks = useLiveQuery(() => scheduler.range({ start: readStart, end: readEnd }), [readStart, readEnd]) ?? noBlocks
  const categoryById = useMemo(() => new Map(categories.map(entry => [entry.id, entry])), [categories])
  const blockById = useMemo(() => new Map(blocks.map(block => [block.id, block])), [blocks])

  const events = useMemo<EventInput[]>(() => blocks.filter(block => !category || block.data.categoryId === category)
    .map(block => {
      const definition = categoryById.get(block.data.categoryId)
      const chosen = block.data.color || definition?.data.color || '#404040'
      const backgroundColor = hexColor(chosen) ? chosen : '#404040'
      return {
        id: block.id, title: block.title, start: block.data.start, end: block.data.end, allDay: false, interactive: true,
        backgroundColor, borderColor: backgroundColor, textColor: contrast(backgroundColor),
        extendedProps: { status: block.data.status },
      }
    }), [blocks, category, categoryById])

  useEffect(() => {
    if (!taskPanel.current) return
    const drag = new Draggable(taskPanel.current, { itemSelector: '[data-task-drag]', eventData: { create: false } })
    return () => drag.destroy()
  }, [])

  function setDates(info: DatesSetArg) {
    const api = calendar.current?.getApi()
    if (!api) return
    setDay(localDay(api.getDate()))
    setDisplay(previous => previous.start === info.start.getTime() && previous.end === info.end.getTime()
      ? previous : { start: info.start.getTime(), end: info.end.getTime() })
    const now = new Date()
    if (info.view.type !== views.Month && now >= info.start && now < info.end) {
      const near = Math.max(prefs.visibleStart, Math.min(prefs.visibleEnd - prefs.step, minuteOf(now) - 60))
      api.scrollToTime(duration(near))
    }
  }

  function begin(activity = emptyActivity, date = day, start?: number, end?: number) {
    setMessage('')
    setEditor({ draft: initialDraft(date, prefs, activity, start, end) })
  }

  function dropTask(info: DropArg) {
    const id = info.draggedEl.dataset.taskDrag
    const task = incomplete.find(item => item.id === id)
    if (!task) return
    begin({ ...emptyActivity, title: task.title, description: task.data.description, taskId: task.id },
      localDay(info.date), info.allDay ? undefined : info.date.getTime())
  }

  function commitMove(info: EventChangeArg) {
    const old = blockById.get(info.event.id)
    const start = info.event.start?.getTime()
    const end = info.event.end?.getTime()
    // Dexie is authoritative. Only the persisted change repositions the event.
    info.revert()
    if (action.busy || !old || start === undefined) return
    let proposed = { ...draftOf(old), start, end: end ?? start + old.data.end - old.data.start }
    if (info.event.allDay) {
      const newStart = at(localDay(start), minuteOf(old.data.start))
      proposed = { ...proposed, start: newStart, end: newStart + old.data.end - old.data.start }
    }
    setMessage('')
    action.run(approval => scheduler.saveBlock(proposed, old, null, 'occurrence', display, approval))
  }

  function scheduleTask(id: string) {
    const task = incomplete.find(item => item.id === id)
    if (task) begin({ ...emptyActivity, title: task.title, description: task.data.description, taskId: id })
  }
  function scheduleNode(id: string) {
    const node = nodes.find(item => item.id === id)
    if (node) begin({ ...emptyActivity, title: node.title, description: node.data.description, roadmapId: roadId, nodeId: id })
  }

  const dayStats = allocation(blocks, selectedDay, planningRange(day, prefs))
  const weekly = allocation(blocks, week, week)
  const format: FormatterInput = { hour: 'numeric', minute: '2-digit', hour12: !prefs.hour24, meridiem: 'short' }
  const currentLinkedNode = linkedRoad && visibleGraph(linkedRoad).nodes.find(node => node.id === editor?.draft.nodeId)
  const linkedTask = allTasks.find(task => task.id === editor?.draft.taskId)
  const currentTime = Date.now()
  const showToday = currentTime >= display.start && currentTime < display.end
  const scrollMinute = Math.max(prefs.visibleStart, Math.min(prefs.visibleEnd - prefs.step,
    showToday ? minuteOf(currentTime) - 60 : 420))
  const status = action.busy ? 'Saving…' : message || (action.saved ? 'Saved.' : '')

  return <div className="space-y-4">
    <div className="flex flex-wrap items-end gap-2">
      <button className={button} onClick={() => begin()}><Plus size={16} /> Add Time Block</button>
      <button className={button} onClick={() => setDialog('templates')}>Templates</button>
      <button className={button} onClick={() => setDialog('copy')}>Copy schedule</button>
      <button className={button} onClick={() => setDialog('yesterday')}>Repeat yesterday</button>
      <button className={button} onClick={() => setDialog('settings')}><Settings size={16} /> Calendar settings</button>
      <OpenTrashButton />
    </div>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Calendar navigation">
        <button className={button} aria-label="Previous date" onClick={() => calendar.current?.getApi().prev()}><ChevronLeft size={17} /></button>
        <button className={button} aria-label="Next date" onClick={() => calendar.current?.getApi().next()}><ChevronRight size={17} /></button>
        <button className={button} onClick={() => calendar.current?.getApi().today()}>Today</button>
        <input className="rounded border border-neutral-300 px-2 py-2 text-sm" type="date" aria-label="Calendar date"
          value={day} onChange={event => {
            if (event.target.value) calendar.current?.getApi().gotoDate(event.target.value)
          }} />
      </div>
      <div className="flex gap-1" role="group" aria-label="Calendar views">
        {labels.map(value => <button key={value} className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={view === value}
          onClick={() => {
            calendar.current?.getApi().changeView(views[value])
            setView(value)
          }}>{value}</button>)}
      </div>
    </div>
    <Field label="Filter activity category"><select className={input + ' max-w-64'} value={category}
      onChange={event => setCategory(event.target.value)}>
      <option value="">All categories</option>{categories.filter(entry => !entry.deletedAt || entry.id === category).map(entry =>
        <option key={entry.id} value={entry.id}>{entry.title}{entry.deletedAt ? ' (in Trash)' : ''}</option>)}
    </select></Field>
    <p aria-live="polite" className="text-sm text-neutral-600">{status}</p>
    <Feedback error={action.error} />

    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_15rem]">
      <section aria-label="Schedule calendar" className="min-w-0 overflow-auto rounded-lg border border-neutral-300 bg-white p-2
        [--fc-border-color:var(--color-neutral-200)] [--fc-now-indicator-color:var(--color-neutral-900)]
        [--fc-today-bg-color:var(--color-neutral-100)] [--fc-highlight-color:var(--color-neutral-200)]">
        <div className={view === 'Week' ? 'min-w-[34rem]' : 'min-w-0'}>
          <FullCalendar ref={calendar} plugins={plugins} initialView={views.Day} timeZone="local" firstDay={1} headerToolbar={false}
            allDaySlot={false} slotEventOverlap={false} nowIndicator selectable selectMirror editable droppable scrollTimeReset
            slotMinTime={duration(prefs.visibleStart)} slotMaxTime={duration(prefs.visibleEnd)}
            slotDuration={duration(prefs.step)} snapDuration={duration(prefs.step)}
            scrollTime={duration(scrollMinute)}
            slotLabelFormat={format} eventTimeFormat={format} datesSet={setDates}
            height="min(68dvh, 800px)" dayMaxEvents displayEventEnd forceEventDuration defaultTimedEventDuration="01:00"
            events={events} eventClassNames={event => event.event.extendedProps.status === 'Completed' ? ['opacity-70', 'line-through'] :
              event.event.extendedProps.status === 'Skipped' ? ['opacity-50'] : []}
            eventContent={info => <span className="block truncate px-0.5 text-[11px]">
              {info.event.extendedProps.status === 'Completed' ? '✓ ' : info.event.extendedProps.status === 'Skipped' ? '× ' :
                info.event.extendedProps.status === 'In Progress' ? '● ' : ''}
              {info.timeText ? info.timeText + ' ' : ''}{info.event.title}
            </span>}
            eventClick={info => {
              const block = blockById.get(info.event.id)
              if (block) { setMessage(''); setEditor({ block, draft: draftOf(block) }) }
            }}
            select={info => {
              calendar.current?.getApi().unselect()
              begin(emptyActivity, localDay(info.start), info.allDay ? undefined : info.start.getTime(),
                info.allDay ? undefined : info.end.getTime())
            }}
            eventDrop={commitMove} eventResize={commitMove} drop={dropTask} />
        </div>
      </section>
      <aside className="space-y-3">
        <section aria-label="Checklist scheduling" className="rounded-lg border border-neutral-200 p-3">
          <h2 className="font-semibold">Checklist tasks</h2>
          <p className="mb-2 text-xs text-neutral-600">Drag a task to the calendar or choose Schedule.</p>
          <ul ref={taskPanel} className="max-h-56 divide-y divide-neutral-200 overflow-auto">
            {incomplete.map(task => <li data-task-drag={task.id} key={task.id}
              className="flex cursor-grab items-center justify-between gap-2 py-2 text-sm">
              <span className="break-words">{task.title}</span>
              <button className={button} onClick={() => scheduleTask(task.id)}>Schedule</button>
            </li>)}
          </ul>
          {!incomplete.length && <p className="text-sm text-neutral-600">No incomplete tasks.</p>}
        </section>
        <section aria-label="Roadmap scheduling" className="space-y-2 rounded-lg border border-neutral-200 p-3">
          <h2 className="font-semibold">Roadmap nodes</h2>
          <Field label="Roadmap"><select className={input} value={roadId} onChange={event => setRoadId(event.target.value)}>
            <option value="">Choose a roadmap</option>{roads?.filter(road => !road.data.archived).map(road =>
              <option key={road.id} value={road.id}>{road.title}</option>)}
          </select></Field>
          <ul className="max-h-56 divide-y divide-neutral-200 overflow-auto">
            {nodes.map(node => {
              const allocated = blocks.filter(block => block.data.nodeId === node.id && block.data.status !== 'Skipped')
                .reduce((sum, block) => sum + minutesBetween(Math.max(display.start, block.data.start), Math.min(display.end, block.data.end)), 0)
              return <li key={node.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="break-words">{node.title}<span className="block text-xs text-neutral-600">{hours(allocated)} in this view</span></span>
                <button className={button} onClick={() => scheduleNode(node.id)}>Schedule</button>
              </li>
            })}
          </ul>
          {roadId && !nodes.length && <p className="text-sm text-neutral-600">No incomplete milestones, topics, or tasks.</p>}
        </section>
      </aside>
    </div>

    <section aria-label="Time allocation" className="space-y-2 border-t border-neutral-200 pt-3">
      <h2 className="font-semibold">Time allocation · {day}</h2>
      <p className="text-xs text-neutral-600">Durations are scheduled time. Unallocated time counts overlaps once.</p>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {[
          ['Planned', hours(dayStats.planned)], ['Completed duration', hours(dayStats.done)],
          ['Remaining planned', hours(dayStats.planned - dayStats.done)], ['Unallocated in visible hours', hours(dayStats.available)],
          ['Completed blocks', dayStats.completed], ['Remaining blocks', dayStats.remaining],
          ['Daily completion', dayStats.percent + '%'], ['Weekly planned', hours(weekly.planned)],
        ].map(([label, value]) => <div key={label}><dt className="text-xs text-neutral-600">{label}</dt><dd className="font-medium">{value}</dd></div>)}
      </dl>
      <progress className="h-2 w-36 accent-neutral-900" aria-label="Daily completion" max={100} value={dayStats.percent} />
      {dayStats.categories.size > 0 && <ul aria-label="Time per category" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {[...dayStats.categories].map(([id, time]) => <li key={id}>{categoryById.get(id)?.title ?? (id ? 'Unavailable category' : 'No category')}: {hours(time)}</li>)}
      </ul>}
    </section>

    {learningRequest && linkedLearning === null && <p role="status">This learning item is unavailable.</p>}
    {workoutRequest && linkedWorkout === null && <p role="status">This routine is unavailable.</p>}
    {opportunityRequest && linkedOpportunity === null && <p role="status">This opportunity is unavailable.</p>}
    {projectRequest && linkedProject === null && <p role="status">This project is unavailable.</p>}
    {mediaRequest && linkedMedia === null && <p role="status">This title is unavailable.</p>}
    {editor && <BlockForm key={editor.block?.id ?? editor.draft.learningItemId ?? editor.draft.workoutRoutineId ?? editor.draft.opportunityId ?? editor.draft.projectId ?? editor.draft.mediaId ?? editor.draft.start} {...editor} categories={categories}
      links={{ task: linkedTask?.title, node: currentLinkedNode?.title, learning: linkedLearning?.title, workout: linkedWorkout?.title,
        opportunity: linkedOpportunity ? { title: linkedOpportunity.title, module: linkedOpportunity.moduleId } : undefined,
        project: linkedProject?.title, media: linkedMedia ? { title: linkedMedia.title, module: linkedMedia.moduleId } : undefined }}
      busy={action.busy} error={action.error} close={closeEditor}
      save={(draft, rule, scope) => action.run(async approval => {
        await scheduler.saveBlock(draft, editor.block ?? null, rule, scope, display, approval)
        if (learningRequest || workoutRequest || opportunityRequest || projectRequest || mediaRequest) calendar.current?.getApi().gotoDate(new Date(draft.start))
        closeEditor()
      })}
      duplicate={date => action.run(async approval => {
        if (!editor.block) return
        await scheduler.duplicate(editor.block, date, approval)
        setMessage('Activity copied.')
        closeEditor()
      })}
      trash={() => action.run(async () => {
        if (!editor.block) return
        await scheduler.trashBlock(editor.block)
        setMessage('Activity moved to Trash.')
        closeEditor()
      })} />}
    {dialog === 'settings' && <OptionsDialog prefs={prefs} categories={categories} close={() => setDialog(undefined)} />}
    {dialog === 'templates' && <Templates anchor={day} categories={categories} run={action.run} busy={action.busy}
      error={action.error} close={() => setDialog(undefined)} />}
    {(dialog === 'copy' || dialog === 'yesterday') && <CopySchedule anchor={day} yesterday={dialog === 'yesterday'}
      run={action.run} busy={action.busy} error={action.error} close={() => setDialog(undefined)} />}
    {action.conflicts && <ConflictDialog warning={action.conflicts} cancel={action.cancel}
      accept={action.accept} busy={action.busy} error={action.error} />}
  </div>
}





