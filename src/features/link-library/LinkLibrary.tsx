import { useState } from 'react'
import { ExternalLink, Plus, Star, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal } from '../../app/ui'
import { errorMessage } from '../../data/db'
import { Trash } from '../Trash'
import { Feedback, Field, useAction } from '../checklist/controls'
import { DuplicateWarning, LinkEditor } from './Editor'
import { platforms, safeLink, type LinkModule, type SavedLink } from './model'
import { LinkPreview } from './Preview'
import { DuplicateLinkError, linkLibrary } from './service'

const number = new Intl.NumberFormat()

function SavedCard({ entry, edit, favorite, busy }: {
  entry: SavedLink; edit: () => void; favorite: () => void; busy: boolean
}) {
  const data = entry.data
  const repo = data.kind === 'github-repo' ? data.repo : null
  const href = safeLink(data.url)
  const excerpt = data.kind === 'social-link' ? data.learned || data.takeaways || data.notes : data.repo.description || data.notes
  return <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-neutral-300 bg-white">
    <LinkPreview entry={entry} />
    <div className="flex flex-1 flex-col gap-2 p-3">
      <p className="min-w-0 break-words text-xs text-neutral-600">
        {data.kind === 'social-link' ? data.platform : data.repo.owner + '/' + data.repo.name}
      </p>
      <h2 className="break-words font-semibold">{entry.title}</h2>
      {excerpt && <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-neutral-700">{excerpt}</p>}
      {repo && <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-600">
        {repo.language && <li>{repo.language}</li>}
        {repo.stars !== null && <li className="flex items-center gap-1"><Star size={12} aria-hidden="true" />{number.format(repo.stars)} stars</li>}
        {repo.license && <li>{repo.license}</li>}
        {repo.updated && <li>Updated <time dateTime={repo.updated}>{new Date(repo.updated).toLocaleDateString()}</time></li>}
      </ul>}
      {(data.category || !!data.tags.length) && <p className="break-words text-xs text-neutral-600">
        {[data.category, ...data.tags].filter(Boolean).join(' · ')}
      </p>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
        <button className={button} onClick={edit}>Edit</button>
        {href && <a className={button} href={href} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={14} aria-hidden="true" /> Open source
        </a>}
        <button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={data.favorite}
          aria-label={(data.favorite ? 'Unfavorite ' : 'Favorite ') + entry.title} disabled={busy} onClick={favorite}>
          <Star size={15} aria-hidden="true" className={data.favorite ? 'fill-current' : ''} />
        </button>
      </div>
    </div>
  </article>
}

export function LinkLibrary({ moduleId }: { moduleId: LinkModule }) {
  const entries = useLiveQuery(() => linkLibrary.list(moduleId), [moduleId])
  const repos = moduleId === 'github-repos'
  const [url, setUrl] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [tag, setTag] = useState('')
  const [type, setType] = useState('')
  const [favorites, setFavorites] = useState(false)
  const [editing, setEditing] = useState<string>()
  const [trash, setTrash] = useState(false)
  const [duplicate, setDuplicate] = useState<{ existing: SavedLink; value: string }>()
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>()
  const action = useAction()
  const add = useAction()

  function open(entry: SavedLink) {
    setDuplicate(undefined)
    if (entry.deletedAt) {
      setEditing(undefined)
      setTrash(true)
    } else {
      setEditing(entry.id)
    }
  }

  function save(value: string, allow = false) {
    void add.run(async () => {
      setFeedback(undefined)
      let id: string
      try {
        id = await linkLibrary.create(moduleId, value, allow)
      } catch (error) {
        if (error instanceof DuplicateLinkError) {
          setDuplicate({ existing: error.existing, value })
          return
        }
        throw error
      }
      setDuplicate(undefined)
      setUrl('')
      if (repos) {
        setFeedback({ message: 'Repository saved. Fetching GitHub details…', error: false })
        try {
          await linkLibrary.refreshRepo(id)
          setFeedback({ message: 'Repository and GitHub details saved.', error: false })
        } catch (error) {
          setFeedback({ message: 'Repository saved. ' + errorMessage(error) + ' You can edit its details or refresh metadata later.', error: true })
        }
      } else {
        setFeedback({ message: 'Source saved. Open Edit to add what you learned.', error: false })
        void linkLibrary.cacheSocialThumbnail(id).catch(() => {})
      }
    })
  }

  const categories = [...new Set(entries?.map(entry => entry.data.category).filter(Boolean))].sort()
  const tags = [...new Set(entries?.flatMap(entry => entry.data.tags))].sort()
  const types = repos ? [...new Set(entries?.flatMap(entry =>
    entry.data.kind === 'github-repo' && entry.data.repo.language ? [entry.data.repo.language] : [],
  ))].sort() : platforms

  const query = search.toLowerCase().trim()
  const shown = entries?.filter(entry => {
    const data = entry.data
    const indexed = data.kind === 'social-link' ?
      [data.platform, data.learned, data.takeaways, data.transcript, ...data.resources.flatMap(item => [item.title, item.url])] :
      [data.repo.owner, data.repo.name, data.repo.description, data.repo.license, data.repo.language]
    return (!favorites || data.favorite) && (!category || data.category === category) && (!tag || data.tags.includes(tag)) &&
      (!type || (data.kind === 'social-link' ? data.platform : data.repo.language) === type) &&
      [entry.title, data.url, data.category, data.notes, ...data.tags, ...indexed].join(' ').toLowerCase().includes(query)
  }).sort((a, b) => Number(b.data.favorite) - Number(a.data.favorite) || b.createdAt.localeCompare(a.createdAt))

  const active = entries?.find(entry => entry.id === editing)
  return <div className="space-y-5">
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault()
      if (url.trim() && !add.busy) save(url)
    }}>
      <div className="min-w-48 flex-1">
        <Field label={repos ? 'Public GitHub repository URL' : 'Source URL'}>
          <input type="url" required className={input} value={url} readOnly={add.busy}
            placeholder={repos ? 'https://github.com/owner/repository' : 'https://…'} onChange={event => setUrl(event.target.value)} />
        </Field>
      </div>
      <button className={button} disabled={!url.trim() || add.busy}><Plus size={16} /> {repos ? 'Save repository' : 'Save source'}</button>
      <button type="button" className={button} aria-label="Open Trash" title="Open Trash" onClick={() => setTrash(true)}><Trash2 size={16} aria-hidden="true" /></button>
    </form>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className="text-sm">{feedback.message}</p>}
    <Feedback error={add.error || action.error} />
    <section aria-label="Filter saved links" className="space-y-2 border-y border-neutral-200 py-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Search"><input type="search" className={input} value={search} onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="Category"><select className={input} value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>{categories.map(item => <option key={item}>{item}</option>)}
        </select></Field>
        <Field label="Tag"><select className={input} value={tag} onChange={event => setTag(event.target.value)}>
          <option value="">All tags</option>{tags.map(item => <option key={item}>{item}</option>)}
        </select></Field>
        <Field label={repos ? 'Language' : 'Platform'}><select className={input} value={type} onChange={event => setType(event.target.value)}>
          <option value="">{repos ? 'All languages' : 'All platforms'}</option>{types.map(item => <option key={item}>{item}</option>)}
        </select></Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={favorites}
        onChange={event => setFavorites(event.target.checked)} />Favorites only</label>
    </section>
    {!shown ? <p role="status">Loading saved links…</p> : shown.length === 0 ?
      <p className="text-sm text-neutral-600">{entries?.length ? 'No matches for these filters.' : repos ? 'No repositories saved yet.' : 'No discoveries saved yet.'}</p> :
      <ul aria-label="Saved links" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map(entry => <li key={entry.id} className="min-w-0">
          <SavedCard entry={entry} busy={action.busy} edit={() => setEditing(entry.id)}
            favorite={() => void action.run(() => linkLibrary.favorite(entry.id))} />
        </li>)}
      </ul>}
    {active && <LinkEditor key={active.id} entry={active} close={() => setEditing(undefined)} open={open} />}
    {duplicate && <DuplicateWarning duplicate={duplicate} error={add.error} allowCopy={!repos}
      open={open} busy={add.busy} close={() => setDuplicate(undefined)} save={() => save(duplicate.value, true)} />}
    {trash && <Modal title="Trash" close={() => setTrash(false)}><Trash /></Modal>}
  </div>
}


