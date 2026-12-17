import { useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { pathFor } from '../../app/registry'
import { button, input } from '../../app/ui'
import { Field } from '../checklist/controls'
import { roadmaps } from '../roadmaps/service'
import {
  CommonFields, commonValues, EditorForm, KnowledgeLibrary, ResourceLinks, TextDetails, type EditorProps,
} from './Library'
import { learningItems, resourceUrls, statuses, type KnowledgeRecord, type LearningFields, type LearningStatus } from './model'

function LearningEditor({ record, close, save }: EditorProps<LearningFields>) {
  const data = record?.data
  const [status, setStatus] = useState<LearningStatus>(data?.status ?? statuses[0])
  const [progress, setProgress] = useState(data?.progress ?? 0)
  const [roadmapId, setRoadmapId] = useState(data?.roadmapId ?? '')
  const roads = useLiveQuery(() => roadmaps.list())
  return <EditorForm title={record ? 'Edit learning item' : 'Add learning item'} close={close} save={value => save(value('title'), {
    ...commonValues(value), status, progress: Number.isNaN(progress) ? 0 : progress, startDate: value('start'), targetDate: value('target'),
    completionDate: value('completion'), roadmapId, resources: resourceUrls(value('resources')), notes: value('notes'),
  })}>
    <Field label="Title"><input name="title" className={input} defaultValue={record?.title} autoFocus required /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Status"><select className={input} value={status} onChange={event => setStatus(event.target.value as LearningStatus)}>
        {statuses.map(option => <option key={option}>{option}</option>)}
      </select></Field>
      <Field label="Progress (%)"><input className={input} type="number" min={0} max={100} step={1}
        value={status === 'Completed' ? 100 : Number.isNaN(progress) ? '' : progress} disabled={status === 'Completed'}
        onChange={event => setProgress(event.target.valueAsNumber)} /></Field>
      <Field label="Start date"><input name="start" type="date" className={input} defaultValue={data?.startDate} /></Field>
      <Field label="Target completion date"><input name="target" type="date" className={input} defaultValue={data?.targetDate} /></Field>
      <Field label="Completion date"><input name="completion" type="date" className={input} defaultValue={data?.completionDate} /></Field>
      <Field label="Linked roadmap"><select className={input} value={roadmapId} onChange={event => setRoadmapId(event.target.value)}>
        <option value="">None</option>
        {roadmapId && !roads?.some(road => road.id === roadmapId) &&
          <option value={roadmapId}>{roads ? 'Unavailable roadmap' : 'Loading roadmap…'}</option>}
        {roads?.map(road => <option value={road.id} key={road.id}>{road.title}</option>)}
      </select></Field>
    </div>
    <CommonFields data={data} />
    <Field label="Resource links"><textarea name="resources" className={input} placeholder="One URL per line"
      rows={2} defaultValue={data?.resources.join('\n')} /></Field>
    <Field label="Personal notes"><textarea name="notes" className={input} rows={3} defaultValue={data?.notes} /></Field>
  </EditorForm>
}

function LearningProgress({ record: { data } }: { record: KnowledgeRecord<LearningFields> }) {
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <span>{data.status}</span>
    <progress className="h-2 w-28 accent-neutral-900" aria-label="Learning progress" value={data.progress} max={100} />
    <span>{data.progress}%</span>
  </div>
}

function LearningDetail({ record }: { record: KnowledgeRecord<LearningFields> }) {
  const { data, id } = record
  const road = useLiveQuery(async () => data.roadmapId ? (await roadmaps.read(data.roadmapId))?.road ?? null : null, [data.roadmapId])
  const dates = [['Started', data.startDate], ['Target', data.targetDate], ['Completed', data.completionDate]]
    .filter(([, date]) => date)
  return <>
    <LearningProgress record={record} />
    {dates.length > 0 && <dl className="flex flex-wrap gap-4 text-sm">
      {dates.map(([label, value]) => <div key={label}><dt className="text-neutral-600">{label}</dt><dd>{value}</dd></div>)}
    </dl>}
    <div className="flex flex-wrap items-center gap-3">
      <Link className={button} to={pathFor('time-block-maker') + '?' + new URLSearchParams({ learning: id })}>Schedule learning session</Link>
      {data.status === 'Completed' && <Link className={button} to={pathFor('skill-inventory') + '?' + new URLSearchParams({ learning: id })}>Add to Skill Inventory</Link>}
      {road && <Link className="break-words text-sm underline"
        to={pathFor('roadmaps') + '?' + new URLSearchParams({ roadmap: road.id })}>Open roadmap: {road.title}</Link>}
      {data.roadmapId && road === null && <span className="text-sm">Linked roadmap is unavailable.</span>}
    </div>
    <TextDetails label="Description" value={data.description} />
    <ResourceLinks links={data.resources} />
    <TextDetails label="Personal notes" value={data.notes} />
  </>
}

function LearningStats({ records }: { records: KnowledgeRecord<LearningFields>[] }) {
  const counts = new Map<LearningStatus, number>()
  for (const { data } of records) counts.set(data.status, (counts.get(data.status) ?? 0) + 1)
  return <dl aria-label="Learning statistics" className="flex flex-wrap gap-x-5 gap-y-2 border-y border-neutral-200 py-2 text-sm">
    <div><dt className="text-neutral-600">Total learning items</dt><dd className="font-semibold">{records.length}</dd></div>
    {statuses.map(status => <div key={status}>
      <dt className="text-neutral-600">{status}</dt><dd className="font-semibold">{counts.get(status) ?? 0}</dd>
    </div>)}
  </dl>
}

export function LearningTracker() {
  return <KnowledgeLibrary store={learningItems} addLabel="Add Learning Item" Editor={LearningEditor}
    Summary={LearningProgress} Detail={LearningDetail} Stats={LearningStats} canArchive
    filters={[{ label: 'Status', key: 'status', read: data => data.status, options: statuses }]} />
}
