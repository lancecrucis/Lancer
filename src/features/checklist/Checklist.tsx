import { useEffect, useState } from 'react'
import { Check, RotateCcw, Trash2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { pathFor } from '../../app/registry'
import { OpenTrashButton } from '../Trash'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { library } from '../../data/library'
import { Feedback, Field, QuickAdd, useAction } from './controls'
import { localDay, type Task } from './model'
import { checklist } from './service'

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

const views = ['All', 'Today', 'No deadline'] as const
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function deadlineInput(date: string) {
  if (!date || !date.startsWith(localDay().slice(0, 4))) return date
  const [, month, day] = date.split('-').map(Number)
  return months[month - 1] + '.' + day
}

function parseDeadline(value: string) {
  const text = value.trim()
  const today = localDay()
  if (!text) return ''
  if (text.toLowerCase() === 'today') return today
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  const named = /^([a-z]{3,9})[.\s]+(\d{1,2})$/i.exec(text)
  const numeric = /^(\d{1,2})[./-](\d{1,2})$/.exec(text)
  const monthNames = ['january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december']
  const month = iso ? Number(iso[2]) : numeric ? Number(numeric[1]) : named
    ? monthNames.findIndex(name => [name, name.slice(0, 3)].includes(named[1].toLowerCase())) + 1 : 0
  const day = Number(iso?.[3] ?? numeric?.[2] ?? named?.[2])
  const year = iso?.[1] ?? today.slice(0, 4)
  const date = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
  const parsed = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error('Enter a valid date, such as Dec.12, or leave it blank.')
  }
  return date
}

function compareDeadlines(a: Task, b: Task) {
  const aDue = a.data.due
  const bDue = b.data.due
  if (aDue && bDue) return aDue.localeCompare(bDue) || a.createdAt.localeCompare(b.createdAt)
  if (aDue || bDue) return aDue ? -1 : 1
  return a.createdAt.localeCompare(b.createdAt)
}

