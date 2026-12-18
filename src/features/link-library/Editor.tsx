import { useState, type FormEvent } from 'react'
import { FileImage, Plus, RefreshCw, X } from 'lucide-react'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { Trash2 } from 'lucide-react'
import { library } from '../../data/library'
import { RecordFiles } from '../capture/Shared'
import { parseTags } from '../capture/service'
import { Feedback, Field, useAction } from '../checklist/controls'
import { type CommonFields, type RepoDetails, type Resource, type SavedLink, type SocialFields, safeLink } from './model'
import { DuplicateLinkError, linkLibrary } from './service'
import { LinkPreview } from './Preview'

const value = (form: FormData, name: string) => String(form.get(name) ?? '')
const rows = (label: string, name: string, content: string, height = 2) =>
  <Field label={label}><textarea className={input} name={name} defaultValue={content} rows={height} /></Field>

type Duplicate = { existing: SavedLink; save?: () => Promise<unknown> }

export function DuplicateWarning({ duplicate, open, close, save, busy, error, allowCopy }: {
  duplicate: Duplicate; error: string; allowCopy: boolean; open: (entry: SavedLink) => void; close: () => void; save: () => void; busy: boolean
}) {
  return <Modal title="Link already saved" close={close}>
    <p className="mb-3 break-words">
      <strong>{duplicate.existing.title}</strong> {duplicate.existing.deletedAt ? 'is in Trash.' : 'already exists in this library.'}
    </p>
    <Feedback error={error} />
    <div className="flex flex-wrap gap-2">
      <button className={button} disabled={busy} onClick={() => open(duplicate.existing)}
        aria-label={duplicate.existing.deletedAt ? 'Open Trash' : undefined}
        title={duplicate.existing.deletedAt ? 'Open Trash' : undefined}>
        {duplicate.existing.deletedAt ? <Trash2 size={16} aria-hidden="true" /> : 'Open existing entry'}
      </button>
      {allowCopy && <button className={button} disabled={busy} onClick={save}>Save another copy</button>}
    </div>
  </Modal>
}

