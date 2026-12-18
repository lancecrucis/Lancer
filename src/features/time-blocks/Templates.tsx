import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { Feedback, Field, useAction } from '../checklist/controls'
import { library } from '../../data/library'
import { CategoryOptions, type RunSchedule } from './Editing'
import {
  addDays, clock, dayRange, emptyActivity, localDay, materialize, minutes, monday, relative, weekdays,
  type Block, type Category, type Template, type TemplateItem,
} from './model'
import { scheduler } from './service'

type TemplateDraft = { id?: string; title: string; span: 1 | 7; categoryId: string; items: TemplateItem[] }

function inSchedule(blocks: Block[], day: string, span: number) {
  const range = dayRange(day, span)
  return blocks.filter(block => block.data.start >= range.start && block.data.start < range.end)
}

function when(item: TemplateItem) {
  const days = Math.floor(item.endMinute / 1440)
  return clock(item.startMinute) + '–' + clock(item.endMinute % 1440) + (days ? ' (+' + days + ' day)' : '')
}

export function Templates({ anchor, categories, close, run, busy, error }: {
  anchor: string; categories: Category[]; close: () => void; run: RunSchedule; busy: boolean; error: string
}) {
  const items = useLiveQuery(() => scheduler.templates())
  const [edit, setEdit] = useState<TemplateDraft>()
  const [apply, setApply] = useState<Template>()
  const [selectedDay, setSelectedDay] = useState(anchor)
  const [query, setQuery] = useState('')
  const [captureDay, setCaptureDay] = useState(anchor)
  const action = useAction()

  function start(span: 1 | 7, capture: boolean) {
    void action.run(async () => {
      const first = span === 7 ? monday(captureDay) : captureDay
      const blocks = capture ? inSchedule(await scheduler.range(dayRange(first, span)), first, span) : []
      setEdit({ title: '', categoryId: '', span, items: blocks.map(block => relative(block, first)) })
    })
  }

  return <Modal title="Schedule templates" close={() => { if (!busy && !action.busy) close() }}>
    {edit ? <TemplateEditor key={edit.id ?? 'new'} original={edit} categories={categories} close={() => setEdit(undefined)} />
      : apply ? <div className="space-y-3">
        <h3 className="font-semibold">Apply {apply.title}</h3>
        <Field label={apply.data.span === 7 ? 'Date in destination week' : 'Destination date'}>
          <input type="date" className={input} value={selectedDay} onChange={event => setSelectedDay(event.target.value)} />
        </Field>
        {selectedDay && apply.data.span === 7 && <p className="text-sm">Week starting {monday(selectedDay)}</p>}
        <ul className="max-h-52 divide-y divide-neutral-200 overflow-auto">
          {apply.data.items.map((item, index) => <li key={index} className="py-1 text-sm">
            <strong>{item.title}</strong> · {apply.data.span === 7 ? weekdays[item.day] + ' ' : ''}{when(item)}
          </li>)}
        </ul>
        <Feedback error={error} />
        <div className="flex gap-2">
          <button className={button} disabled={busy} onClick={() => setApply(undefined)}>Back to templates</button>
          <button className={button} disabled={busy || !selectedDay || !apply.data.items.length} onClick={() => run(async approval => {
            const date = apply.data.span === 7 ? monday(selectedDay) : selectedDay
            await scheduler.createBatch(apply.data.items.map(item => materialize(item, date)), approval)
            close()
          })}>Apply template</button>
        </div>
      </div> : <>
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={action.busy} onClick={() => start(1, false)}>New daily template</button>
          <button className={button} disabled={action.busy} onClick={() => start(7, false)}>New weekly template</button>
        </div>
        <div className="my-3 space-y-2">
          <Field label="Capture schedule from date"><input type="date" className={input} value={captureDay} onChange={event => setCaptureDay(event.target.value)} /></Field>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={action.busy || !captureDay} onClick={() => start(1, true)}>Save day as template</button>
            <button className={button} disabled={action.busy || !captureDay} onClick={() => start(7, true)}>Save week as template</button>
          </div>
        </div>
        <Field label="Search templates"><input type="search" className={input} value={query} onChange={event => setQuery(event.target.value)} /></Field>
        <Feedback error={action.error} />
        {!items?.length && <p className="my-3 text-sm text-neutral-600">{items ? 'No saved templates.' : 'Loading templates…'}</p>}
        <ul className="divide-y divide-neutral-200">
          {items?.filter(item => item.title.toLowerCase().includes(query.trim().toLowerCase())).map(item => {
            const from = { id: item.id, title: item.title, span: item.data.span, categoryId: item.data.categoryId, items: item.data.items }
            const category = categories.find(entry => entry.id === item.data.categoryId)?.title
            return <li key={item.id} className="space-y-2 py-3">
              <p className="font-medium">{item.title}</p>
              <p className="text-xs text-neutral-600">{item.data.span === 1 ? 'Daily' : 'Weekly'} · {item.data.items.length} activities{category ? ' · ' + category : ''}</p>
              <div className="flex flex-wrap gap-2">
                <button className={button} onClick={() => { setSelectedDay(anchor); setApply(item) }}>Preview and apply</button>
                <button className={button} onClick={() => setEdit(from)}>Edit template</button>
                <button className={button} onClick={() => setEdit({ ...from, id: undefined, title: item.title + ' (copy)' })}>Duplicate template</button>
                <TrashButton className={button} disabled={action.busy}
                  onClick={() => void action.run(() => library.setTrashed('record', item.id, true))} label="Trash template" />
              </div>
            </li>
          })}
        </ul>
      </>}
  </Modal>
}

