import { useState } from 'react'
import { Link } from 'react-router'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { pathFor } from '../../app/registry'
import { Feedback, Field, useAction } from '../checklist/controls'
import { itemPath } from '../knowledge/model'
import { RecordFiles } from '../capture/Shared'
import { library } from '../../data/library'
import {
  clock, draftOf, increments, localDay, localInput, minutes, readInput, repeats, states, weekdays,
  type Block, type Category, type Draft, type Preferences, type Rule, type Scope, type Status,
} from './model'
import { ScheduleConflict, scheduler } from './service'

export type ScheduleJob = (approval?: string) => Promise<unknown>
export type RunSchedule = (job: ScheduleJob) => void

export function useScheduleEditor() {
  const action = useAction()
  const [pending, setPending] = useState<{ job: ScheduleJob; warning: ScheduleConflict }>()
  const [saved, setSaved] = useState(false)
  function execute(job: ScheduleJob, approval?: string) {
    void action.run(async () => {
      setSaved(false)
      try {
        await job(approval)
        setPending(undefined)
        setSaved(true)
      } catch (error) {
        if (error instanceof ScheduleConflict) setPending({ job, warning: error })
        else throw error
      }
    })
  }
  return { ...action, saved, run: execute, conflicts: pending?.warning, cancel: () => setPending(undefined),
    accept: () => { if (pending) execute(pending.job, pending.warning.approval) } }
}

function conflictTime(value: number) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function ConflictDialog({ warning, cancel, accept, busy, error }: {
  warning: ScheduleConflict; cancel: () => void; accept: () => void; busy: boolean; error: string
}) {
  return <Modal title="Review overlapping activities" close={() => { if (!busy) cancel() }}>
    <p className="text-sm mb-2">Review these overlaps before saving. Existing activities stay in place.</p>
    <ul className="divide-y divide-neutral-200">
      {warning.conflicts.slice(0, 20).map(({ activity, other }, index) => <li key={index} className="py-2 text-sm">
        <p><strong>{activity.title}</strong> · {conflictTime(activity.start)} to {conflictTime(activity.end)}</p>
        <p><strong>{other.title}</strong> · {conflictTime(other.start)} to {conflictTime(other.end)}</p>
      </li>)}
    </ul>
    {warning.conflicts.length > 20 && <p className="text-sm">{warning.conflicts.length - 20} additional overlaps.</p>}
    <Feedback error={error} />
    <div className="mt-3 flex flex-wrap gap-2">
      <button className={button} autoFocus disabled={busy} onClick={cancel}>Cancel</button>
      <button className={button} disabled={busy} onClick={accept}>Save with overlaps</button>
    </div>
  </Modal>
}

export function CategoryOptions({ categories, selected }: { categories: Category[]; selected?: string }) {
  return <>
    <option value="">No category</option>
    {categories.filter(category => !category.deletedAt || category.id === selected).map(category =>
      <option key={category.id} value={category.id}>{category.title}{category.deletedAt ? ' (in Trash)' : ''}</option>)}
    {selected && !categories.some(category => category.id === selected) && <option value={selected}>Unavailable category</option>}
  </>
}

