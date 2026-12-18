import { useState } from 'react'
import { button, input } from '../../app/ui'
import { Markdown } from '../capture/Markdown'
import { Field, OrderButtons } from '../checklist/controls'
import { CommonFields, commonValues, CopyButton, EditorForm, KnowledgeLibrary, type EditorProps } from './Library'
import { cheatSheets, type CheatFields, type KnowledgeRecord, type Reference, type Section } from './model'

const newEntry = (): Reference => ({ id: crypto.randomUUID(), term: '', explanation: '', example: '', code: '' })

function move<T>(items: T[], from: number, to: number) {
  const next = [...items]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

function cleanEntries(items: Reference[]) {
  return items.filter(({ term, explanation, example, code }) => [term, explanation, example, code].some(text => text.trim()))
}

function parseTermDefinitions(text: string): Reference[] {
  const entries: Reference[] = []
  for (const [index, raw] of text.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
    const line = raw.trim()
    if (!line) continue
    const divider = line.indexOf(';')
    const term = line.slice(0, divider).trim()
    const explanation = line.slice(divider + 1).trim()
    if (divider < 0 || !term || !explanation) throw new Error(`Line ${index + 1}: use term;definition.`)
    entries.push({ id: crypto.randomUUID(), term, explanation, example: '', code: '' })
  }
  if (!entries.length) throw new Error('Add at least one term;definition line.')
  return entries
}

function EntriesEditor({ entries, update }: { entries: Reference[]; update: (entries: Reference[]) => void }) {
  return <div className="space-y-3">
    {entries.map((entry, index) => {
      function change(field: keyof Omit<Reference, 'id'>, value: string) {
        update(entries.map(item => item.id === entry.id ? { ...item, [field]: value } : item))
      }
      const name = entry.term.trim() ? 'entry ' + entry.term.trim() : 'entry ' + (index + 1)
      return <fieldset key={entry.id} className="min-w-0 space-y-2 border-t border-neutral-200 pt-2">
        <legend className="pr-2 text-sm font-medium">Entry {index + 1}</legend>
        <Field label="Term, command, shortcut, or heading"><input className={input} value={entry.term}
          onChange={event => change('term', event.target.value)} /></Field>
        <Field label="Explanation"><textarea className={input} rows={3} value={entry.explanation}
          placeholder="Type or paste multiline Markdown" onChange={event => change('explanation', event.target.value)} /></Field>
        <details className="space-y-2 text-sm">
          <summary className="cursor-pointer">{entry.example || entry.code ? 'Example and code (filled)' : 'Example and code'}</summary>
          <Field label="Example"><textarea className={input} rows={2} value={entry.example}
            onChange={event => change('example', event.target.value)} /></Field>
          <Field label="Code snippet"><textarea className={input + ' font-mono'} rows={3} value={entry.code}
            onChange={event => change('code', event.target.value)} /></Field>
        </details>
        <div className="flex flex-wrap gap-2">
          <OrderButtons name={name} index={index} count={entries.length} busy={false} move={to => update(move(entries, index, to))} />
          <button type="button" className={button} onClick={() => update(entries.filter(item => item.id !== entry.id))}>Remove entry</button>
        </div>
      </fieldset>
    })}
    <button type="button" className={button} onClick={() => update([...entries, newEntry()])}>Add entry</button>
  </div>
}

function CheatEditor({ record, close, save }: EditorProps<CheatFields>) {
  const data = record?.data
  const [entries, setEntries] = useState(() => data?.entries ?? [newEntry()])
  const [sections, setSections] = useState<Section[]>(data?.sections ?? [])
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState('')
  const changeSection = (section: Section) => setSections(sections.map(item => item.id === section.id ? section : item))
  function importEntries(text: string) {
    try {
      const imported = parseTermDefinitions(text)
      setEntries(current => [...cleanEntries(current), ...imported])
      setImportText('')
      setImportError('')
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not import entries.')
    }
  }
  return <EditorForm title={record ? 'Edit cheat sheet' : 'Create cheat sheet'} close={close} save={value => save(value('title'), {
    ...commonValues(value), entries: cleanEntries(entries),
    sections: sections.map(section => ({ ...section, title: section.title.trim(), entries: cleanEntries(section.entries) })),
  })}>
    <Field label="Title"><input name="title" className={input} defaultValue={record?.title} autoFocus required /></Field>
    <CommonFields data={data} />
    <div className="space-y-2 rounded border border-neutral-200 p-3">
      <h3 className="font-medium">Import term and definition pairs</h3>
      <p className="text-sm text-neutral-600">One pair per line: term;definition. Extra semicolons stay in the definition. Imported entries are added below; save the sheet to keep them.</p>
      <textarea className={input} rows={4} aria-label="Term and definition lines" placeholder={'Term;Definition\nAnother term;Another definition'} value={importText} onChange={event => setImportText(event.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} onClick={() => importEntries(importText)}>Import lines</button>
        <input type="file" accept=".txt,.csv,text/plain,text/csv" aria-label="Import term and definition file" className="max-w-full text-sm file:mr-2 file:rounded file:border file:border-neutral-300 file:bg-white file:px-2 file:py-1"
          onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void file.text().then(importEntries).catch(() => setImportError('Could not read this file.')) }} />
      </div>
      {importError && <p role="alert" className="text-sm text-red-700">{importError}</p>}
    </div>
    <EntriesEditor entries={entries} update={setEntries} />
    {sections.map((section, index) => <fieldset key={section.id} className="min-w-0 space-y-3 rounded border border-neutral-300 p-3">
      <legend className="px-1 text-sm font-medium">Section {index + 1}</legend>
      <Field label="Section title"><input className={input} value={section.title}
        onChange={event => changeSection({ ...section, title: event.target.value })} /></Field>
      <div className="flex flex-wrap gap-2">
        <OrderButtons name={'section ' + (section.title || index + 1)} index={index} count={sections.length} busy={false}
          move={to => setSections(move(sections, index, to))} />
        <button type="button" className={button} onClick={() => setSections(sections.filter(item => item.id !== section.id))}>Remove section</button>
      </div>
      <EntriesEditor entries={section.entries} update={next => changeSection({ ...section, entries: next })} />
    </fieldset>)}
    <div><button type="button" className={button} onClick={() => setSections([
      ...sections, { id: crypto.randomUUID(), title: '', entries: [] },
    ])}>Add section</button></div>
  </EditorForm>
}

