import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { db } from '../../data/db'
import { library } from '../../data/library'
import { RecordFiles } from '../capture/Shared'
import { Feedback, Field, useAction } from '../checklist/controls'
import { OpenTrashButton } from '../Trash'
import { itemPath, resourceUrls, webUrl } from '../knowledge/model'
import { skills } from '../inventory/model'
import { opportunities } from './service'
import { eventArrangements, eventStatuses, jobArrangements, jobStatuses, jobTypes,
  type Check, type Event, type Job, type Opportunity, type OpportunityType } from './model'

const today = () => { const day = new Date(); return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-') }
const short = (value: string) => value ? new Date(value.length === 10 ? value + 'T00:00:00' : value).toLocaleString() : ''
function deadline(value: string) {
  if (!value) return ''
  const date = value.slice(0, 10)
  const days = Math.round((new Date(date + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 86_400_000)
  return `${short(value)} · ${days < 0 ? 'Expired' : days === 0 ? 'Today' : `${days} days remaining`}`
}
function Image({ item }: { item: Opportunity }) {
  const file = useLiveQuery(() => item.data.imageId ? db.attachments.get(item.data.imageId) : undefined, [item.data.imageId])
  const [url, setUrl] = useState('')
  useEffect(() => {
    setUrl('')
    if (!file || file.deletedAt || !file.mime.startsWith('image/')) return
    const next = URL.createObjectURL(file.blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url ? <img src={url} alt={item.moduleId === 'jobs-tracker' ? 'Company logo' : 'Event poster'} className="max-h-52 max-w-full object-contain" /> :
    <div className="grid h-24 w-32 place-items-center border border-neutral-200 text-xs text-neutral-500">{item.moduleId === 'jobs-tracker' ? 'Company' : (item.data.category || 'Event')}</div>
}
function ImagePicker({ item }: { item: Opportunity }) {
  const files = useLiveQuery(() => db.attachments.where('recordId').equals(item.id).toArray(), [item.id])
  const action = useAction()
  return <div className="max-w-xs"><Field label={item.moduleId === 'jobs-tracker' ? 'Company logo' : 'Event poster'}><select className={input} value={item.data.imageId}
    onChange={event => void action.run(() => opportunities.setImage(item.id, event.target.value))}>
    <option value="">None</option>{files?.filter(file => !file.deletedAt && file.mime.startsWith('image/')).map(file => <option key={file.id} value={file.id}>{file.name}</option>)}
  </select></Field><p className="text-xs text-neutral-600">Upload an image under Attachments, then select it here.</p><Feedback error={action.error} /></div>
}
function CommonFields({ item }: { item?: Opportunity }) {
  return <>
    <Field label="Description"><textarea className={input} name="description" rows={3} defaultValue={item?.data.description} /></Field>
    <div className="grid gap-2 sm:grid-cols-2">
      <Field label="Category"><input className={input} name="category" defaultValue={item?.data.category} /></Field>
      <Field label="Tags"><input className={input} name="tags" defaultValue={item?.data.tags.join(', ')} placeholder="Comma separated" /></Field>
    </div>
    <Field label="Personal notes"><textarea className={input} name="notes" rows={3} defaultValue={item?.data.notes} /></Field>
    <Field label="Resource links"><textarea className={input} name="resources" rows={2} defaultValue={item?.data.resources.join('\n')} placeholder="One URL per line" /></Field>
  </>
}
function Editor({ type, item, close, saved }: { type: OpportunityType; item?: Opportunity; close: () => void; saved: (id: string) => void }) {
  const job = type === 'jobs-tracker' ? item as Job | undefined : undefined
  const event = type === 'events-tracker' ? item as Event | undefined : undefined
  const action = useAction()
  const inventory = useLiveQuery(() => type === 'jobs-tracker' ? skills.list() : Promise.resolve([]), [type])
  return <Modal title={item ? 'Edit opportunity' : type === 'jobs-tracker' ? 'Add Job' : 'Add Event'} close={close}>
    <form className="space-y-3" onSubmit={formEvent => {
      formEvent.preventDefault()
      const data = new FormData(formEvent.currentTarget)
      const value = (key: string) => String(data.get(key) ?? '').trim()
      const lines = (key: string) => value(key).split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      const common = { description: value('description'), category: value('category'), tags: value('tags').split(',').map(tag => tag.trim()).filter(Boolean),
        notes: value('notes'), resources: resourceUrls(value('resources')), status: value('status') }
      void action.run(async () => {
        const id = type === 'jobs-tracker' ? await opportunities.saveJob(value('title'), { ...common,
          company: value('company'), postingUrl: value('postingUrl'), applicationUrl: value('applicationUrl'),
          jobType: value('jobType'), arrangement: value('arrangement'), location: value('location'), salary: value('salary'),
          currency: value('currency') || 'PHP', requiredSkills: value('requiredSkills').split(',').map(skill => skill.trim()).filter(Boolean),
          skillIds: data.getAll('skillId').map(String), learningLinks: job?.data.learningLinks ?? [],
          deadline: value('deadline'), appliedAt: value('appliedAt'), interviews: lines('interviews'),
          contact: value('contact'), contactInfo: value('contactInfo'),
        }, item?.id) : await opportunities.saveEvent(value('title'), { ...common,
          organizer: value('organizer'), website: value('website'), registrationUrl: value('registrationUrl'),
          start: value('start'), end: value('end'), registrationDeadline: value('registrationDeadline'),
          submissionDeadline: value('submissionDeadline'), resultDate: value('resultDate'), location: value('location'),
          arrangement: value('arrangement'), fee: value('fee'), currency: value('currency') || 'PHP', team: value('team'),
          eligibility: value('eligibility'), benefits: value('benefits'),
        }, item?.id)
        saved(id)
      })
    }}>
      <Field label={type === 'jobs-tracker' ? 'Job title' : 'Event name'}><input className={input} name="title" defaultValue={item?.title} autoFocus required /></Field>
      {type === 'jobs-tracker' ? <>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Company"><input name="company" className={input} defaultValue={job?.data.company} /></Field>
          <Field label="Job type"><select name="jobType" className={input} defaultValue={job?.data.jobType ?? 'Other'}>{jobTypes.map(option => <option key={option}>{option}</option>)}</select></Field>
          <Field label="Work arrangement"><select name="arrangement" className={input} defaultValue={job?.data.arrangement ?? 'Unspecified'}>{jobArrangements.map(option => <option key={option}>{option}</option>)}</select></Field>
          <Field label="Location"><input name="location" className={input} defaultValue={job?.data.location} /></Field>
          <Field label="Salary range"><input name="salary" className={input} defaultValue={job?.data.salary} /></Field>
          <Field label="Salary currency"><input name="currency" className={input} defaultValue={job?.data.currency ?? 'PHP'} /></Field>
          <Field label="Application deadline"><input name="deadline" type="date" className={input} defaultValue={job?.data.deadline} /></Field>
          <Field label="Application date"><input name="appliedAt" type="date" className={input} defaultValue={job?.data.appliedAt} /></Field>
        </div>
        <Field label="Interview dates"><textarea name="interviews" className={input} rows={2} defaultValue={job?.data.interviews.join('\n')} placeholder="One date or date-time per line" /></Field>
        <Field label="Required skills"><input name="requiredSkills" className={input} defaultValue={job?.data.requiredSkills.join(', ')} placeholder="Comma separated" /></Field>
        <Field label="Match skills in inventory"><select name="skillId" multiple size={Math.min(5, Math.max(2, inventory?.length ?? 2))} className={input} defaultValue={job?.data.skillIds ?? []}>
          {inventory?.map(skill => <option key={skill.id} value={skill.id}>{skill.title}</option>)}</select></Field>
        <Field label="Job posting URL"><input name="postingUrl" type="url" className={input} defaultValue={job?.data.postingUrl} /></Field>
        <Field label="Application URL"><input name="applicationUrl" type="url" className={input} defaultValue={job?.data.applicationUrl} /></Field>
        <div className="grid gap-2 sm:grid-cols-2"><Field label="Contact person"><input name="contact" className={input} defaultValue={job?.data.contact} /></Field>
          <Field label="Contact information"><input name="contactInfo" className={input} defaultValue={job?.data.contactInfo} /></Field></div>
      </> : <>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Organizer"><input name="organizer" className={input} defaultValue={event?.data.organizer} /></Field>
          <Field label="Location"><input name="location" className={input} defaultValue={event?.data.location} /></Field>
          <Field label="Arrangement"><select name="arrangement" className={input} defaultValue={event?.data.arrangement ?? 'Unspecified'}>{eventArrangements.map(option => <option key={option}>{option}</option>)}</select></Field>
          <Field label="Registration fee"><input name="fee" className={input} defaultValue={event?.data.fee} /></Field>
          <Field label="Currency"><input name="currency" className={input} defaultValue={event?.data.currency ?? 'PHP'} /></Field>
          <Field label="Start"><input name="start" type="datetime-local" className={input} defaultValue={event?.data.start} /></Field>
          <Field label="End"><input name="end" type="datetime-local" className={input} defaultValue={event?.data.end} /></Field>
          <Field label="Registration deadline"><input name="registrationDeadline" type="datetime-local" className={input} defaultValue={event?.data.registrationDeadline} /></Field>
          <Field label="Submission deadline"><input name="submissionDeadline" type="datetime-local" className={input} defaultValue={event?.data.submissionDeadline} /></Field>
          <Field label="Result announcement"><input name="resultDate" type="date" className={input} defaultValue={event?.data.resultDate} /></Field>
        </div>
        <Field label="Official website"><input name="website" type="url" className={input} defaultValue={event?.data.website} /></Field>
        <Field label="Registration URL"><input name="registrationUrl" type="url" className={input} defaultValue={event?.data.registrationUrl} /></Field>
        <Field label="Team information"><textarea name="team" className={input} rows={2} defaultValue={event?.data.team} /></Field>
        <Field label="Eligibility requirements"><textarea name="eligibility" className={input} rows={2} defaultValue={event?.data.eligibility} /></Field>
        <Field label="Prize or benefits"><textarea name="benefits" className={input} rows={2} defaultValue={event?.data.benefits} /></Field>
      </>}
      <CommonFields item={item} />
      <Field label="Status"><select name="status" className={input} defaultValue={item?.data.status ?? 'Interested'}>{(type === 'jobs-tracker' ? jobStatuses : eventStatuses).map(value => <option key={value}>{value}</option>)}</select></Field>
      <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save opportunity</button>
    </form>
  </Modal>
}

function Checks({ item }: { item: Opportunity }) {
  const [title, setTitle] = useState('')
  const [edit, setEdit] = useState<Check>()
  const action = useAction()
  const checks = item.data.checks ?? []
  function save(next: Check[]) { void action.run(() => opportunities.checks(item.id, next)) }
  return <section className="space-y-2 border-t border-neutral-200 pt-3">
    <h3 className="font-semibold">{item.moduleId === 'jobs-tracker' ? 'Application requirements' : 'Preparation checklist'} · {checks.filter(check => check.done).length}/{checks.length}</h3>
    <ul className="space-y-2">{checks.map((check, index) => <li key={check.id} className="flex flex-wrap items-center gap-2 text-sm">
      <label className="flex min-w-32 flex-1 items-center gap-2"><input type="checkbox" className="size-5 accent-black" checked={check.done}
        onChange={() => save(checks.map(row => row.id === check.id ? { ...row, done: !row.done } : row))} />{check.title}</label>
      <button className={button} onClick={() => setEdit(check)}>Edit</button>
      <button className={button} disabled={index === 0} onClick={() => { const next = [...checks]; next.splice(index - 1, 0, ...next.splice(index, 1)); save(next) }}>↑</button>
      <button className={button} disabled={index === checks.length - 1} onClick={() => { const next = [...checks]; next.splice(index + 1, 0, ...next.splice(index, 1)); save(next) }}>↓</button>
      <button className={button} onClick={() => save(checks.filter(row => row.id !== check.id))}>Remove</button>
    </li>)}</ul>
    <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); if (!title.trim()) return
      save([...checks, { id: crypto.randomUUID(), title: title.trim(), done: false }]); setTitle('') }}>
      <input className={input + ' max-w-sm'} aria-label="New checklist item" value={title} onChange={event => setTitle(event.target.value)} />
      <button className={button}>Add item</button>
    </form><Feedback error={action.error} />
    {edit && <Modal title="Edit checklist item" close={() => setEdit(undefined)}><form className="space-y-2" onSubmit={event => { event.preventDefault(); save(checks.map(row => row.id === edit.id ? edit : row)); setEdit(undefined) }}>
      <Field label="Item title"><input className={input} value={edit.title} onChange={event => setEdit({ ...edit, title: event.target.value })} required /></Field>
      <button className={button}>Save item</button></form></Modal>}
  </section>
}

function TaskMaker({ item, close }: { item: Opportunity; close: () => void }) {
  const action = useAction()
  const isJob = item.moduleId === 'jobs-tracker'
  const job = item as Job
  const event = item as Event
  const [purpose, setPurpose] = useState(isJob ? 'Application' : 'Registration')
  const options = isJob ? ['Application', 'Interview preparation', 'Assessment'] : ['Registration', 'Submission', 'Event preparation']
  const existing = item.data.taskLinks?.find(link => link.purpose === purpose)
  const title = isJob ? `${purpose}: ${item.title}` : `${purpose}: ${item.title}`
  const due = isJob ? (purpose === 'Interview preparation' ? job.data.interviews[0] ?? '' : job.data.deadline) :
    purpose === 'Submission' ? event.data.submissionDeadline : purpose === 'Registration' ? event.data.registrationDeadline : event.data.start
  return <Modal title="Create Checklist task" close={close}><div className="space-y-3">
    <Field label="Purpose"><select className={input} value={purpose} onChange={event => setPurpose(event.target.value)}>{options.map(value => <option key={value}>{value}</option>)}</select></Field>
    {existing ? <Link className={button} to={'/checklist?task=' + encodeURIComponent(existing.taskId)}>Open existing task</Link> :
      <form className="space-y-3" key={purpose} onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget)
        void action.run(async () => { await opportunities.createTask(item.id, purpose, String(data.get('title') ?? ''), String(data.get('description') ?? ''), String(data.get('deadline') ?? ''), String(data.get('priority') ?? 'None') as 'None' | 'Low' | 'Medium' | 'High'); close() }) }}>
        <Field label="Task title"><input name="title" className={input} defaultValue={title} required /></Field>
        <Field label="Description"><textarea name="description" className={input} rows={2} defaultValue={item.data.description} /></Field>
        <div className="grid gap-2 sm:grid-cols-2"><Field label="Due date"><input name="deadline" type="date" className={input} defaultValue={due?.slice(0, 10)} /></Field>
          <Field label="Priority"><select name="priority" className={input}><option>None</option><option>Low</option><option>Medium</option><option>High</option></select></Field></div>
        <Feedback error={action.error} /><button className={button} disabled={action.busy}>Create task</button>
      </form>}
  </div></Modal>
}

