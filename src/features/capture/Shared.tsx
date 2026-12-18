import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { pathFor } from '../../app/registry'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { db, type Attachment } from '../../data/db'
import { library } from '../../data/library'
import { AttachmentActions } from '../AttachmentActions'
import { Feedback, Field, useAction } from '../checklist/controls'
import { priorities, type Priority, type TaskFields } from '../checklist/model'

export function destinationPath(target: { module: 'quick-notes' | 'checklist' | 'inbox' | 'project-and-idea-incubator' | 'resource-vault' | 'bucket-list'; id: string }) {
  const parameter = target.module === 'checklist' ? 'task' : target.module === 'quick-notes' ? 'note' : 'item'
  return pathFor(target.module) + '?' + new URLSearchParams({ [parameter]: target.id })
}

export function RecordFiles({ id, insertImage }: { id: string; insertImage?: (file: Attachment) => void }) {
  const files = useLiveQuery(() => db.attachments.where('recordId').equals(id).toArray(), [id])
  const action = useAction()
  return <section className="space-y-2 border-t border-neutral-200 pt-4">
    <h3 className="font-semibold">Attachments</h3>
    <input type="file" multiple aria-label="Attach files" disabled={action.busy}
      className="max-w-full text-sm file:mr-2 file:rounded file:border file:border-neutral-300 file:bg-white file:p-2"
      onChange={event => {
        const selected = Array.from(event.currentTarget.files ?? [])
        event.currentTarget.value = ''
        if (selected.length) void action.run(async () => {
          for (const file of selected) await library.addAttachment(id, file)
        })
      }} />
    {files && <ul className="divide-y divide-neutral-200">
      {files.filter(file => !file.deletedAt).map(file => <li key={file.id} className="flex flex-wrap items-center gap-2 py-2">
        <span className="min-w-0 flex-1 break-words text-sm">{file.name}</span>
        <AttachmentActions file={file} />
        {insertImage && file.mime.startsWith('image/') && <button className={button} onClick={() => insertImage(file)}>Insert image</button>}
        <TrashButton className={button} disabled={action.busy}
          onClick={() => void action.run(() => library.setTrashed('attachment', file.id, true))} label={`Trash attachment ${file.name}`} />
      </li>)}
    </ul>}
    {files?.some(file => file.deletedAt) && <details>
      <summary className="cursor-pointer text-sm">Trashed attachments</summary>
      <ul>{files.filter(file => file.deletedAt).map(file => <li key={file.id} className="flex flex-wrap items-center gap-2 py-2">
        <span className="min-w-0 flex-1 break-words text-sm">{file.name}</span>
        <button className={button} disabled={action.busy}
          onClick={() => void action.run(() => library.setTrashed('attachment', file.id, false))}>Restore attachment</button>
      </li>)}</ul>
    </details>}
    <Feedback error={action.error} />
  </section>
}

export function TaskConversion({ title, content, close, convert }: {
  title: string; content: string; close: () => void
  convert: (title: string, fields: Partial<TaskFields>) => Promise<{ module: 'quick-notes' | 'checklist'; id: string }>
}) {
  const labels = useLiveQuery(() => db.records.where('[moduleId+data.kind]').equals(['checklist', 'category'])
    .filter(record => !record.deletedAt).toArray())
  const action = useAction()
  return <Modal title="Create Checklist task" close={() => { if (!action.busy) close() }}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const get = (field: string) => String(values.get(field) ?? '')
      void action.run(async () => {
        await convert(get('title'), {
          description: get('description'), priority: get('priority') as Priority,
          categoryId: get('category'), scheduled: get('scheduled'), due: get('due'),
        })
        close()
      })
    }}>
      <Field label="Task title"><input name="title" className={input} defaultValue={title} required /></Field>
      <Field label="Task description"><textarea name="description" className={input} defaultValue={content} rows={4} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Task priority"><select name="priority" className={input}>{priorities.map(priority => <option key={priority}>{priority}</option>)}</select></Field>
        <Field label="Task category"><select name="category" className={input}>
          <option value="">None</option>{labels?.map(label => <option key={label.id} value={label.id}>{label.title}</option>)}
        </select></Field>
        <Field label="Scheduled date"><input type="date" name="scheduled" className={input} /></Field>
        <Field label="Due date"><input type="date" name="due" className={input} /></Field>
      </div>
      <Feedback error={action.error} />
      <button className={button} disabled={action.busy}>Create task</button>
    </form>
  </Modal>
}

export function DestinationLink({ target, onNavigate }: { onNavigate?: () => void; target: { module: 'quick-notes' | 'checklist' | 'inbox' | 'project-and-idea-incubator' | 'resource-vault' | 'bucket-list'; id: string } }) {
  const label = target.module === 'checklist' ? 'Open Checklist task' : target.module === 'inbox' ? 'Open source capture' : target.module === 'project-and-idea-incubator' ? 'Open project' : target.module === 'resource-vault' ? 'Open resource' : target.module === 'bucket-list' ? 'Open goal' : 'Open Quick Note'
  return <Link className={button} onClick={onNavigate} to={destinationPath(target)}>{label}</Link>
}



