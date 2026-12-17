import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { pathFor } from '../../app/registry'
import { button, input } from '../../app/ui'
import { Feedback, Field, useAction } from '../checklist/controls'
import { DestinationLink } from './Shared'
import { captures, captureTypes, type CaptureType } from './service'
import { resourceVault } from '../resource-vault/service'

export function QuickCapture({ onNavigate }: { onNavigate?: () => void }) {
  const [type, setType] = useState<CaptureType>('Note')
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof captures.capture>>>()
  const [resourceSaved, setResourceSaved] = useState('')
  const action = useAction()
  const form = useRef<HTMLFormElement>(null)
  return <form ref={form} className="space-y-3" onSubmit={event => {
    event.preventDefault()
    if (action.busy || !content.trim()) return
    setSaved(undefined)
    setResourceSaved('')
    void action.run(async () => {
      setSaved(await captures.capture(type, content))
      setContent('')
    })
  }}>
    <Field label="Capture type"><select value={type} className={input} disabled={action.busy}
      onChange={event => { setType(event.target.value as CaptureType); setResourceSaved('') }}>
      {captureTypes.map(option => <option key={option}>{option}</option>)}
    </select></Field>
    <Field label="Capture content"><textarea className={input} rows={4} autoFocus readOnly={action.busy}
      value={content} onChange={event => setContent(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault()
          form.current?.requestSubmit()
        }
      }} /></Field>
    <p className="text-xs text-neutral-700">Ctrl + Enter saves. Notes go to Quick Notes, tasks go to Checklist, and other captures, including goals, go to Inbox for conversion.</p>
    <div className="flex flex-wrap gap-2">
      <button className={button} disabled={action.busy || !content.trim()}>{action.busy ? 'Saving…' : 'Save capture'}</button>
      {type === 'Link' && <button type="button" className={button} disabled={action.busy || !content.trim()} onClick={() => void action.run(async () => {
        const id = await resourceVault.saveUrl(content.trim()); setSaved(undefined); setResourceSaved(id); setContent('')
      })}>Save to Resource Vault</button>}
      <Link onClick={onNavigate} className={button} to={pathFor('inbox')}>Open Inbox</Link>
    </div>
    <Feedback error={action.error} />
    {saved && <div className="flex flex-wrap items-center gap-2">
      <p role="status">Capture saved.</p>
      {saved.module === 'inbox'
        ? <Link onClick={onNavigate} className={button} to={pathFor('inbox') + '?item=' + encodeURIComponent(saved.id)}>Open Inbox item</Link>
        : <DestinationLink onNavigate={onNavigate} target={saved} />}
    </div>}
    {resourceSaved && <p role="status">Resource saved. <Link onClick={onNavigate} className="underline" to={pathFor('resource-vault') + '?item=' + resourceSaved}>Open resource</Link></p>}
  </form>
}


