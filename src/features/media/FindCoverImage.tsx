import { useState } from 'react'
import { Image } from 'lucide-react'
import { button, input } from '../../app/ui'
import { errorMessage } from '../../data/db'

type MovieResult = { trackId: number; trackName: string; releaseDate?: string; artworkUrl100?: string }

export function FindCoverImage({ title, selectedUrl, onSelect }: { title: string; selectedUrl: string; onSelect: (url: string) => void }) {
  const [query, setQuery] = useState(title)
  const [results, setResults] = useState<MovieResult[]>([])
  const [searched, setSearched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function search() {
    if (!query.trim()) return
    setBusy(true); setError(''); setSearched(false); setResults([])
    try {
      const url = new URL('https://itunes.apple.com/search')
      url.search = new URLSearchParams({ term: query.trim(), media: 'movie', entity: 'movie', limit: '16' }).toString()
      const response = await fetch(url)
      if (!response.ok) throw new Error('Movie search is unavailable right now.')
      const data = await response.json() as { results?: MovieResult[] }
      setResults((data.results ?? []).filter(item => item.artworkUrl100 && item.trackName))
      setSearched(true)
    } catch (cause) { setError(errorMessage(cause)) } finally { setBusy(false) }
  }

  return <section className="rounded-xl border border-neutral-200 bg-neutral-50 p-3" aria-label="Find cover image">
    <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Image size={17} />Find cover image</h3>
    <div className="flex gap-2"><input className={input} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void search() } }} aria-label="Search movie title for cover" placeholder="Search movie title" /><button type="button" onClick={() => void search()} className={button} disabled={busy || !query.trim()}>{busy ? 'Searching…' : 'Search'}</button></div>
    {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    {searched && !results.length && <p className="mt-2 text-sm text-neutral-600">No cover images found. Try another title or upload your own.</p>}
    {results.length > 0 && <div className="mt-3 grid max-h-56 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4" aria-label="Movie cover results">{results.map(result => {
      const artwork = result.artworkUrl100 ?? ''
      const full = artwork.replace(/100x100[^/]*\.(jpg|jpeg|png)$/i, '600x600bb.$1')
      return <button type="button" key={result.trackId} onClick={() => onSelect(full)} aria-pressed={selectedUrl === full} className={'overflow-hidden rounded-lg border bg-white text-left focus-visible:outline-2 focus-visible:outline-neutral-950 ' + (selectedUrl === full ? 'border-neutral-950 ring-2 ring-neutral-950' : 'border-neutral-200 hover:border-neutral-500')}>
        <img src={artwork} alt="" className="aspect-[2/3] w-full object-cover" loading="lazy" />
        <span className="block truncate px-2 pt-1 text-xs font-medium">{result.trackName}</span><span className="block px-2 pb-1 text-xs text-neutral-500">{result.releaseDate?.slice(0, 4)}</span>
      </button>
    })}</div>}
    {selectedUrl && <p role="status" className="mt-2 text-xs text-neutral-600">Cover selected. Save the title to use it.</p>}
  </section>
}
