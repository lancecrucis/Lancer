import { AttachmentActions } from './AttachmentActions'
import { lazy, Suspense, useState } from 'react'
import type { ScheduleConflict } from './time-blocks/service'
import { useLiveQuery } from 'dexie-react-hooks'
import { library } from '../data/library'
import { errorMessage } from '../data/db'
import { button, Modal } from '../app/ui'
import { Trash2 } from 'lucide-react'
import { moduleById } from '../app/registry'

const ScheduleConflictDialog = lazy(() => import('./time-blocks/Editing').then(module => ({ default: module.ConflictDialog })))

export function Trash() {
  const items = useLiveQuery(() => library.listTrash())
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>()
  const [busy, setBusy] = useState(false)

  const [overlap, setOverlap] = useState<{ id: string; warning: ScheduleConflict }>()

  async function restore(kind: 'record' | 'attachment', id: string, schedule = false, approval?: string) {
    setBusy(true)
    try {
      if (schedule) {
        const { scheduler, ScheduleConflict } = await import('./time-blocks/service')
        try { await scheduler.restoreBlock(id, approval) }
        catch (error) {
          if (error instanceof ScheduleConflict) {
            setOverlap({ id, warning: error })
            return
          }
          throw error
        }
      } else await library.setTrashed(kind, id, false)
      setOverlap(undefined)
      setFeedback({ text: 'Restored.', error: false })
    } catch (error) {
      setFeedback({ text: errorMessage(error), error: true })
    } finally {
      setBusy(false)
    }
  }

  const parentInTrash = new Set(items?.records.map(record => record.id))
  const rows = items ? [
    ...items.records.map(record => ({ ...record, kind: 'record' as const, file: undefined })),
    ...items.attachments.map(file => ({ ...file, title: file.name, kind: 'attachment' as const, file })),
  ].sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '')) : []

  return (
    <>
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className="mb-4">{feedback.text}</p>}
      {!items && <p role="status">Loading Trash…</p>}
      {items && rows.length === 0 && <p>Trash is empty.</p>}
      <ul className="divide-y divide-neutral-200">
        {rows.map(row => {
          const blocked = row.file && parentInTrash.has(row.file.recordId)
          const schedule = row.kind === 'record' && row.moduleId === 'time-block-maker' && row.data &&
            typeof row.data === 'object' && !Array.isArray(row.data) && row.data.kind === 'time-block'
          return (
            <li key={row.kind + row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="break-words font-medium">{row.title}</p>
                <p className="text-sm text-neutral-600">
                  {moduleById(row.moduleId)?.name ?? row.moduleId} · {row.kind} · {new Date(row.deletedAt!).toLocaleString()}
                </p>
                {blocked && <p className="text-sm">Restore the parent record first.</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {row.file && <AttachmentActions file={row.file} />}
                <button className={button} disabled={busy || blocked} onClick={() => void restore(row.kind, row.id, Boolean(schedule))}>Restore</button>
              </div>
            </li>
          )
        })}
      </ul>
      {overlap && <Suspense fallback={<p role="status">Loading conflict review…</p>}>
        <ScheduleConflictDialog warning={overlap.warning} busy={busy} error={feedback?.error ? feedback.text : ''}
          cancel={() => setOverlap(undefined)} accept={() => void restore('record', overlap.id, true, overlap.warning.approval)} />
      </Suspense>}
    </>
  )
}

export function OpenTrashButton() {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className={button} aria-label="Open Trash" title="Open Trash" aria-haspopup="dialog"
      onClick={() => setOpen(true)}>
      <Trash2 size={17} aria-hidden="true" />
    </button>
    {open && <Modal title="Trash" close={() => setOpen(false)}><Trash /></Modal>}
  </>
}

