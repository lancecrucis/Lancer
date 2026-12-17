import { useMemo, useState } from 'react'
import katex from 'katex'
import { input } from '../../app/ui'
import { Field } from '../checklist/controls'
import {
  CommonFields, commonValues, CopyButton, EditorForm, KnowledgeLibrary, ResourceLinks, TextDetails, type EditorProps,
} from './Library'
import { formulas, resourceUrls, type FormulaFields, type KnowledgeRecord } from './model'

function stripDelimiters(value: string) {
  const text = value.trim()
  for (const [start, end] of [['$$', '$$'], ['$', '$'], ['\\(', '\\)'], ['\\[', '\\]']]) {
    if (text.length > start.length + end.length && text.startsWith(start) && text.endsWith(end)) {
      return text.slice(start.length, -end.length)
    }
  }
  return text
}

function FormulaPreview({ expression, format }: Pick<FormulaFields, 'expression' | 'format'>) {
  const math = useMemo(() => {
    if (!expression.trim() || format !== 'latex') return null
    try {
      return katex.renderToString(stripDelimiters(expression), {
        output: 'mathml', displayMode: true, trust: false, strict: 'error', maxExpand: 500, maxSize: 20,
      })
    } catch {
      return null
    }
  }, [expression, format])

  if (!expression.trim()) return <p className="text-sm text-neutral-600">Enter an expression to preview it.</p>
  // KaTeX generates MathML, with trusted commands disabled. The browser lays out the math.
  if (math) return <div className="overflow-x-auto py-1" dangerouslySetInnerHTML={{ __html: math }} />
  return <div className="space-y-1">
    <p className="whitespace-pre-wrap break-all font-mono text-sm">{expression}</p>
    {format === 'latex' && <p className="text-xs text-neutral-600">LaTeX preview unavailable. Check the syntax or use plain text.</p>}
  </div>
}

const examples = [
  ['Fraction', '\\frac{a}{b}'], ['Powers and subscripts', 'x_i^2'], ['Square root', '\\sqrt{x}'],
  ['Greek letters', '\\alpha + \\beta'], ['Sum', '\\sum_{i=1}^{n} x_i'], ['Integral', '\\int_0^1 x^2 \\, dx'],
  ['Matrix', '\\begin{matrix} a & b \\\\ c & d \\end{matrix}'],
]

function FormulaEditor({ record, close, save }: EditorProps<FormulaFields>) {
  const data = record?.data
  const [expression, setExpression] = useState(data?.expression ?? '')
  const [format, setFormat] = useState<FormulaFields['format']>(data?.format ?? 'latex')
  return <EditorForm title={record ? 'Edit formula' : 'Add formula'} close={close} save={value => {
    const source = resourceUrls(value('source'))
    if (source.length > 1) throw new Error('Enter a single source URL.')
    return save(value('title'), {
      ...commonValues(value), expression: expression.trim(), format, subject: value('subject').trim(), topic: value('topic').trim(),
      variables: value('variables'), units: value('units'), examples: value('examples'), conditions: value('conditions'),
      source: source[0] ?? '', resources: resourceUrls(value('resources')),
    })
  }}>
    <Field label="Formula name"><input name="title" className={input} defaultValue={record?.title} autoFocus required /></Field>
    <Field label="Expression format"><select className={input} value={format}
      onChange={event => setFormat(event.target.value as FormulaFields['format'])}>
      <option value="latex">LaTeX</option>
      <option value="text">Plain text</option>
    </select></Field>
    <Field label="Formula expression"><textarea className={input + ' font-mono'} required rows={2}
      value={expression} onChange={event => setExpression(event.target.value)} /></Field>
    <section aria-label="Live formula preview" className="space-y-1 rounded border border-neutral-200 p-3">
      <h3 className="text-sm font-medium">Live preview</h3>
      <FormulaPreview expression={expression} format={format} />
    </section>
    {format === 'latex' && <details className="text-sm">
      <summary className="cursor-pointer">LaTeX examples</summary>
      <dl className="mt-2 space-y-1">{examples.map(([label, syntax]) => <div className="flex flex-wrap gap-2" key={label}>
        <dt>{label}</dt><dd className="break-all font-mono">{syntax}</dd>
      </div>)}</dl>
    </details>}
    <CommonFields data={data} />
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Subject"><input name="subject" className={input} defaultValue={data?.subject} /></Field>
      <Field label="Topic"><input name="topic" className={input} defaultValue={data?.topic} /></Field>
    </div>
    <Field label="Variable definitions"><textarea name="variables" className={input} rows={2} defaultValue={data?.variables} /></Field>
    <Field label="Units"><input name="units" className={input} defaultValue={data?.units} /></Field>
    <Field label="Example calculations"><textarea name="examples" className={input} rows={2} defaultValue={data?.examples} /></Field>
    <Field label="Conditions or limitations"><textarea name="conditions" className={input} rows={2} defaultValue={data?.conditions} /></Field>
    <Field label="Source URL"><input name="source" type="url" className={input} defaultValue={data?.source} /></Field>
    <Field label="Resource links"><textarea name="resources" className={input} placeholder="One URL per line"
      rows={2} defaultValue={data?.resources.join('\n')} /></Field>
  </EditorForm>
}

function FormulaSummary({ record: { data } }: { record: KnowledgeRecord<FormulaFields> }) {
  const context = [data.subject, data.topic].filter(Boolean).join(' · ')
  return <>
    {context && <p className="break-words text-sm text-neutral-700">{context}</p>}
    <FormulaPreview expression={data.expression} format={data.format} />
  </>
}

function FormulaDetail({ record }: { record: KnowledgeRecord<FormulaFields> }) {
  const { data } = record
  return <>
    <FormulaSummary record={record} />
    <CopyButton value={data.expression} label={data.format === 'latex' ? 'Copy LaTeX' : 'Copy formula text'} />
    <TextDetails label="Explanation" value={data.description} />
    <TextDetails label="Variable definitions" value={data.variables} />
    <TextDetails label="Units" value={data.units} />
    <TextDetails label="Example calculations" value={data.examples} />
    <TextDetails label="Conditions or limitations" value={data.conditions} />
    <ResourceLinks title="Source" links={data.source ? [data.source] : []} />
    <ResourceLinks links={data.resources} />
  </>
}

export function FormulaSaver() {
  return <KnowledgeLibrary store={formulas} addLabel="Add Formula" Editor={FormulaEditor} Summary={FormulaSummary} Detail={FormulaDetail}
    filters={[{ label: 'Subject', key: 'subject', read: data => data.subject }, { label: 'Topic', key: 'topic', read: data => data.topic }]} />
}