export function BlockForm({ block, draft, categories, links, close, save, trash, duplicate, busy, error }: {
  block?: Block; draft: Draft; categories: Category[]; close: () => void; busy: boolean; error: string
  links: { task?: string; node?: string; learning?: string; workout?: string; opportunity?: { title: string; module: string }; project?: string; media?: { title: string; module: 'watchlist' | 'reading-shelf' } }
  save: (draft: Draft, rule: Rule | null, scope: Scope) => void
  trash: () => void; duplicate: (day: string) => void
}) {
  const initial = block ? draftOf(block) : draft
  const initialRule = block?.series?.data.rule
  const [scope, setScope] = useState<Scope>('occurrence')
  const [repeat, setRepeat] = useState<Rule['type'] | ''>(initialRule?.type ?? '')
  const [override, setOverride] = useState(!!initial.color)
  const [copyDay, setCopyDay] = useState(localDay(initial.start))
  const [confirmTrash, setConfirmTrash] = useState(false)
  const [formError, setFormError] = useState('')
  const canSetRule = !block?.data.origin || Boolean(block.series && scope !== 'occurrence')
  const taskPath = initial.taskId ? pathFor('checklist') + '?task=' + encodeURIComponent(initial.taskId) : null
  const nodePath = initial.roadmapId && initial.nodeId ? pathFor('roadmaps') + '?' + new URLSearchParams({
    roadmap: initial.roadmapId, node: initial.nodeId,
  }) : null

  return <Modal title={block ? 'Edit time block' : 'Add time block'} close={() => { if (!busy) close() }}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const value = (field: string) => String(data.get(field) ?? '')
      setFormError('')
      try {
        const start = value('start') === localInput(initial.start) ? initial.start : readInput(value('start'))
        const end = initial.mediaId ? start + Number(value('duration')) * 60_000 :
          value('end') === localInput(initial.end) ? initial.end : readInput(value('end'))
        save({ ...initial, title: value('title'), description: value('description'), start, end,
          categoryId: value('category'), color: override ? value('color') : '', status: value('status') as Status },
        canSetRule && repeat ? {
          type: repeat, interval: repeat === 'Custom interval' ? Number(value('interval')) : 1,
          weekdays: data.getAll('weekday').map(Number), until: value('until'),
        } : null, scope)
      } catch (error) { setFormError(error instanceof Error ? error.message : String(error)) }
    }}>
      <Field label="Activity title"><input className={input} name="title" defaultValue={initial.title} autoFocus required /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Start"><input className={input} name="start" type="datetime-local" defaultValue={localInput(initial.start)} required /></Field>
        {initial.mediaId ? <Field label="Planned duration (minutes)"><input className={input} name="duration" type="number" min="1" step="1" defaultValue={Math.round((initial.end - initial.start) / 60_000)} required /></Field> :
          <Field label="End"><input className={input} name="end" type="datetime-local" defaultValue={localInput(initial.end)} required /></Field>}
        <Field label="Category"><select className={input} name="category" defaultValue={initial.categoryId}>
          <CategoryOptions categories={categories} selected={initial.categoryId} />
        </select></Field>
        <Field label="Status"><select className={input} name="status" defaultValue={initial.status}>
          {states.map(state => <option key={state}>{state}</option>)}
        </select></Field>
      </div>
      <Field label="Description"><textarea className={input} name="description" rows={2} defaultValue={initial.description} /></Field>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex gap-2"><input type="checkbox" checked={override} onChange={event => setOverride(event.target.checked)} />Override category color</label>
        {override && <input type="color" aria-label="Activity color" name="color" defaultValue={initial.color || '#404040'} />}
      </div>
      {block?.series && <Field label="Edit recurring activity"><select className={input} value={scope} onChange={event => setScope(event.target.value as Scope)}>
        <option value="occurrence">This occurrence only</option>
        <option value="future">This and future occurrences</option>
        <option value="series">Entire recurring series</option>
      </select></Field>}
      {canSetRule && <div className="space-y-2">
        <Field label="Repeat"><select className={input} value={repeat} onChange={event => setRepeat(event.target.value as Rule['type'] | '')}>
          {!block?.series && <option value="">Does not repeat</option>}
          {repeats.map(item => <option key={item}>{item}</option>)}
        </select></Field>
        {repeat === 'Custom interval' && <Field label="Repeat every (days)">
          <input name="interval" type="number" className={input} min={1} max={3650} defaultValue={initialRule?.interval ?? 1} required />
        </Field>}
        {repeat === 'Selected days' && <fieldset className="flex flex-wrap gap-2 text-sm">
          <legend className="font-medium">Repeat on</legend>
          {weekdays.map((day, index) => <label key={day} className="flex gap-1">
            <input name="weekday" type="checkbox" value={index} defaultChecked={initialRule?.weekdays.includes(index)} />{day}
          </label>)}
        </fieldset>}
        {repeat && <Field label="Repeat through"><input name="until" type="date" className={input} defaultValue={initialRule?.until ?? ''} /></Field>}
      </div>}
      {taskPath && (links.task ? <Link to={taskPath} className="block text-sm underline">Open Checklist task: {links.task}</Link> :
        <p className="text-sm text-neutral-600">Linked Checklist task is unavailable.</p>)}
      {nodePath && (links.node ? <Link to={nodePath} className="block text-sm underline">Open roadmap node: {links.node}</Link> :
        <p className="text-sm text-neutral-600">Linked roadmap node is unavailable.</p>)}
      {initial.learningItemId && (links.learning ?
        <Link to={itemPath('learning-tracker', initial.learningItemId)} className="block text-sm underline">Open learning item: {links.learning}</Link> :
        <p className="text-sm text-neutral-600">Linked learning item is unavailable.</p>)}
      {initial.workoutRoutineId && (links.workout ?
        <Link to={pathFor('workout-tracker')} className="block text-sm underline">Open workout routine: {links.workout}</Link> :
        <p className="text-sm text-neutral-600">Linked workout routine is unavailable.</p>)}
      {initial.opportunityId && (links.opportunity ?
        <Link to={itemPath(links.opportunity.module, initial.opportunityId)} className="block text-sm underline">Open opportunity: {links.opportunity.title}</Link> :
        <p className="text-sm text-neutral-600">Linked opportunity is unavailable.</p>)}
      {initial.projectId && (links.project ? <Link to={itemPath('project-and-idea-incubator', initial.projectId)} className="block text-sm underline">Open project: {links.project}</Link> :
        <p className="text-sm text-neutral-600">Linked project is unavailable.</p>)}
      {initial.mediaId && (links.media ? <Link to={pathFor(links.media.module) + '?item=' + encodeURIComponent(initial.mediaId)} className="block text-sm underline">Open title: {links.media.title}</Link> :
        <p className="text-sm text-neutral-600">Linked title is unavailable.</p>)}
      <Feedback error={formError || error} />
      <button className={button} disabled={busy}>Save time block</button>
    </form>
    {block && <div className="mt-4 space-y-3 border-t border-neutral-200 pt-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Copy activity to date"><input type="date" className={input} value={copyDay} onChange={event => setCopyDay(event.target.value)} /></Field>
        <button className={button} disabled={busy || !copyDay} onClick={() => duplicate(copyDay)}>Copy activity</button>
        <button className={button} disabled={busy} onClick={() => duplicate(localDay(initial.start))}>Duplicate</button>
        <TrashButton className={button} disabled={busy} onClick={() => setConfirmTrash(true)} label="Move to Trash" />
      </div>
      {!block.virtual ? <RecordFiles id={block.id} /> :
        <p className="text-sm text-neutral-600">Save this occurrence to attach files.</p>}
    </div>}
    {confirmTrash && <Modal title="Move time block to Trash?" close={() => setConfirmTrash(false)}>
      <p className="mb-3">Move {block?.title} to Trash? You can restore it later.</p>
      <Feedback error={error} />
      <TrashButton className={button} disabled={busy} onClick={() => { setConfirmTrash(false); trash() }} label="Move time block to Trash" />
    </Modal>}
  </Modal>
}