function Detail({ item, onEdit, onDelete }: { item: Opportunity; onEdit: () => void; onDelete: () => void }) {
  const action = useAction()
  const [task, setTask] = useState(false)
  const skillsList = useLiveQuery(() => item.moduleId === 'jobs-tracker' ? skills.list() : Promise.resolve([]), [item.moduleId])
  const job = item as Job
  const event = item as Event
  const urls = item.moduleId === 'jobs-tracker' ? [job.data.postingUrl, job.data.applicationUrl] : [event.data.website, event.data.registrationUrl]
  const statusOptions = item.moduleId === 'jobs-tracker' ? jobStatuses : eventStatuses
  const schedule = item.moduleId === 'jobs-tracker' ? ['Interview', 'Application preparation'] : ['Event participation', 'Event preparation', 'Certification study']
  return <article className="space-y-4">
    <div className="flex flex-wrap items-start gap-4"><Image item={item} /><div className="min-w-0 flex-1"><h2 className="break-words text-2xl font-semibold">{item.title}</h2>
      <p className="text-sm text-neutral-600">{item.moduleId === 'jobs-tracker' ? job.data.company : event.data.organizer}</p></div></div>
    <div className="flex flex-wrap gap-2"><button className={button} onClick={onEdit}>Edit</button>
      <button className={button} onClick={() => void action.run(() => opportunities.duplicate(item.id))}>Duplicate</button>
      <button className={button} onClick={() => void action.run(() => opportunities.toggle(item.id, 'favorite'))}>{item.data.favorite ? 'Unfavorite' : 'Favorite'}</button>
      <button className={button} onClick={() => void action.run(() => opportunities.toggle(item.id, 'archived'))}>{item.data.archived ? 'Unarchive' : 'Archive'}</button>
      <TrashButton className={button} onClick={onDelete} label="Move to Trash" /></div>
    <Field label="Status"><select className={input + ' max-w-xs'} value={item.data.status} onChange={event => void action.run(() => opportunities.setStatus(item.id, event.target.value))}>
      {statusOptions.map(status => <option key={status}>{status}</option>)}</select></Field>
    <p className="whitespace-pre-wrap text-sm">{item.data.description}</p>
    <div className="grid gap-1 text-sm sm:grid-cols-2">
      {item.moduleId === 'jobs-tracker' ? <>
        <p>Type: {job.data.jobType} · {job.data.arrangement}</p><p>Location: {job.data.location || 'Unspecified'}</p>
        {job.data.salary && <p>Salary: {job.data.salary} {job.data.currency}</p>}
        {job.data.deadline && <p>Application deadline: {deadline(job.data.deadline)}</p>}
        {job.data.appliedAt && <p>Applied: {short(job.data.appliedAt)}</p>}
        {job.data.interviews.map((day, index) => <p key={index}>Interview: {short(day)}</p>)}
        {job.data.contact && <p>Contact: {job.data.contact} · {job.data.contactInfo}</p>}
      </> : <>
        <p>Category: {event.data.category || 'Uncategorized'} · {event.data.arrangement}</p><p>Location: {event.data.location || 'Unspecified'}</p>
        {event.data.start && <p>Starts: {short(event.data.start)}</p>}{event.data.end && <p>Ends: {short(event.data.end)}</p>}
        {event.data.registrationDeadline && <p>Registration: {deadline(event.data.registrationDeadline)}</p>}
        {event.data.submissionDeadline && <p>Submission: {deadline(event.data.submissionDeadline)}</p>}
        {event.data.resultDate && <p>Results: {short(event.data.resultDate)}</p>}
        {event.data.fee && <p>Fee: {event.data.fee} {event.data.currency}</p>}
        {event.data.team && <p>Team: {event.data.team}</p>}{event.data.eligibility && <p>Eligibility: {event.data.eligibility}</p>}
        {event.data.benefits && <p>Benefits: {event.data.benefits}</p>}
      </>}
    </div>
    {urls.filter(Boolean).map(url => <p key={url} className="break-all text-sm">{webUrl(url) ? <a className="underline" href={url} target="_blank" rel="noreferrer">{url}</a> : url}</p>)}
    {item.moduleId === 'jobs-tracker' && <section className="space-y-1 text-sm"><h3 className="font-semibold">Required skills</h3>
      {job.data.requiredSkills.map(requirement => { const matched = skillsList?.find(skill => job.data.skillIds.includes(skill.id) && skill.title.toLowerCase() === requirement.toLowerCase())
        const learning = job.data.learningLinks.find(link => link.requirement === requirement)
        return <div key={requirement} className="flex flex-wrap items-center gap-2"><span>{requirement} · {matched ? 'In Skill Inventory' : 'Unmatched'}</span>
          {matched && <Link className="underline" to={itemPath('skill-inventory', matched.id)}>Open skill</Link>}
          {learning ? <Link className="underline" to={itemPath('learning-tracker', learning.learningId)}>Open learning item</Link> :
            !matched && <button className={button} onClick={() => void action.run(() => opportunities.createLearning(item.id, requirement))}>Add to Learning Tracker</button>}
        </div> })}</section>}
    {item.data.notes && <p className="whitespace-pre-wrap text-sm">{item.data.notes}</p>}
    {item.data.resources.map(url => <p key={url} className="break-all text-sm"><a className="underline" href={url} target="_blank" rel="noreferrer">{url}</a></p>)}
    <Checks item={item} />
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setTask(true)}>Create Checklist task</button>
      {schedule.map(purpose => <Link key={purpose} className={button} to={'/time-block-maker?' + new URLSearchParams({ opportunity: item.id, purpose })}>Schedule {purpose.toLowerCase()}</Link>)}</div>
    {item.data.taskLinks.map(link => <Link key={link.purpose} className="block text-sm underline" to={'/checklist?task=' + encodeURIComponent(link.taskId)}>Open task: {link.purpose}</Link>)}
    <details className="text-sm"><summary className="cursor-pointer">Status history</summary><ol className="mt-2 space-y-1">{item.data.history.map((entry, index) =>
      <li key={index}>{entry.status} · {new Date(entry.at).toLocaleString()}</li>)}</ol></details>
    <ImagePicker item={item} /><RecordFiles id={item.id} /><Feedback error={action.error} />
    {task && <TaskMaker item={item} close={() => setTask(false)} />}
  </article>
}

