import { useState } from 'react'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { parseTags } from '../capture/service'
import { DestinationLink, RecordFiles } from '../capture/Shared'
import { Feedback, Field, useAction } from '../checklist/controls'
import { priorities, type Priority } from '../checklist/model'
import { byOrder, emptyNode, emptyRoad, isRequired, levels, nodeTypes, statuses, visibleGraph,
  type NodeFields, type NodeType, type RoadGraph, type Roadmap, type RoadmapFields, type RoadNode, type Status } from './model'
import { parseLinks, roadmaps, type RoadAction } from './service'

type Submit = (action: () => Promise<unknown>) => Promise<boolean>
const text = (data: FormData, key: string) => String(data.get(key) ?? '')

export function RoadForm({ road, close, save }: {
  road?: Roadmap; close: () => void; save: (title: string, fields: RoadmapFields) => Promise<unknown>
}) {
  const action = useAction()
  const fields = road?.data ?? emptyRoad
  return <Modal title={road ? 'Edit roadmap' : 'Create roadmap'} close={() => { if (!action.busy) close() }}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void action.run(async () => {
        await save(text(form, 'title'), {
          description: text(form, 'description'), category: text(form, 'category').trim(),
          tags: parseTags(text(form, 'tags')), target: text(form, 'target'),
        })
        close()
      })
    }}>
      <Field label="Roadmap title"><input name="title" className={input} defaultValue={road?.title ?? ''} autoFocus required /></Field>
      <Field label="Description"><textarea name="description" className={input} rows={3} defaultValue={fields.description} /></Field>
      <Field label="Category"><input name="category" className={input} defaultValue={fields.category} /></Field>
      <Field label="Tags (comma separated)"><input name="tags" className={input} defaultValue={fields.tags.join(', ')} /></Field>
      <Field label="Target completion date"><input name="target" type="date" className={input} defaultValue={fields.target} /></Field>
      <Feedback error={action.error} />
      <button className={button} disabled={action.busy}>{road ? 'Save roadmap' : 'Create roadmap'}</button>
    </form>
  </Modal>
}

export function NewNode({ graph, parent, sibling, error, close, save }: {
  graph: RoadGraph; parent: string; sibling: boolean; error: string; close: () => void
  save: (parentId: string, title: string, fields: NodeFields) => Promise<boolean>
}) {
  const action = useAction()
  return <Modal title={sibling ? 'Add sibling node' : 'Add node'} close={() => { if (!action.busy) close() }}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void action.run(async () => {
        const ok = await save(text(form, 'parent'), text(form, 'title'), { ...emptyNode, type: text(form, 'type') as NodeType })
        if (ok) close()
      })
    }}>
      <Field label="Node title"><input name="title" className={input} autoFocus required /></Field>
      <Field label="Node type"><select name="type" className={input} defaultValue={emptyNode.type}>
        {nodeTypes.map(type => <option key={type}>{type}</option>)}
      </select></Field>
      <Field label={sibling ? 'Sibling of' : 'Child of'}><select name="parent" className={input} defaultValue={parent}>
        {visibleGraph(graph).nodes.filter(node => !sibling || node.id !== graph.road.data.rootId)
          .sort(byOrder).map(node => <option key={node.id} value={node.id}>{node.title}</option>)}
      </select></Field>
      <Feedback error={action.error} />
      <Feedback error={error} />
      <button className={button} disabled={action.busy}>Create node</button>
    </form>
  </Modal>
}

