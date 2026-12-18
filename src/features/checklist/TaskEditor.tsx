import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { itemPath } from '../knowledge/model'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { library } from '../../data/library'
import { AttachmentActions } from '../AttachmentActions'
import { Feedback, Field, OrderButtons, QuickAdd, useAction } from './controls'
import { checklist } from './service'
import { frequencies, priorities, type Frequency, type Label, type Priority, type Subtask, type Task } from './model'

export function TaskEditor({ task, labels, subtasks, close }: {
  task: Task; labels: Label[]; subtasks: Subtask[]; close: () => void
}) {
  const [rule, setRule] = useState<Frequency | ''>(task.data.recurrence?.frequency ?? '')
  const form = useAction()
  return (
    <Modal title="Edit task" close={close}>
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        const field = (name: string) => String(values.get(name) ?? '')
        void form.run(() => checklist.edit(task.id, field('title'), {
          description: field('description'), categoryId: field('category'),
          tagIds: values.getAll('tag').map(String), priority: field('priority') as Priority,
          scheduled: field('scheduled'), due: field('due'),
        }, rule, Number(field('interval'))).then(close))
      }}>
        <Field label="Title"><input className={input} name="title" defaultValue={task.title} required /></Field>
        <Field label="Description"><textarea className={input} name="description" rows={3} defaultValue={task.data.description} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category">
            <select name="category" className={input} defaultValue={task.data.categoryId}>
              <option value="">None</option>
              {labels.filter(label => label.data.kind === 'category' && (!label.deletedAt || label.id === task.data.categoryId))
                .map(label => <option key={label.id} value={label.id}>{label.title}{label.deletedAt ? ' (in Trash)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Priority">
            <select name="priority" className={input} defaultValue={task.data.priority}>
              {priorities.map(priority => <option key={priority}>{priority}</option>)}
            </select>
          </Field>
          <Field label="Scheduled date"><input name="scheduled" type="date" className={input} defaultValue={task.data.scheduled} /></Field>
          <Field label="Due date"><input name="due" type="date" className={input} defaultValue={task.data.due} /></Field>
        </div>
        {labels.some(label => label.data.kind === 'tag' && (!label.deletedAt || task.data.tagIds.includes(label.id))) &&
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <legend className="mb-1 font-medium">Tags</legend>
            {labels.filter(label => label.data.kind === 'tag' && (!label.deletedAt || task.data.tagIds.includes(label.id)))
              .map(label => <label key={label.id} className="flex items-center gap-1">
                <input type="checkbox" name="tag" value={label.id} defaultChecked={task.data.tagIds.includes(label.id)} />
                {label.title}{label.deletedAt ? ' (in Trash)' : ''}
              </label>)}
          </fieldset>}
        <Field label="Repeat">
          <select className={input} value={rule} onChange={event => setRule(event.target.value as Frequency | '')}>
            <option value="">Does not repeat</option>
            {frequencies.map(frequency => <option key={frequency}>{frequency}</option>)}
          </select>
        </Field>
        {rule === 'Custom' && <Field label="Repeat every (days)">
          <input type="number" name="interval" className={input} min={1} max={3650} required
            defaultValue={task.data.recurrence?.interval ?? 1} />
        </Field>}
        {rule && <p className="text-xs text-neutral-700">Completing this task creates its next scheduled occurrence. Set a scheduled date or a due date.</p>}
        <Feedback error={form.error} />
        <button className={button} disabled={form.busy}>Save task</button>
      </form>
      {task.data.opportunitySource && <Link className={button} to={itemPath(task.data.opportunitySource.moduleId,
        task.data.opportunitySource.recordId)}>Open source opportunity</Link>}
      {task.data.projectSource && <Link className={button} to={itemPath('project-and-idea-incubator', task.data.projectSource.projectId)}>Open source project</Link>}
      <Subtasks parentId={task.id} items={subtasks} />
      <Files taskId={task.id} />
    </Modal>
  )
}

function Subtasks({ parentId, items }: { parentId: string; items: Subtask[] }) {
  const action = useAction()
  const active = items.filter(item => !item.deletedAt)
  const trashed = items.filter(item => item.deletedAt)
  const [editing, setEditing] = useState<string>()
  return (
    <section className="mt-5 space-y-2 border-t border-neutral-200 pt-4">
      <h3 className="font-semibold">Subtasks</h3>
      <p className="text-xs text-neutral-700">{active.filter(item => item.data.completedAt).length} of {active.length} complete</p>
      <QuickAdd label="New subtask" busy={action.busy}
        add={name => action.run(() => checklist.addSubtask(parentId, name))} />
      <ul className="divide-y divide-neutral-200">
        {active.map((item, index) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2 py-2">
            <input type="checkbox" aria-label={'Complete subtask ' + item.title}
              checked={Boolean(item.data.completedAt)} disabled={action.busy}
              onChange={event => void action.run(() => checklist.editSubtask(item.id, { completed: event.target.checked }))} />
            {editing === item.id ? <form className="flex min-w-0 flex-1 gap-1" onSubmit={event => {
              event.preventDefault()
              const name = String(new FormData(event.currentTarget).get('title'))
              void action.run(() => checklist.editSubtask(item.id, { title: name }).then(() => setEditing(undefined)))
            }}>
              <input autoFocus name="title" aria-label="Subtask title" className={input} defaultValue={item.title} required />
              <button className={button} disabled={action.busy}>Save</button>
            </form> : <span className="min-w-0 flex-1 break-words text-sm">{item.title}</span>}
            <OrderButtons index={index} count={active.length} name={item.title} busy={action.busy}
              move={to => void action.run(() => checklist.move('subtask', active.map(entry => entry.id), item.id, active[to].id))} />
            {editing !== item.id && <button className={button} onClick={() => setEditing(item.id)}>Edit</button>}
            <TrashButton className={button} disabled={action.busy}
              onClick={() => void action.run(() => library.setTrashed('record', item.id, true))} label={`Trash ${item.title}`} />
          </li>
        ))}
      </ul>
      {trashed.length > 0 && <details>
        <summary className="cursor-pointer text-sm">Trashed subtasks ({trashed.length})</summary>
        {trashed.map(item => <div key={item.id} className="flex items-center justify-between gap-2 py-1 text-sm">
          {item.title}
          <button className={button} disabled={action.busy}
            onClick={() => void action.run(() => library.setTrashed('record', item.id, false))}>Restore</button>
        </div>)}
      </details>}
      <Feedback error={action.error} />
    </section>
  )
}

function Files({ taskId }: { taskId: string }) {
  const files = useLiveQuery(() => library.listAttachments(taskId), [taskId])
  const action = useAction()
  return (
    <section className="mt-5 space-y-2 border-t border-neutral-200 pt-4">
      <h3 className="font-semibold">Attachments</h3>
      <input type="file" multiple aria-label="Attach files" disabled={action.busy}
        className="max-w-full text-sm file:mr-2 file:rounded file:border file:border-neutral-300 file:bg-white file:p-2"
        onChange={event => {
          const selected = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (selected.length) void action.run(async () => {
            for (const file of selected) await library.addAttachment(taskId, file)
          })
        }} />
      <ul className="divide-y divide-neutral-200">
        {files?.map(file => <li key={file.id} className="flex flex-wrap items-center gap-2 py-2">
          <span className="min-w-0 flex-1 break-words text-sm">{file.name}</span>
          <AttachmentActions file={file} />
          <TrashButton className={button} disabled={action.busy}
            onClick={() => void action.run(() => library.setTrashed('attachment', file.id, true))} label={`Trash attachment ${file.name}`} />
        </li>)}
      </ul>
      <Feedback error={action.error} />
    </section>
  )
}