function referenceText({ term, explanation, example, code }: Reference, heading = '') {
  let fenceLength = 3
  for (const match of code.matchAll(/`+/g)) fenceLength = Math.max(fenceLength, match[0].length + 1)
  const fence = '`'.repeat(fenceLength)
  return [term.trim() ? heading + term.trim() : '', explanation, example ? 'Example\n' + example : '',
    code ? fence + '\n' + code + '\n' + fence : ''].filter(Boolean).join('\n\n')
}

function ReferenceList({ entries }: { entries: Reference[] }) {
  return <ul className="divide-y divide-neutral-200">
    {entries.map(entry => <li key={entry.id} className="space-y-2 py-3">
      {entry.term && <h4 className="whitespace-pre-wrap break-words font-mono text-sm font-semibold">{entry.term}</h4>}
      {entry.explanation && <Markdown content={entry.explanation} />}
      {entry.example && <div className="space-y-1">
        <p className="text-sm font-medium">Example</p>
        <Markdown content={entry.example} />
      </div>}
      {entry.code && <pre className="overflow-x-auto rounded bg-neutral-100 p-2 text-sm"><code>{entry.code}</code></pre>}
      <div className="flex flex-wrap gap-2">
        <CopyButton value={referenceText(entry)} label="Copy entry" />
        {entry.term.trim() && <CopyButton value={entry.term} label="Copy term or command" />}
        {entry.code && <CopyButton value={entry.code} label="Copy code" />}
      </div>
    </li>)}
  </ul>
}

function CheatDetail({ record }: { record: KnowledgeRecord<CheatFields> }) {
  const { data } = record
  const content = ['# ' + record.title, data.description, ...data.entries.map(entry => referenceText(entry, '## ')),
    ...data.sections.flatMap(section => ['## ' + (section.title || 'Untitled section'),
      ...section.entries.map(entry => referenceText(entry, '### '))])].filter(Boolean).join('\n\n')
  return <>
    {data.description && <Markdown content={data.description} />}
    <CopyButton value={content} label="Copy cheat sheet" />
    <ReferenceList entries={data.entries} />
    {data.sections.map(section => <section key={section.id} className="border-t border-neutral-300 pt-3">
      <h3 className="break-words font-semibold">{section.title || 'Untitled section'}</h3>
      <ReferenceList entries={section.entries} />
    </section>)}
  </>
}

function CheatSummary({ record: { data } }: { record: KnowledgeRecord<CheatFields> }) {
  const count = data.entries.length + data.sections.reduce((total, section) => total + section.entries.length, 0)
  return <>
    {data.description && <p className="line-clamp-2 break-words text-sm">{data.description}</p>}
    <p className="text-xs text-neutral-600">{count} {count === 1 ? 'entry' : 'entries'}</p>
  </>
}

export function CheatSheetMaker() {
  return <KnowledgeLibrary store={cheatSheets} addLabel="Create Cheat Sheet" Editor={CheatEditor}
    Summary={CheatSummary} Detail={CheatDetail} canPin />
}