export function NodeEditor({ graph, node, close, run, commit, error, busy, child }: {
  graph: RoadGraph; node: RoadNode; close: () => void; run: Submit; commit: (action: () => Promise<RoadAction>) => Promise<boolean>; error: string; busy: boolean
  child: (parent: string, sibling: boolean) => void
}) {
  const [confirmTrash, setConfirmTrash] = useState(false)
  const roadId = graph.road.id
  const root = node.id === graph.road.data.rootId
  const visible = visibleGraph(graph)
  const depths = levels(visible.nodes, visible.edges, graph.road.data.rootId)
  const siblings = visible.nodes.filter(item => depths.get(item.id) === depths.get(node.id)).sort(byOrder)
  const index = siblings.findIndex(item => item.id === node.id)
  const incoming = visible.edges.filter(edge => edge.data.to === node.id)
  const connected = graph.edges.filter(edge => !edge.data.disabled && (edge.data.to === node.id || edge.data.from === node.id))
  const others = visible.nodes.filter(other => other.id !== node.id).sort(byOrder)
  const nodeById = new Map(graph.nodes.map(item => [item.id, item]))
  const missing = incoming.map(edge => nodeById.get(edge.data.from)!)
    .filter(item => item.id !== graph.road.data.rootId && isRequired(item) && item.data.status !== 'Completed')
  const canConvert = node.data.type === 'Milestone' || node.data.type === 'Task'

  return <Modal title="Edit roadmap node" close={() => { if (!busy) close() }}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void commit(() => roadmaps.editNode(roadId, node.id, text(form, 'title'), {
          description: text(form, 'description'), type: root ? 'Goal' : text(form, 'type') as NodeType,
          status: text(form, 'status') as Status, priority: text(form, 'priority') as Priority,
          target: text(form, 'target'), duration: text(form, 'duration'), optional: form.has('optional'),
          tags: parseTags(text(form, 'tags')), links: parseLinks(text(form, 'links')), archived: form.has('archived'),
      })).then(ok => { if (ok) close() })
    }}>
      <Field label="Node title"><input name="title" className={input} defaultValue={node.title} required /></Field>
      <Field label="Description or personal notes"><textarea name="description" rows={3} className={input} defaultValue={node.data.description} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Node type"><select name="type" className={input} defaultValue={node.data.type} disabled={root}>
          {nodeTypes.map(type => <option key={type}>{type}</option>)}
        </select></Field>
        <Field label="Status"><select name="status" className={input} defaultValue={node.data.status}>
          {statuses.map(status => <option key={status}>{status}</option>)}
        </select></Field>
        <Field label="Priority"><select name="priority" className={input} defaultValue={node.data.priority}>
          {priorities.map(priority => <option key={priority}>{priority}</option>)}
        </select></Field>
        <Field label="Target date"><input name="target" className={input} type="date" defaultValue={node.data.target} /></Field>
      </div>
      <Field label="Estimated duration"><input name="duration" className={input} defaultValue={node.data.duration} placeholder="e.g. 2 weeks" /></Field>
      <Field label="Tags (comma separated)"><input name="tags" className={input} defaultValue={node.data.tags.join(', ')} /></Field>
      <Field label="Resource links (one URL per line)"><textarea name="links" className={input} rows={2} defaultValue={node.data.links.join('\n')} /></Field>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex gap-2"><input name="optional" type="checkbox" defaultChecked={node.data.optional} />Optional node</label>
        {!root && <label className="flex gap-2"><input name="archived" type="checkbox" defaultChecked={node.data.archived} />Archived node</label>}
      </div>
      {missing.length > 0 && <p className="text-sm" role="status">Unfinished required prerequisites: {missing.map(item => item.title).join(', ')}.</p>}
      <button className={button} disabled={busy}>Save node</button>
    </form>
    <Feedback error={error} />
    {node.data.links.length > 0 && <ul className="my-3 space-y-1 text-sm">
      {node.data.links.map(link => <li key={link}><a href={link} target="_blank" rel="noreferrer" className="break-all underline">{link}</a></li>)}
    </ul>}
    {!node.data.archived && <section className="mt-4 space-y-3 border-t border-neutral-200 pt-4">
      <h3 className="font-semibold">Structure</h3>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={() => child(node.id, false)}>Add child</button>
        {!root && <button className={button} disabled={busy} onClick={() => child(node.id, true)}>Add sibling</button>}
        <button className={button} disabled={busy} onClick={() => void commit(() => roadmaps.duplicateNode(roadId, node.id))}>Duplicate node</button>
        {!root && <button className={button} disabled={busy || index <= 0} onClick={() => void commit(() => roadmaps.move(roadId, node.id, -1))}>Move earlier</button>}
        {!root && <button className={button} disabled={busy || index >= siblings.length - 1} onClick={() => void commit(() => roadmaps.move(roadId, node.id, 1))}>Move later</button>}
      </div>
      {others.length > 0 && <form className="space-y-2" onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const other = text(form, 'other')
        const before = text(form, 'direction') === 'before'
        void commit(() => roadmaps.connect(roadId, before ? other : node.id, before ? node.id : other))
      }}>
        <Field label="Connection direction"><select name="direction" className={input}>
          {!root && <option value="before">Other node is a prerequisite</option>}
          <option value="after">Other node follows this node</option>
        </select></Field>
        <Field label="Connect existing node"><select name="other" className={input}>
          {others.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select></Field>
        <button className={button} disabled={busy}>Add connection</button>
      </form>}
      <ul className="divide-y divide-neutral-200">
        {connected.map(edge => <li key={edge.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>{nodeById.get(edge.data.from)?.title} → {nodeById.get(edge.data.to)?.title}</span>
          <button className={button} disabled={busy}
            onClick={() => void commit(() => roadmaps.disconnect(roadId, edge.id))}>Remove connection</button>
        </li>)}
      </ul>
    </section>}
    <div className="mt-4 space-y-3">
      {node.data.taskId ? <DestinationLink target={{ module: 'checklist', id: node.data.taskId }} /> :
        canConvert && !node.data.archived && <form className="space-y-2 border-t border-neutral-200 pt-3" onSubmit={event => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          void run(() => roadmaps.toTask(roadId, node.id, { date: form.has('date'), priority: form.has('priority') }))
        }}>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex gap-2"><input type="checkbox" name="date" defaultChecked />Copy target date</label>
            <label className="flex gap-2"><input type="checkbox" name="priority" />Copy priority</label>
          </div>
          <button className={button} disabled={busy}>Create Checklist task</button>
        </form>}
      <RecordFiles id={node.id} />
      {!root && <TrashButton className={button} disabled={busy} onClick={() => setConfirmTrash(true)} label="Trash node" />}
    </div>
    {confirmTrash && <Modal title="Move node to Trash?" close={() => { if (!busy) setConfirmTrash(false) }}>
      <p className="mb-3">Move {node.title} to Trash? Its connections and files will be kept.</p>
      <Feedback error={error} />
      <TrashButton className={button} disabled={busy} onClick={() => void commit(() => roadmaps.trashNode(roadId, node.id)).then(ok => {
        if (ok) { setConfirmTrash(false); close() }
      })} label="Move node to Trash" />
    </Modal>}
  </Modal>
}