function TemplateEditor({ original, categories, close }: { original: TemplateDraft; categories: Category[]; close: () => void }) {
  const [rows, setRows] = useState(() => original.items.map(item => ({ key: crypto.randomUUID(), item })))
  const action = useAction()

  function patch(key: string, values: Partial<TemplateItem>) {
    setRows(previous => previous.map(row => row.key === key ? { ...row, item: { ...row.item, ...values } } : row))
  }
  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    void action.run(async () => {
      await scheduler.saveTemplate(String(fields.get('title')), original.span, String(fields.get('category')),
        rows.map(row => row.item), original.id)
      close()
    })
  }}>
    <h3 className="font-semibold">{original.id ? 'Edit' : 'Create'} {original.span === 1 ? 'daily' : 'weekly'} template</h3>
    <Field label="Template name"><input name="title" className={input} defaultValue={original.title} required /></Field>
    <Field label="Template category"><select name="category" className={input} defaultValue={original.categoryId}>
      <CategoryOptions categories={categories} selected={original.categoryId} />
    </select></Field>
    <ol className="space-y-2">
      {rows.map(({ key, item }, index) => <li key={key} className="space-y-2 rounded border border-neutral-200 p-2">
        <Field label={`Activity ${index + 1} title`}><input className={input} value={item.title} required
          onChange={event => patch(key, { title: event.target.value })} /></Field>
        {original.span === 7 && <Field label={`Activity ${index + 1} day`}>
          <select className={input} value={item.day} onChange={event => patch(key, { day: Number(event.target.value) })}>
            {weekdays.map((day, i) => <option key={day} value={i}>{day}</option>)}
          </select>
        </Field>}
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={`Activity ${index + 1} starts`}><input className={input} type="time" value={displayTime(item.startMinute)} required
            onChange={event => patch(key, { startMinute: minutes(event.target.value) })} /></Field>
          <Field label={`Activity ${index + 1} ends`}><input className={input} type="time" value={displayTime(item.endMinute % 1440)} required
            onChange={event => patch(key, { endMinute: Math.floor(item.endMinute / 1440) * 1440 + minutes(event.target.value) })} /></Field>
          <Field label="End day offset"><input className={input} type="number" step={1} min={0} defaultValue={Math.floor(item.endMinute / 1440)} required
            onChange={event => patch(key, { endMinute: Number(event.target.value) * 1440 + item.endMinute % 1440 })} /></Field>
          <Field label="Activity category"><select className={input} value={item.categoryId} onChange={event => patch(key, { categoryId: event.target.value })}>
            <CategoryOptions categories={categories} selected={item.categoryId} />
          </select></Field>
        </div>
        <button className={button} type="button" onClick={() => setRows(previous => previous.filter(row => row.key !== key))}>Remove from template</button>
      </li>)}
    </ol>
    <p className="text-xs text-neutral-600">For an activity ending after midnight, set its end day offset to 1.</p>
    <Feedback error={action.error} />
    <div className="flex flex-wrap gap-2">
      <button className={button} type="button" onClick={() => setRows(previous => [...previous, {
        key: crypto.randomUUID(), item: { ...emptyActivity, day: 0, startMinute: 540, endMinute: 600 },
      }])}>Add template activity</button>
      <button className={button} type="button" onClick={close}>Cancel</button>
      <button className={button} disabled={action.busy}>Save template</button>
    </div>
  </form>
}
const displayTime = (value: number) => Number.isFinite(value) ? clock(value) : ''