export function OptionsDialog({ prefs, categories, close }: {
  prefs: Preferences; categories: Category[]; close: () => void
}) {
  const action = useAction()
  const [query, setQuery] = useState('')
  const [selected, select] = useState<Category>()
  const [full, setFull] = useState(prefs.visibleStart === 0 && prefs.visibleEnd === 1440)
  return <Modal title="Calendar settings and categories" close={() => { if (!action.busy) close() }}>
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void action.run(async () => {
        await scheduler.savePreferences({
          visibleStart: full ? 0 : minutes(String(form.get('from'))), visibleEnd: full ? 1440 : minutes(String(form.get('to'))),
          hour24: form.get('format') === '24', step: Number(form.get('step')),
        })
        close()
      })
    }}>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={full} onChange={event => setFull(event.target.checked)} />Show all 24 hours</label>
      {!full && <div className="grid grid-cols-2 gap-2">
        <Field label="Visible start"><input className={input} name="from" type="time" defaultValue={clock(prefs.visibleStart)} required /></Field>
        <Field label="Visible end"><input className={input} name="to" defaultValue={clock(prefs.visibleEnd)} placeholder="24:00" required /></Field>
      </div>}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Time format"><select className={input} name="format" defaultValue={prefs.hour24 ? '24' : '12'}>
          <option value="12">12-hour</option><option value="24">24-hour</option>
        </select></Field>
        <Field label="Grid interval"><select className={input} name="step" defaultValue={prefs.step}>
          {increments.map(value => <option key={value} value={value}>{value} minutes</option>)}
        </select></Field>
      </div>
      <button className={button} disabled={action.busy}>Save calendar settings</button>
    </form>
    <section className="mt-4 space-y-2 border-t border-neutral-200 pt-3">
      <h3 className="font-semibold">Activity categories</h3>
      <Field label="Search categories"><input className={input} type="search" value={query} onChange={event => setQuery(event.target.value)} /></Field>
      <ul className="divide-y divide-neutral-200">
        {categories.filter(item => !item.deletedAt && item.title.toLowerCase().includes(query.toLowerCase())).map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="text-sm">{item.title}</span>
          <span className="flex gap-2">
            <button className={button} disabled={action.busy} onClick={() => select(item)}>Edit</button>
            <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(async () => {
              await library.setTrashed('record', item.id, true)
              if (selected?.id === item.id) select(undefined)
            })} label={`Trash category ${item.title}`} />
          </span>
        </li>)}
      </ul>
      <form key={selected?.id ?? 'new'} className="space-y-2" onSubmit={event => {
        event.preventDefault()
        const element = event.currentTarget
        const fields = new FormData(element)
        void action.run(async () => {
          await scheduler.saveCategory(String(fields.get('name')), String(fields.get('color')), selected?.id)
          select(undefined)
          element.reset()
        })
      }}>
        <Field label={selected ? 'Category name' : 'New category name'}><input name="name" className={input} defaultValue={selected?.title ?? ''} required /></Field>
        <Field label="Category color"><input type="color" name="color" defaultValue={selected?.data.color ?? '#737373'} /></Field>
        <div className="flex gap-2">
          <button className={button} disabled={action.busy}>{selected ? 'Save category' : 'Add category'}</button>
          {selected && <button className={button} type="button" onClick={() => select(undefined)}>Cancel edit</button>}
        </div>
      </form>
    </section>
    <Feedback error={action.error} />
  </Modal>
}