export function LinkEditor({ entry, close, open }: {
  entry: SavedLink; close: () => void; open: (entry: SavedLink) => void
}) {
  const action = useAction()
  const thumbnail = useAction()
  const [duplicate, setDuplicate] = useState<Duplicate>()
  const [dirty, setDirty] = useState(false)
  const [confirmTrash, setConfirmTrash] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshed, setRefreshed] = useState(false)
  const data = entry.data
  const [resources, setResources] = useState<(Resource & { id: string })[]>(() =>
    data.kind === 'social-link' ? data.resources.map(resource => ({ ...resource, id: crypto.randomUUID() })) : [])

  function putImage(file?: File) {
    if (file) void thumbnail.run(() => linkLibrary.setThumbnail(entry.id, file))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const fields: CommonFields = {
      url: value(form, 'url'), title: value(form, 'title'), category: value(form, 'category').trim(),
      tags: parseTags(value(form, 'tags')), notes: value(form, 'notes'),
    }
    const details: SocialFields | RepoDetails = data.kind === 'social-link' ? {
      learned: value(form, 'learned'), takeaways: value(form, 'takeaways'), transcript: value(form, 'transcript'),
      resources: resources.filter(item => item.title.trim() || item.url.trim()).map(({ title, url }) => ({ title, url })),
    } : {
      name: value(form, 'name').trim(), owner: value(form, 'owner').trim(), description: value(form, 'description'),
      language: value(form, 'language').trim(), license: value(form, 'license').trim(),
      stars: value(form, 'stars') ? Number(value(form, 'stars')) : null,
      updated: value(form, 'updated') === (data.repo.updated?.slice(0, 10) ?? '') ? data.repo.updated :
        value(form, 'updated') ? value(form, 'updated') + 'T00:00:00Z' : null,
    }

    const save = async (allowDuplicate = false) => {
      await linkLibrary.edit(entry.id, fields, details, allowDuplicate)
      close()
      if (data.kind === 'social-link') void linkLibrary.cacheSocialThumbnail(entry.id).catch(() => {})
    }
    void action.run(async () => {
      try {
        await save()
      } catch (error) {
        if (error instanceof DuplicateLinkError) {
          setDuplicate({ existing: error.existing, save: data.kind === 'social-link' ? () => save(true) : undefined })
        } else throw error
      }
    })
  }

  return <Modal title={data.kind === 'social-link' ? 'Edit saved discovery' : 'Edit repository'} close={() => {
    if (!action.busy && !thumbnail.busy) close()
  }}>
    <LinkPreview entry={entry} />
    <div className="my-3 space-y-2 rounded border border-neutral-200 p-2" tabIndex={0} aria-label="Paste a screenshot here"
      onPaste={event => {
        const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'))
        if (image) { event.preventDefault(); putImage(image) }
      }}>
      <label className={button + ' cursor-pointer focus-within:outline'}>
        <FileImage size={16} /> Choose thumbnail
        <input type="file" aria-label="Choose thumbnail" accept="image/*" className="sr-only" disabled={thumbnail.busy}
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            putImage(file)
          }} />
      </label>
      {data.manualImageId && <button type="button" className={button + ' ml-2'} disabled={thumbnail.busy}
        onClick={() => void thumbnail.run(() => linkLibrary.useDefaultThumbnail(entry.id))}>Use default preview</button>}
      <p className="text-xs text-neutral-600">You can also paste a screenshot here.</p>
      <Feedback error={thumbnail.error} />
    </div>
    {data.kind === 'github-repo' && <div className="mb-3 flex flex-wrap items-center gap-2">
      <button className={button} type="button" disabled={dirty || action.busy} onClick={() => void action.run(async () => {
        setRefreshing(true)
        setRefreshed(false)
        try {
          await linkLibrary.refreshRepo(entry.id)
          setRefreshed(true)
        } finally {
          setRefreshing(false)
        }
      })}><RefreshCw size={15} /> {refreshing ? 'Fetching GitHub details…' : 'Refresh metadata'}</button>
      <span role="status" className="text-xs text-neutral-600">{dirty ? 'Save changes before refreshing.' :
        refreshed ? 'GitHub details refreshed.' : data.fetchedAt ? 'Fetched ' + new Date(data.fetchedAt).toLocaleString() : 'Metadata not fetched'}</span>
    </div>}
    <Feedback error={action.error} />
    <form onSubmit={submit} onChange={() => setDirty(true)}>
      <fieldset className="space-y-3" disabled={action.busy}>
      <Field label="Source URL"><input key={data.sourceKey} className={input} type="url" name="url" defaultValue={data.url} required /></Field>
      <Field label="Display title (optional)"><input className={input} name="title" defaultValue={data.customTitle} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Category"><input className={input} name="category" defaultValue={data.category} /></Field>
        <Field label="Tags (comma separated)"><input className={input} name="tags" defaultValue={data.tags.join(', ')} /></Field>
      </div>
      {data.kind === 'social-link' ? <>
        {rows('What I learned', 'learned', data.learned, 3)}
        {rows('Key takeaways', 'takeaways', data.takeaways)}
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">Mentioned resources</legend>
          {resources.map((resource, index) => <div key={resource.id} className="flex flex-wrap items-end gap-2">
            <div className="min-w-32 flex-1"><Field label={`Resource ${index + 1} title`}><input className={input} value={resource.title}
              onChange={event => setResources(previous => previous.map(item => item.id === resource.id ? { ...item, title: event.target.value } : item))} /></Field></div>
            <div className="min-w-40 flex-1"><Field label={`Resource ${index + 1} URL`}><input type="url" className={input} value={resource.url}
              onChange={event => setResources(previous => previous.map(item => item.id === resource.id ? { ...item, url: event.target.value } : item))} /></Field></div>
            <button className={button} type="button" aria-label={`Remove resource ${index + 1}`}
              onClick={() => { setDirty(true); setResources(previous => previous.filter(item => item.id !== resource.id)) }}><X size={15} /></button>
          </div>)}
          {data.resources.map((resource, index) => {
            const href = safeLink(resource.url)
            return href && <a key={index} href={href} target="_blank" rel="noopener noreferrer"
              className="block break-all text-sm underline">{resource.title || resource.url}</a>
          })}
          <button className={button} type="button"
            onClick={() => setResources(previous => [...previous, { id: crypto.randomUUID(), title: '', url: '' }])}><Plus size={15} /> Add resource</button>
        </fieldset>
        {rows('Caption or transcript', 'transcript', data.transcript, 3)}
      </> : <fieldset key={data.fetchedAt ?? 'manual'} className="space-y-2">
        <legend className="text-sm font-medium">Repository details</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Repository name"><input className={input} name="name" defaultValue={data.repo.name} /></Field>
          <Field label="Repository owner"><input className={input} name="owner" defaultValue={data.repo.owner} /></Field>
          <Field label="Primary language"><input className={input} name="language" defaultValue={data.repo.language} /></Field>
          <Field label="License"><input className={input} name="license" defaultValue={data.repo.license} /></Field>
          <Field label="Stars"><input className={input} name="stars" type="number" min="0" step="1" defaultValue={data.repo.stars ?? ''} /></Field>
          <Field label="Last updated"><input className={input} name="updated" type="date" defaultValue={data.repo.updated?.slice(0, 10) ?? ''} /></Field>
        </div>
        {rows('Repository description', 'description', data.repo.description)}
      </fieldset>}
      {rows('Personal notes', 'notes', data.notes, 3)}
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={action.busy}>Save changes</button>
        <TrashButton type="button" className={button} disabled={action.busy} onClick={() => setConfirmTrash(true)} label="Move to Trash" />
      </div>
      </fieldset>
    </form>
    <div className="mt-4"><RecordFiles id={entry.id} /></div>
    {confirmTrash && <Modal title="Move saved link to Trash?" close={() => setConfirmTrash(false)}>
      <p className="mb-3 break-words">Move {entry.title} to Trash? You can restore it later.</p>
      <Feedback error={action.error} />
      <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(async () => {
        await library.setTrashed('record', entry.id, true)
        close()
      })} label="Confirm Trash" />
    </Modal>}
    {duplicate && <DuplicateWarning duplicate={duplicate} busy={action.busy} error={action.error} allowCopy={!!duplicate.save} open={open}
      close={() => setDuplicate(undefined)} save={() => void action.run(async () => {
        if (duplicate.save) await duplicate.save()
      })} />}
  </Modal>
}