export function CopySchedule({ anchor, yesterday, close, run, busy, error }: {
  anchor: string; yesterday: boolean; close: () => void; run: RunSchedule; busy: boolean; error: string
}) {
  const today = localDay()
  const [span, setSpan] = useState<1 | 7>(1)
  const [from, setFrom] = useState(yesterday ? addDays(today, -1) : anchor)
  const [to, setTo] = useState(yesterday ? today : addDays(anchor, 1))
  const [excluded, setExcluded] = useState(new Set<string>())
  const first = from && (span === 7 ? monday(from) : from)
  const target = to && (span === 7 ? monday(to) : to)
  const source = useLiveQuery(() => first ? scheduler.range(dayRange(first, span)) : Promise.resolve<Block[]>([]), [first, span])
  const items = first && source ? inSchedule(source, first, span) : []
  const selected = items.filter(item => !excluded.has(item.id))

  return <Modal title={yesterday ? 'Repeat yesterday’s schedule' : 'Copy schedule'} close={() => { if (!busy) close() }}>
    <div className="space-y-3">
      <Field label="Schedule to copy"><select className={input} value={span} onChange={event => {
        setSpan(Number(event.target.value) as 1 | 7)
        setExcluded(new Set())
      }}><option value={1}>Day</option><option value={7}>Week</option></select></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Source date"><input type="date" className={input} value={from}
          onChange={event => { setFrom(event.target.value); setExcluded(new Set()) }} /></Field>
        <Field label="Destination date"><input type="date" className={input} value={to} onChange={event => setTo(event.target.value)} /></Field>
      </div>
      {span === 7 && first && target && <p className="text-sm">Copy week of {first} to week of {target}.</p>}
      {!items.length && <p className="text-sm text-neutral-600">No activities to copy.</p>}
      <ul className="max-h-52 divide-y divide-neutral-200 overflow-auto">
        {items.map(item => <li key={item.id} className="py-2 text-sm">
          <label className="flex gap-2"><input type="checkbox" checked={!excluded.has(item.id)}
            onChange={() => setExcluded(previous => {
              const next = new Set(previous)
              if (next.has(item.id)) next.delete(item.id)
              else next.add(item.id)
              return next
            })} />
            {item.title} · {new Date(item.data.start).toLocaleString()}
          </label>
        </li>)}
      </ul>
      <Feedback error={error} />
      <button className={button} disabled={busy || !first || !target || !selected.length} onClick={() => run(async approval => {
        if (!first || !target) return
        await scheduler.createBatch(selected.map(block => materialize(relative(block, first), target)), approval)
        close()
      })}>Copy selected activities</button>
    </div>
  </Modal>
}