export function Checklist() {
  const tasks = useLiveQuery(() => checklist.listTasks())
  const [params, setParams] = useSearchParams()
  const editing = params.get('task')
  const [view, setView] = useState<typeof views[number]>('All')
  const [today, setToday] = useState(localDay)
  const [completedOpen, setCompletedOpen] = useState(false)
  const [confirmation, setConfirmation] = useState<{ id: string; kind: 'trash' | 'complete' | 'reopen' }>()

  useEffect(() => {
    const refresh = () => setToday(localDay())
    const timer = window.setInterval(refresh, 15_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const action = useAction()

  function open(task: Task, field: 'title' | 'deadline') {
    setCompletedOpen(false)
    setParams({ task: task.id, field }, { replace: true })
  }

  function close() {
    setParams({}, { replace: true })
  }

  const matching = tasks?.filter(task => view === 'All' || (view === 'Today' ? task.data.due === today : !task.data.due))
  const active = matching?.filter(task => !task.data.completedAt).sort(compareDeadlines)
  const completed = matching?.filter(task => task.data.completedAt).sort((a, b) =>
    (b.data.completedAt ?? '').localeCompare(a.data.completedAt ?? ''))
  const selected = tasks?.find(task => task.id === editing)
  const target = tasks?.find(task => task.id === confirmation?.id)
  const kind = confirmation?.kind
  const ActionIcon = kind === 'trash' ? Trash2 : kind === 'reopen' ? RotateCcw : Check
  const actionLabel = kind === 'trash' ? 'Move to Trash' : kind === 'reopen' ? 'Reopen task' : 'Complete task'
  function confirmTask() {
    if (!target || !kind) return
    void action.run(async () => {
      if (kind === 'trash') await library.setTrashed('record', target.id, true)
      else await checklist.complete(target.id, kind === 'complete')
      setConfirmation(undefined)
    })
  }

  function row(task: Task) {
    const due = task.data.due
    const overdue = !task.data.completedAt && due && due < today
    return <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
      <button type="button" className="rounded border border-neutral-300 p-1.5 hover:bg-neutral-100"
        aria-label={(task.data.completedAt ? 'Reopen ' : 'Complete ') + task.title}
        title={task.data.completedAt ? 'Reopen task' : 'Complete task'} disabled={action.busy}
        onClick={() => setConfirmation({ id: task.id, kind: task.data.completedAt ? 'reopen' : 'complete' })}>
        {task.data.completedAt ? <RotateCcw size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
      </button>
      <button type="button" onClick={() => open(task, 'title')}
        className={'min-w-0 flex-1 break-words text-left underline-offset-2 hover:underline ' + (task.data.completedAt ? 'line-through' : '')}>
        {task.title}
      </button>
      <button type="button" onClick={() => open(task, 'deadline')}
        aria-label={(due ? 'Edit deadline for ' : 'Add deadline for ') + task.title}
        className="rounded px-2 py-1 text-sm hover:bg-neutral-100">
        {due ? <><time dateTime={due}>{due === today ? 'Today' : dateFormatter.format(new Date(due + 'T00:00:00'))}</time>{overdue ? ' · Overdue' : ''}</> : 'Add deadline'}
      </button>
      <button type="button" className="rounded p-2 hover:bg-neutral-100" aria-label={'Trash ' + task.title}
        title="Move to Trash" onClick={() => setConfirmation({ id: task.id, kind: 'trash' })}>
        <Trash2 size={17} aria-hidden="true" />
      </button>
    </li>
  }

  return <div className="space-y-4">
    <QuickAdd label="New task" text="Add task" busy={action.busy} add={name => action.run(() => checklist.create(name))} />
    <Feedback error={action.error} />
    <div role="group" aria-label="Filter tasks" className="flex flex-wrap gap-2">
      {views.map(option => <button key={option} type="button" aria-pressed={view === option}
        className={button + ' aria-pressed:bg-neutral-200'} onClick={() => setView(option)}>{option}</button>)}
    </div>
    {!tasks && <p role="status">Loading tasks…</p>}
    {active && (active.length ? <ul aria-label="Tasks" className="divide-y divide-neutral-200 border-y border-neutral-200">{active.map(row)}</ul> :
      <p className="border-t border-neutral-200 pt-3 text-sm text-neutral-600">{view === 'Today' ? 'No open tasks due today.' : view === 'No deadline' ? 'No open tasks without a deadline.' : 'No open tasks.'}</p>)}
    {completed && <button type="button" className={button} onClick={() => setCompletedOpen(true)}>
      <Check size={16} aria-hidden="true" /> Completed ({completed.length})
    </button>}
    {completedOpen && !target && <Modal title="Completed tasks" close={() => setCompletedOpen(false)}>
      {completed?.length ? <ul aria-label="Completed tasks" className="divide-y divide-neutral-200">{completed.map(row)}</ul> :
        <p className="text-sm text-neutral-600">No completed tasks in this view.</p>}
    </Modal>}
    <OpenTrashButton />
    {selected && <EditTask key={selected.id + params.get('field')} task={selected}
      focusDeadline={params.get('field') === 'deadline'} close={close} />}
    {target && kind && <Modal key={kind + target.id} title={kind === 'trash' ? 'Move task to Trash?' : actionLabel + '?'}
      close={() => { if (!action.busy) setConfirmation(undefined) }}>
      <p className="mb-4 break-words">
        {kind === 'trash' ? <>Move <strong>{target.title}</strong> to Trash? You can restore it later.</> :
          kind === 'reopen' ? <>Move <strong>{target.title}</strong> back to your open tasks?</> :
          <>Mark <strong>{target.title}</strong> as complete?</>}
      </p>
      <Feedback error={action.error} />
      <div className="flex flex-wrap gap-2">
        <button className={button} type="button" autoFocus disabled={action.busy} onClick={() => setConfirmation(undefined)}>Cancel</button>
        {kind === 'trash' ? <TrashButton disabled={action.busy} onClick={confirmTask} label={'Move ' + target.title + ' to Trash'} /> :
          <button className={button} type="button" disabled={action.busy} onClick={confirmTask}>
            <ActionIcon size={16} aria-hidden="true" /> {actionLabel}
          </button>}
      </div>
    </Modal>}
    {tasks && editing && !selected && <p role="status">This task is unavailable. It may be in Trash.</p>}
  </div>
}

function EditTask({ task, focusDeadline, close }: { task: Task; focusDeadline: boolean; close: () => void }) {
  const action = useAction()
  const initialDeadline = deadlineInput(task.data.due)
  const [deadline, setDeadline] = useState(initialDeadline)
  return <Modal title="Edit task" close={() => { if (!action.busy) close() }}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      void action.run(async () => {
        await checklist.editBasics(task.id, String(fields.get('title') ?? ''), deadline === initialDeadline ? task.data.due : parseDeadline(deadline))
        close()
      })
    }}>
      <Field label="Task title"><input name="title" className={input} defaultValue={task.title} required autoFocus={!focusDeadline} /></Field>
      <Field label="Deadline (optional)"><input className={input} placeholder="Dec.12" value={deadline}
        autoFocus={focusDeadline} onChange={event => setDeadline(event.target.value)} /></Field>
      <p className="text-xs text-neutral-600">Enter a month and day. The current year is added automatically.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => setDeadline('Today')}>Today</button>
        <button type="button" className={button} onClick={() => setDeadline('')}>No deadline</button>
      </div>
      <Feedback error={action.error} />
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={action.busy}>Save task</button>
        {task.data.roadmapSource && <Link className={button} to={pathFor('roadmaps') + '?' + new URLSearchParams({
          roadmap: task.data.roadmapSource.roadmapId, node: task.data.roadmapSource.nodeId,
        })}>Open roadmap node</Link>}
      </div>
    </form>
  </Modal>
}





