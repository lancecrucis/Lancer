import { useState } from 'react'
import { Link } from 'react-router'
import { modules } from '../app/registry'
import { input } from '../app/ui'

export function Search({ close, navigate }: { close?: () => void; navigate: (path: string) => void }) {
  const [query, setQuery] = useState('')
  const terms = query.trim().toLowerCase().split(/\s+/)
  const results = modules.filter(module => terms.every(term => module.name.toLowerCase().includes(term)))
  return (
    <form onSubmit={event => { event.preventDefault(); if (results[0]) navigate(results[0].path) }}>
      <label className="block text-sm font-medium">
        Module name
        <input autoFocus type="search" className={input + ' mt-1'} value={query}
          onChange={event => setQuery(event.target.value)} placeholder="Search modules" />
      </label>
      <ul className="mt-3 divide-y divide-neutral-200">
        {results.map(({ id, name, category, path, icon: Icon }) => (
          <li key={id}>
            <Link to={path} onClick={close} className="flex items-center gap-3 rounded px-2 py-2 hover:bg-neutral-100">
              <Icon size={16} aria-hidden="true" />
              <span>{name}<span className="block text-xs text-neutral-600">{category}</span></span>
            </Link>
          </li>
        ))}
      </ul>
      {results.length === 0 && <p className="mt-3 text-sm" role="status">No matching modules.</p>}
    </form>
  )
}

