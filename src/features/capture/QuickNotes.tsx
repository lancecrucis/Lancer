import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router'
import { ArrowLeft, FileText, Pin, Plus, Star, Trash2 } from 'lucide-react'
import { OpenTrashButton } from '../Trash'
import { button, input, Modal } from '../../app/ui'
import { library } from '../../data/library'
import { Feedback, Field, useAction } from '../checklist/controls'
import { queueNote, saveNote, useDrafts } from './drafts'
import { Markdown } from './Markdown'
import { DestinationLink, RecordFiles, TaskConversion } from './Shared'
import { captures, displayTitle, noteFields, type Note, type NoteFields } from './service'


export function QuickNotes() {
  const notes = useLiveQuery(() => captures.listNotes())
  const [params, setParams] = useSearchParams()
  const id = params.get('note')
  const [search, setSearch] = useState('')
  const [view, setView] = useState('Active')
  const [pinned, setPinned] = useState(false)
  const [favorite, setFavorite] = useState(false)
  const [sort, setSort] = useState('Last modified')
  const action = useAction()

  function open(next: string) {
    setParams({ note: next }, { replace: true })
  }
  async function flush() {
    if (id && !await saveNote(id)) throw new Error('Save the current note before switching.')
  }

  if (!notes) return <p role="status">Loading notes…</p>
  const active = notes.find(note => note.id === id)
  const query = search.toLowerCase().trim()
  const rows = notes.filter(note => {
    const item = note.data
    return item.archived === (view === 'Archived') && (!pinned || item.pinned) && (!favorite || item.favorite) &&
      (note.title.toLowerCase().includes(query) || item.content.toLowerCase().includes(query))
  }).sort((a, b) => Number(b.data.pinned) - Number(a.data.pinned) ||
    (sort === 'Title' ? a.title.localeCompare(b.title) : sort === 'Created' ? b.createdAt.localeCompare(a.createdAt) :
      b.data.updatedAt.localeCompare(a.data.updatedAt)))

  if (id) return <div className="space-y-4">
    <button className={button} disabled={action.busy} onClick={() => void action.run(async () => {
      await flush()
      setParams({}, { replace: true })
    })}><ArrowLeft size={16} aria-hidden="true" /> All documents</button>
    <Feedback error={action.error} />
    {active ? <NoteEditor key={active.id} note={active} switching={action.busy} onDuplicate={open}
      onTrash={() => setParams({}, { replace: true })} />
      : <p className="text-sm">This document is unavailable. It may be in Trash.</p>}
  </div>

  return <div className="space-y-8">
    <section aria-labelledby="new-document-heading" className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 sm:p-5">
      <h2 id="new-document-heading" className="mb-4 font-semibold">Start a new document</h2>
      <button type="button" className="group flex w-36 flex-col gap-2 rounded-md text-left text-sm font-medium sm:w-40"
        disabled={action.busy} onClick={() => void action.run(async () => {
          setView('Active')
          open(await captures.createNote())
        })}>
        <span className="grid aspect-[4/5] w-full place-items-center rounded-lg border border-neutral-300 bg-white group-hover:border-neutral-600">
          <Plus size={34} strokeWidth={1.5} aria-hidden="true" className="rounded-full bg-neutral-100 p-2 box-content" />
        </span>
        <span>Blank document</span>
      </button>
      <Feedback error={action.error} />
    </section>
    <section aria-labelledby="documents-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="documents-heading" className="text-lg font-semibold">{view === 'Archived' ? 'Archived documents' : 'Recent documents'}</h2>
        <OpenTrashButton />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-40 flex-1">
          <Field label="Search notes"><input type="search" placeholder="Search documents" className={input}
            value={search} onChange={event => setSearch(event.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Note views">
          {['Active', 'Archived'].map(option => <button key={option} className={button + ' aria-pressed:bg-neutral-200'}
            aria-pressed={view === option} onClick={() => setView(option)}>{option}</button>)}
        </div>
      </div>
      <details className="rounded-lg border border-neutral-200 px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">View options</summary>
        <div className="mt-3 max-w-xs">
          <Field label="Sort notes"><select className={input} value={sort} onChange={event => setSort(event.target.value)}>
            {['Last modified', 'Created', 'Title'].map(value => <option key={value}>{value}</option>)}
          </select></Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          <label><input type="checkbox" className="mr-1" checked={favorite} onChange={event => setFavorite(event.target.checked)} />Favorites only</label>
          <label><input type="checkbox" className="mr-1" checked={pinned} onChange={event => setPinned(event.target.checked)} />Pinned only</label>
        </div>
      </details>
      {rows.length === 0 && <p className="text-sm text-neutral-600">{notes.length ? 'No matching documents.' : 'Your documents will appear here.'}</p>}
      <ul aria-label="Notes" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {rows.map(note => <li key={note.id} className="min-w-0">
          <button type="button" aria-label={note.title} onClick={() => open(note.id)}
            className="group flex h-full w-full min-w-0 flex-col overflow-hidden rounded-xl border border-neutral-200 text-left hover:border-neutral-600">
            <div aria-hidden="true" className="grid aspect-[5/4] w-full place-items-center overflow-hidden bg-neutral-100 px-5 pt-4 sm:px-7">
              <div className="h-full w-full overflow-hidden rounded-t border border-b-0 border-neutral-200 bg-white p-3 shadow-sm">
                {note.data.content.trim() && <p className="line-clamp-6 whitespace-pre-wrap break-words text-[10px] leading-relaxed text-neutral-700">
                  {note.data.content.slice(0, 450)}
                </p>}
              </div>
            </div>
            <div className="w-full border-t border-neutral-200 px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <FileText size={15} aria-hidden="true" className="shrink-0 text-neutral-600" />
                <span className="truncate">{note.title}</span>
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600">
                <time dateTime={note.data.updatedAt}>{new Date(note.data.updatedAt).toLocaleDateString()}</time>
                {note.data.pinned && <Pin size={12} aria-label="Pinned" />}
                {note.data.favorite && <Star size={12} aria-label="Favorite" />}
              </div>
            </div>
          </button>
        </li>)}
      </ul>
    </section>
  </div>
}


function NoteEditor({ note, switching, onDuplicate, onTrash }: { note: Note; switching: boolean; onDuplicate: (id: string) => void; onTrash: () => void }) {
  const { id } = note
  const drafts = useDrafts()
  const draft = drafts.get(id)
  const [fields, setFields] = useState(() => ({ ...noteFields(note), ...draft?.patch }))
  const [preview, setPreview] = useState(false)
  const [convert, setConvert] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirmTrash, setConfirmTrash] = useState(false)
  const action = useAction()

  useEffect(() => () => { void saveNote(id) }, [id])

  function change(patch: Partial<NoteFields>) {
    setFields(previous => ({ ...previous, ...patch }))
    queueNote(id, patch)
  }
  function afterSave(next: () => Promise<unknown>) {
    void action.run(async () => { if (await saveNote(id)) await next() })
  }

  return <section aria-label="Note editor" className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" className="text-xs text-neutral-600">
        {draft?.error ? 'Save failed' : draft?.saving ? 'Saving…' : draft ? 'Changes pending' : 'Saved'}
      </p>
      <button className="rounded px-2 py-1 text-sm text-neutral-700 hover:bg-neutral-200"
        onClick={() => setPreview(!preview)}>{preview ? 'Back to writing' : 'Preview Markdown'}</button>
    </div>
    <Feedback error={draft?.error ?? action.error} />
    <div className="min-h-[65dvh] rounded-sm border border-neutral-200 bg-white px-5 pb-10 pt-7 shadow-sm sm:px-12 sm:pb-14 sm:pt-10">
      <input aria-label="Note title" readOnly={action.busy || switching} placeholder="Untitled document"
        className="mb-5 w-full rounded-sm bg-white py-1 text-2xl font-semibold tracking-tight placeholder:text-neutral-400 focus-visible:outline-neutral-300 sm:mb-7 sm:text-3xl"
        value={fields.title} onChange={event => change({ title: event.target.value })} />
      {preview ? <Markdown content={fields.content} /> :
        <textarea aria-label="Note content" readOnly={action.busy || switching}
          className="field-sizing-content block min-h-[46dvh] w-full resize-y rounded-sm bg-white text-base leading-7 focus-visible:outline-neutral-300"
          autoFocus value={fields.content} onChange={event => { setCopied(false); change({ content: event.target.value }) }} />}
    </div>
    <details className="rounded-lg border border-neutral-200 bg-white px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">Document actions</summary>
      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={action.busy} onClick={() => void saveNote(id)}>Save now</button>

          <button className={button} disabled={action.busy}
            onClick={() => void action.run(async () => { await navigator.clipboard.writeText(fields.content); setCopied(true) })}>Copy content</button>
          <button className={button} disabled={action.busy} aria-pressed={note.data.pinned}
            onClick={() => afterSave(() => captures.setNoteFlag(id, 'pinned', !note.data.pinned))}>{note.data.pinned ? 'Unpin' : 'Pin'}</button>
          <button className={button} disabled={action.busy} aria-pressed={note.data.favorite}
            onClick={() => afterSave(() => captures.setNoteFlag(id, 'favorite', !note.data.favorite))}>{note.data.favorite ? 'Remove favorite' : 'Favorite'}</button>
          <button className={button} disabled={action.busy}
            onClick={() => afterSave(() => captures.setNoteFlag(id, 'archived', !note.data.archived))}>{note.data.archived ? 'Unarchive' : 'Archive'}</button>
          <button className={button} disabled={action.busy}
            onClick={() => afterSave(async () => onDuplicate(await captures.duplicate(id)))}>Duplicate note</button>
          <button className={button} disabled={action.busy} onClick={() => setConfirmTrash(true)}>
            <Trash2 size={16} aria-hidden="true" /> Trash note
          </button>
        </div>
        {copied && <p role="status" className="text-sm">Content copied.</p>}
        <div className="flex flex-wrap gap-2">
          {note.data.sourceId && <DestinationLink target={{ module: 'inbox', id: note.data.sourceId }} />}
          {note.data.taskId ? <DestinationLink target={{ module: 'checklist', id: note.data.taskId }} /> :
            <button className={button} disabled={action.busy} onClick={() => afterSave(async () => setConvert(true))}>Convert to task</button>}
        </div>
        <RecordFiles id={id} />
      </div>
    </details>
    {confirmTrash && <Modal title="Move note to Trash?" close={() => { if (!action.busy) setConfirmTrash(false) }}>
      <p className="mb-4 break-words">Move <strong>{displayTitle(fields.title, fields.content)}</strong> to Trash? You can restore it later.</p>
      <Feedback error={draft?.error ?? action.error} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} autoFocus disabled={action.busy} onClick={() => setConfirmTrash(false)}>Cancel</button>
        <button type="button" className={button} disabled={action.busy} onClick={() => afterSave(async () => {
          await library.setTrashed('record', id, true)
          setConfirmTrash(false)
          onTrash()
        })}><Trash2 size={16} aria-hidden="true" /> Move to Trash</button>
      </div>
    </Modal>}
    {convert && <TaskConversion title={displayTitle(fields.title, fields.content)} content={fields.content}
      close={() => setConvert(false)} convert={(title, values) => captures.toTask('note', id, title, values)} />}
  </section>
}




