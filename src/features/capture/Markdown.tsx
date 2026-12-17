import { Fragment, type ReactNode } from 'react'

function inline(text: string) {
  const tokens = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^\s)]+\))/g
  return text.split(tokens).map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={index} className="rounded bg-neutral-100 px-1">{part.slice(1, -1)}</code>
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>
    const link = /^\[([^\]]+)\]\(([^\s)]+)\)$/.exec(part)
    if (link && /^(https?:\/\/|mailto:)/i.test(link[2])) {
      return <a key={index} href={link[2]} target="_blank" rel="noreferrer" className="break-all underline">{link[1]}</a>
    }
    return <Fragment key={index}>{part}</Fragment>
  })
}

function listLine(line: string) {
  return /^(\s*[-+*]|\s*\d+[.)])\s+(.+)$/.exec(line)
}

export function Markdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/)
  const blocks: ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const key = i
    const line = lines[i++]
    if (!line.trim()) continue
    if (/^\s*```/.test(line)) {
      const code: string[] = []
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++])
      if (i < lines.length) i++
      blocks.push(<pre key={key} className="overflow-x-auto rounded bg-neutral-100 p-2"><code>{code.join('\n')}</code></pre>)
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const Tag = (['h2', 'h3', 'h4', 'h5', 'h6', 'h6'] as const)[heading[1].length - 1]
      blocks.push(<Tag key={key} className="font-semibold">{inline(heading[2])}</Tag>)
      continue
    }
    const entry = listLine(line)
    if (entry) {
      const numbered = /\d/.test(entry[1])
      const items = [entry[2]]
      for (let next = listLine(lines[i] ?? ''); next && /\d/.test(next[1]) === numbered; next = listLine(lines[i] ?? '')) {
        items.push(next[2])
        i++
      }
      const List = numbered ? 'ol' : 'ul'
      blocks.push(<List key={key} className={'pl-5 ' + (numbered ? 'list-decimal' : 'list-disc')}>
        {items.map((item, index) => {
          const checkbox = /^\[([ xX])\]\s+(.*)$/.exec(item)
          return checkbox ? <li key={index} className="list-none">
            <input type="checkbox" aria-label="Checklist item" disabled checked={checkbox[1].toLowerCase() === 'x'} className="mr-2" />
            {inline(checkbox[2])}
          </li> : <li key={index}>{inline(item)}</li>
        })}
      </List>)
      continue
    }
    const paragraph = [line]
    while (i < lines.length && lines[i].trim() && !/^\s*```|^#{1,6}\s/.test(lines[i]) && !listLine(lines[i])) {
      paragraph.push(lines[i++])
    }
    blocks.push(<p key={key} className="whitespace-pre-wrap">{inline(paragraph.join('\n'))}</p>)
  }
  return <div className="space-y-2 break-words text-sm">{blocks.length ? blocks : <p>No content to preview.</p>}</div>
}