export function OpportunityTracker({ type }: { type: OpportunityType }) {
  const [params, setParams] = useSearchParams()
  const id = params.get('item')
  const [editing, setEditing] = useState(false)
  const [trash, setTrash] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const [arrangement, setArrangement] = useState('')
  const [location, setLocation] = useState('')
  const [tag, setTag] = useState('')
  const [organizer, setOrganizer] = useState('')
  const [jobType, setJobType] = useState('')
  const [view, setView] = useState('List')
  const [scope, setScope] = useState('Upcoming')
  const [sort, setSort] = useState('Recently updated')
  const [favorites, setFavorites] = useState(false)
  const [archived, setArchived] = useState(false)
  const action = useAction()
  const jobs = useLiveQuery(() => type === 'jobs-tracker' ? opportunities.jobs() : Promise.resolve([]), [type])
  const events = useLiveQuery(() => type === 'events-tracker' ? opportunities.events() : Promise.resolve([]), [type])
  const entries: Opportunity[] = type === 'jobs-tracker' ? jobs ?? [] : events ?? []
  const item = entries.find(entry => entry.id === id)
  const query = search.trim().toLowerCase()
  const rows = entries.filter(entry => entry.data.archived === archived && (!favorites || entry.data.favorite) &&
    (!status || entry.data.status === status) && (!category || entry.data.category === category) &&
    (!arrangement || (type === 'jobs-tracker' ? (entry as Job).data.arrangement : (entry as Event).data.arrangement) === arrangement) &&
    (!location || (type === 'jobs-tracker' ? (entry as Job).data.location : (entry as Event).data.location) === location) &&
    (!tag || entry.data.tags.includes(tag)) &&
    (type === 'jobs-tracker' ? (!jobType || (entry as Job).data.jobType === jobType) :
      (!organizer || (entry as Event).data.organizer === organizer) &&
      (scope === 'All' || (scope === 'Favorites' ? entry.data.favorite : scope === 'Upcoming' ?
        !((entry as Event).data.end || (entry as Event).data.start) || ((entry as Event).data.end || (entry as Event).data.start).slice(0, 10) >= today() :
        !!((entry as Event).data.end || (entry as Event).data.start) && ((entry as Event).data.end || (entry as Event).data.start).slice(0, 10) < today()))) &&
    [entry.title, entry.data.description, entry.data.category, entry.data.notes, ...entry.data.tags,
      ...(type === 'jobs-tracker' ? [(entry as Job).data.company, ...(entry as Job).data.requiredSkills] : [(entry as Event).data.organizer])]
      .join(' ').toLowerCase().includes(query))
  rows.sort((a, b) => {
    if (sort === 'Recently added') return b.createdAt.localeCompare(a.createdAt)
    if (sort === 'Recently updated') return b.data.updatedAt.localeCompare(a.data.updatedAt)
    const read = (entry: Opportunity) => type === 'jobs-tracker' ? (entry as Job).data.deadline :
      sort === 'Registration deadline' ? (entry as Event).data.registrationDeadline :
        sort === 'Submission deadline' ? (entry as Event).data.submissionDeadline : (entry as Event).data.start
    return (read(a) || '9999').localeCompare(read(b) || '9999')
  })
  const todayTime = new Date().toISOString()
  const counts = type === 'jobs-tracker' ? [
    ['Saved opportunities', entries.length], ['Applications submitted', entries.filter(entry => (entry as Job).data.appliedAt || ['Applied', 'Assessment', 'Interview', 'Offer Received', 'Accepted', 'Rejected'].includes(entry.data.status)).length],
    ['Upcoming interviews', entries.reduce((total, entry) => total + (entry as Job).data.interviews.filter(day => day >= todayTime.slice(0, day.length)).length, 0)],
    ['Offers received', entries.filter(entry => entry.data.status === 'Offer Received' || entry.data.status === 'Accepted').length],
    ['Upcoming deadlines', entries.filter(entry => (entry as Job).data.deadline >= today()).length],
  ] as const : []
  return <div className="space-y-4">
    {id ? <><button className={button} onClick={() => setParams({})}>Back to {type === 'jobs-tracker' ? 'jobs' : 'events'}</button>
      {item ? <Detail item={item} onEdit={() => setEditing(true)} onDelete={() => setTrash(true)} /> : entries && <p role="status">This opportunity is unavailable. Check Trash for deleted records.</p>}
    </> : <>
      <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setEditing(true)}>Add {type === 'jobs-tracker' ? 'Job' : 'Event'}</button>
        <button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>Favorites</button>
        <button className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={archived} onClick={() => setArchived(!archived)}>Archived</button><OpenTrashButton /></div>
      {type === 'jobs-tracker' && <dl className="flex flex-wrap gap-4 border-y border-neutral-200 py-2 text-sm">{counts.map(([label, count]) => <div key={label}><dt className="text-neutral-600">{label}</dt><dd className="font-semibold">{count}</dd></div>)}</dl>}
      {type === 'events-tracker' && <div className="flex flex-wrap gap-2">{['Upcoming', 'All', 'Past', 'Favorites'].map(value => <button key={value} className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={scope === value} onClick={() => setScope(value)}>{value}</button>)}</div>}
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Search"><input type="search" className={input} value={search} onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="Status filter"><select className={input} value={status} onChange={event => setStatus(event.target.value)}><option value="">All</option>{(type === 'jobs-tracker' ? jobStatuses : eventStatuses).map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Category filter"><select className={input} value={category} onChange={event => setCategory(event.target.value)}><option value="">All</option>{[...new Set(entries.map(entry => entry.data.category).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Arrangement filter"><select className={input} value={arrangement} onChange={event => setArrangement(event.target.value)}><option value="">All</option>{(type === 'jobs-tracker' ? jobArrangements : eventArrangements).map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Location filter"><select className={input} value={location} onChange={event => setLocation(event.target.value)}><option value="">All</option>{[...new Set(entries.map(entry => (entry as Job).data.location).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Tag filter"><select className={input} value={tag} onChange={event => setTag(event.target.value)}><option value="">All</option>{[...new Set(entries.flatMap(entry => entry.data.tags))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
        {type === 'jobs-tracker' ? <Field label="Job type filter"><select className={input} value={jobType} onChange={event => setJobType(event.target.value)}><option value="">All</option>{jobTypes.map(value => <option key={value}>{value}</option>)}</select></Field> :
          <Field label="Organizer filter"><select className={input} value={organizer} onChange={event => setOrganizer(event.target.value)}><option value="">All</option>{[...new Set(entries.map(entry => (entry as Event).data.organizer).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>}
        <Field label="Sort"><select className={input} value={sort} onChange={event => setSort(event.target.value)}>{(type === 'jobs-tracker' ? ['Recently updated', 'Recently added', 'Application deadline'] :
          ['Recently updated', 'Recently added', 'Event date', 'Registration deadline', 'Submission deadline']).map(value => <option key={value}>{value}</option>)}</select></Field>
        {type === 'jobs-tracker' && <Field label="View"><select className={input} value={view} onChange={event => setView(event.target.value)}><option>List</option><option>Kanban</option></select></Field>}
      </div>
      {rows.length === 0 && <p role="status" className="text-sm">No matching {type === 'jobs-tracker' ? 'jobs' : 'events'}.</p>}
      {type === 'jobs-tracker' && view === 'Kanban' ? <div className="flex gap-3 overflow-x-auto pb-3">{jobStatuses.map(column => <section key={column} className="w-48 shrink-0 border border-neutral-200 p-2">
        <h2 className="mb-2 font-semibold">{column} ({rows.filter(row => row.data.status === column).length})</h2>
        {rows.filter(row => row.data.status === column).map(row => <div key={row.id} className="space-y-2 border-t border-neutral-200 py-2 text-sm"><Link className="font-medium underline" to={itemPath(type, row.id)}>{row.title}</Link>
          <select aria-label={'Status for ' + row.title} className={input} value={row.data.status} onChange={event => void action.run(() => opportunities.setStatus(row.id, event.target.value))}>{jobStatuses.map(value => <option key={value}>{value}</option>)}</select></div>)}</section>)}</div> :
        <ul className="divide-y divide-neutral-200">{rows.map(row => <li key={row.id} className="flex flex-wrap items-start gap-3 py-3">
          <Image item={row} /><div className="min-w-0 flex-1 space-y-1"><Link className="break-words font-semibold underline" to={itemPath(type, row.id)}>{row.title}</Link>
            <p className="text-sm text-neutral-600">{row.data.status} · {type === 'jobs-tracker' ? (row as Job).data.company : (row as Event).data.organizer}</p>
            {type === 'jobs-tracker' ? (row as Job).data.deadline && <p className="text-xs">Application: {deadline((row as Job).data.deadline)}</p> : <>
              {(row as Event).data.start && <p className="text-xs">Event: {short((row as Event).data.start)}</p>}
              {(row as Event).data.registrationDeadline && <p className="text-xs">Registration: {deadline((row as Event).data.registrationDeadline)}</p>}
              {(row as Event).data.submissionDeadline && <p className="text-xs">Submission: {deadline((row as Event).data.submissionDeadline)}</p>}
            </>}
          </div></li>)}</ul>}
    </>}
    <Feedback error={action.error} />
    {editing && <Editor type={type} item={item} close={() => setEditing(false)} saved={saved => { setEditing(false); setParams({ item: saved }) }} />}
    {trash && item && <Modal title="Move to Trash?" close={() => setTrash(false)}><p className="mb-3">Restore this opportunity from Trash later. Linked Checklist tasks stay in place.</p>
      <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(async () => { await library.setTrashed('record', item.id, true); setTrash(false); setParams({}) })} label="Move to Trash" /></Modal>}
  </div>
}
