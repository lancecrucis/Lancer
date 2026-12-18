import { Component, lazy, Suspense, useEffect, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { Menu, Search as SearchIcon, Settings as SettingsIcon, UserRound } from 'lucide-react'
import { categories, modules, pathFor } from './app/registry'
import { RadialFeatures, RadialWheel, useRadial } from './app/Radial'
import { useShortcuts } from './app/shortcuts'
import { button, input, Modal } from './app/ui'
import { BrandMark } from './app/BrandMark'
import { errorMessage, initializeStorage } from './data/db'
import { startSync, supabase } from './data/sync'
import { Search } from './features/Search'
import { AccountAccess, Backup, Settings } from './features/Storage'
import { Trash } from './features/Trash'
import { Checklist } from './features/checklist/Checklist'
import { Roadmaps } from './features/roadmaps/Roadmaps'

import { QuickNotes } from './features/capture/QuickNotes'
import { QuickCapture } from './features/capture/QuickCapture'
import { Inbox } from './features/capture/Inbox'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './data/db'
import { captureShortcut, captureShortcutKey } from './app/captureShortcut'
import { discardDraft, guardUnsavedNotes, saveNote, useDrafts } from './features/capture/drafts'

const LinkLibrary = lazy(() => import('./features/link-library/LinkLibrary').then(module => ({ default: module.LinkLibrary })))

const TimeBlockMaker = lazy(() => import('./features/time-blocks/TimeBlockMaker').then(module => ({ default: module.TimeBlockMaker })))


const LearningTracker = lazy(() => import('./features/knowledge/LearningTracker').then(module => ({ default: module.LearningTracker })))
const CheatSheetMaker = lazy(() => import('./features/knowledge/CheatSheetMaker').then(module => ({ default: module.CheatSheetMaker })))
const FormulaSaver = lazy(() => import('./features/knowledge/FormulaSaver').then(module => ({ default: module.FormulaSaver })))
const Inventory = lazy(() => import('./features/inventory/Inventory').then(module => ({ default: module.Inventory })))
const WorkoutTracker = lazy(() => import('./features/workouts/WorkoutTracker').then(module => ({ default: module.WorkoutTracker })))
const OpportunityTracker = lazy(() => import('./features/opportunities/OpportunityTracker').then(module => ({ default: module.OpportunityTracker })))
const Incubator = lazy(() => import('./features/projects/Incubator').then(module => ({ default: module.Incubator })))
const PromptLibrary = lazy(() => import('./features/prompt-library/PromptLibrary').then(module => ({ default: module.PromptLibrary })))
const ResourceVault = lazy(() => import('./features/resource-vault/ResourceVault').then(module => ({ default: module.ResourceVault })))
const Watchlist = lazy(() => import('./features/media/Watchlist'))
const ReadingShelf = lazy(() => import('./features/media/ReadingShelf'))
const BucketList = lazy(() => import('./features/bucket-list/BucketList').then(module => ({ default: module.BucketList })))
const Dashboard = lazy(() => import('./features/dashboard/Dashboard').then(module => ({ default: module.Dashboard })))

class PageBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null }
  static getDerivedStateFromError(error: unknown) {
    return { error: errorMessage(error) }
  }
  render() {
    if (this.state.error) return <p role="alert">Could not load this page. {this.state.error}</p>
    return this.props.children
  }
}

function Sidebar({ open, close }: { open: boolean | null; close: () => void }) {
  return (
    <aside id="module-navigation" className={(open === null ? 'hidden md:block' : open ? 'block' : 'hidden') +
      ' fixed top-16 bottom-0 left-0 z-20 w-72 max-w-[90vw] overflow-y-auto border-r border-neutral-200 bg-[#f5f5f7] p-4 md:sticky md:bottom-auto md:h-[calc(100dvh-4rem)] md:shrink-0'}>
      <nav aria-label="Modules" className="space-y-6">
        {categories.map(({ name, modules: entries, icon: Icon }) => (
          <section key={name} aria-label={name}>
            <h2 className="mb-1 flex items-center gap-2 px-2 text-sm font-semibold text-neutral-600"><Icon size={16} aria-hidden="true" />{name}</h2>
            {entries.map(entry => (
              <NavLink key={entry.id} to={pathFor(entry.id)} onClick={close}
                className={({ isActive }) => 'block rounded-lg px-2.5 py-2 text-sm text-neutral-800 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-neutral-950 ' +
                  (isActive ? 'bg-white font-semibold ring-1 ring-neutral-200' : '')}>
                {entry.name}
              </NavLink>
            ))}
          </section>
        ))}
      </nav>
    </aside>
  )
}

function PasswordResetPage() {
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setMessage(error ? error.message : 'Password set. You can now sign in.')
    setBusy(false)
    if (!error) window.setTimeout(() => { window.location.href = '/' }, 1200)
  }
  return <main className="grid min-h-dvh place-items-center bg-[#f5f5f7] px-4"><form onSubmit={event => void save(event)} className="w-full max-w-md space-y-4 rounded-3xl border border-neutral-200 bg-white p-8 shadow-sm"><div className="flex items-center gap-3"><BrandMark className="size-9"/><h1 className="text-xl"><strong>Lancer</strong> Life OS</h1></div><h2 className="text-lg font-semibold">Set your password</h2><label className="block text-sm">New password<input className={'mt-1 ' + input} type="password" minLength={8} autoComplete="new-password" required value={password} onChange={event => setPassword(event.target.value)} /></label><button className={button} disabled={busy}>{busy ? 'Saving…' : 'Set password'}</button>{message && <p role="status" className="text-sm">{message}</p>}</form></main>
}

function DraftFailures() {
  const noteChanges = useDrafts()
  const location = useLocation()
  const entries = [
    ...[...noteChanges].map(([id, draft]) => ({
      id, draft, kind: 'note', save: saveNote, discard: discardDraft,
      url: pathFor('quick-notes') + '?note=' + encodeURIComponent(id),
    })),
  ]
  return <>
    {entries.filter(({ draft }) => draft.error).map(({ id, draft, kind, url, save, discard }) => {
      const current = location.pathname + location.search === url
      return <div key={kind + id} className="my-3 flex flex-wrap items-center gap-2 border-l-2 border-neutral-500 pl-3">
        <p role="alert">A {kind} has unsaved edits. {draft.error}</p>
        <button className={button} onClick={() => void save(id)}>Retry {kind} save</button>
        <Link className={button} to={url}>Open {kind}</Link>
        {!current && <button className={button} onClick={() => {
          if (window.confirm('Discard these unsaved edits?')) discard(id)
        }}>Discard unsaved edits</button>}
      </div>
    })}
  </>
}

function Shell() {
  const [sidebar, setSidebar] = useState<boolean | null>(null)
  const [search, setSearch] = useState(false)
  const [captureOpen, setCaptureOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [authReady, setAuthReady] = useState(!supabase)
  const shortcut = captureShortcut(useLiveQuery(() => db.metadata.get(captureShortcutKey))?.value)
  const [storageError, setStorageError] = useState('')
  const radial = useRadial()
  const location = useLocation()
  const [background, setBackground] = useState<typeof location | null>(null)
  const navigate = useNavigate()
  const mainLocation = background ?? location
  const current = modules.find(module => module.path === mainLocation.pathname)
  const writingNote = current?.id === 'quick-notes' && new URLSearchParams(mainLocation.search).has('note')
  const sidebarOpen = sidebar ?? (writingNote ? false : null)
  const title = current?.name ?? (location.pathname === '/' ? 'Dashboard' : 'Page not found')
  useEffect(() => {
    void initializeStorage().catch(error => setStorageError(errorMessage(error)))
    window.addEventListener('beforeunload', guardUnsavedNotes)
    const stopSync = startSync()
    return () => {
      window.removeEventListener('beforeunload', guardUnsavedNotes)
      stopSync()
    }
  }, [])
  useEffect(() => {
    if (!supabase) return
    let active = true
    const client = supabase
    void client.auth.getUser().then(({ data }) => { if (active) { setSignedIn(Boolean(data.user)); setAuthReady(true) } })
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (active) { setSignedIn(Boolean(session?.user)); setAuthReady(true) }
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [])
  useEffect(() => { document.title = title + ' | Lancer Life OS' }, [title])
  useEffect(() => {
    if (background && location.pathname === background.pathname && location.search === background.search) setBackground(null)
  }, [background, location.pathname, location.search])

  function openPopup(path: string) {
    if (!background) setBackground(location)
    void navigate(path)
  }
  function closePopup() {
    if (!background) return
    void navigate(background.pathname + background.search, { replace: true })
    setBackground(null)
  }
  function handleButtonLink(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href]')
    if (!anchor || anchor.closest('#module-navigation') || !anchor.classList.contains('inline-flex') || anchor.target) return
    const url = new URL(anchor.href, window.location.href)
    if (url.origin !== window.location.origin || !modules.some(module => module.path === url.pathname)) return
    event.preventDefault()
    openPopup(url.pathname + url.search + url.hash)
  }

  function go(path: string) {
    radial.cancel()
    setSearch(false)
    setBackground(null)
    void navigate(path)
  }
  function openSearch() {
    radial.cancel()
    setSearch(true)
  }
  useShortcuts({
    start: () => !document.querySelector('dialog[open]') && radial.start(),
    release: radial.release,
    cancel: () => { radial.cancel(); setSearch(false) },
    saveNote: () => {
      if (document.querySelector('dialog[open]')) return false
      const params = new URLSearchParams(location.search)
      const note = params.get('note')
      if (location.pathname === pathFor('quick-notes') && note) {
        void saveNote(note)
        return true
      }
      return false
    },
    capture: key => {
      if (shortcut.key !== key || document.querySelector('dialog[open]')) return false
      radial.cancel()
      setCaptureOpen(true)
      return true
    },
    navigate: id => {
      if (document.querySelector('dialog[open]')) return
      if (id === 'global-search') openSearch()
      else go(pathFor(id))
    },
  })

  if (location.pathname === '/reset-password') return <PasswordResetPage />
  if (!authReady) return <div className="grid min-h-dvh place-items-center bg-[#f5f5f7] text-sm text-neutral-500" role="status">Loading Lancer Life OS…</div>
  if (supabase && !signedIn) return <main className="grid min-h-dvh place-items-center bg-[#f5f5f7] px-4 py-10">
    <section className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-7 shadow-sm sm:p-9">
      <div className="mb-8 flex items-center gap-3"><BrandMark className="size-10" /><div><h1 className="text-xl tracking-tight"><strong className="font-bold">Lancer</strong> <span className="font-normal">Life OS</span></h1><p className="mt-1 text-sm text-neutral-500">Sign in to continue</p></div></div>
      <AccountAccess />
    </section>
  </main>

  const pages: Record<string, ReactNode> = {
    'dashboard': <Suspense fallback={<p role="status">Loading dashboard…</p>}><Dashboard /></Suspense>,
    'global-search': <Search navigate={go} />,
    'trash': <Trash />,
    'checklist': <Checklist />,
    'roadmaps': <Roadmaps />,
    'learning-tracker': <Suspense fallback={<p role="status">Loading learning items…</p>}><LearningTracker /></Suspense>,
    'cheat-sheet-maker': <Suspense fallback={<p role="status">Loading cheat sheets…</p>}><CheatSheetMaker /></Suspense>,
    'formula-saver': <Suspense fallback={<p role="status">Loading formulas…</p>}><FormulaSaver /></Suspense>,
    'skill-inventory': <Suspense fallback={<p role="status">Loading skills…</p>}><Inventory type="skill" /></Suspense>,
    'hobby-inventory': <Suspense fallback={<p role="status">Loading hobbies…</p>}><Inventory type="hobby" /></Suspense>,
    'workout-tracker': <Suspense fallback={<p role="status">Loading workouts…</p>}><WorkoutTracker /></Suspense>,
    'jobs-tracker': <Suspense fallback={<p role="status">Loading jobs…</p>}><OpportunityTracker type="jobs-tracker" /></Suspense>,
    'events-tracker': <Suspense fallback={<p role="status">Loading events…</p>}><OpportunityTracker type="events-tracker" /></Suspense>,
    'project-and-idea-incubator': <Suspense fallback={<p role="status">Loading projects…</p>}><Incubator /></Suspense>,
    'prompt-library': <Suspense fallback={<p role="status">Loading library…</p>}><PromptLibrary /></Suspense>,
    'resource-vault': <Suspense fallback={<p role="status">Loading resources…</p>}><ResourceVault /></Suspense>,
    'watchlist': <Suspense fallback={<p role="status">Loading watchlist…</p>}><Watchlist /></Suspense>,
    'reading-shelf': <Suspense fallback={<p role="status">Loading reading shelf…</p>}><ReadingShelf /></Suspense>,
    'bucket-list': <Suspense fallback={<p role="status">Loading goals…</p>}><BucketList /></Suspense>,
    'time-block-maker': <Suspense fallback={<p role="status">Loading calendar…</p>}><TimeBlockMaker /></Suspense>,
    'doom-scrolled': <Suspense fallback={<p role="status">Loading saved links…</p>}><LinkLibrary key="doom-scrolled" moduleId="doom-scrolled" /></Suspense>,
    'github-repos': <Suspense fallback={<p role="status">Loading saved links…</p>}><LinkLibrary key="github-repos" moduleId="github-repos" /></Suspense>,
    'quick-notes': <QuickNotes />,
    'quick-capture': <QuickCapture />,
    'inbox': <Inbox />,
    'settings': <Settings />,
    'backup-and-restore': <Backup />,
  }

  return (
    <div className="min-h-dvh bg-[#fafafa] text-neutral-950" onClickCapture={handleButtonLink}>
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-neutral-200 bg-white/95 px-4 backdrop-blur sm:gap-5 sm:px-6">
        <button className={button + ' border-0 bg-transparent px-2'} aria-label="Toggle sidebar" aria-controls="module-navigation"
          aria-expanded={sidebarOpen ?? undefined}
          onClick={() => setSidebar(value => !(value ?? (!writingNote && window.matchMedia('(min-width: 48rem)').matches)))}>
          <Menu size={18} />
        </button>
        <Link to={pathFor('dashboard')} onClick={() => setBackground(null)} className="flex shrink-0 items-center gap-2 tracking-tight text-neutral-950" aria-label="Lancer Life OS dashboard"><BrandMark className="size-7" /><span className="whitespace-nowrap text-lg"><strong className="font-bold">Lancer</strong> <span className="font-normal">Life OS</span></span></Link>
        <span className="min-w-0 flex-1" />
        <nav className="flex items-center gap-1 sm:gap-3" aria-label="Global actions">
          <button className="grid size-10 place-items-center rounded-full text-neutral-800 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-neutral-950" onClick={() => setAccountOpen(true)} aria-label={signedIn ? 'Account' : 'Log in'} title={signedIn ? 'Account' : 'Log in'}>
            <UserRound size={21} strokeWidth={1.7} />
          </button>
          <button className="grid size-10 place-items-center rounded-full text-neutral-800 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-neutral-950" onClick={openSearch} aria-label="Global Search" title="Global Search (Ctrl + K)">
            <SearchIcon size={21} strokeWidth={1.7} />
          </button>
          <Link className="grid size-10 place-items-center rounded-full text-neutral-800 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-neutral-950" to={pathFor('settings')} aria-label="Settings" title="Settings">
            <SettingsIcon size={21} strokeWidth={1.7} />
          </Link>
        </nav>
      </header>
      <div className="flex">
        {sidebarOpen && <button aria-label="Close navigation" className="fixed inset-0 top-16 z-10 bg-black/20 md:hidden" onClick={() => setSidebar(false)} />}
        <Sidebar open={sidebarOpen} close={() => {
          setBackground(null)
          if (!window.matchMedia('(min-width: 48rem)').matches) setSidebar(null)
        }} />
        <main className={writingNote ? "min-h-[calc(100dvh-4rem)] min-w-0 flex-1 bg-[#f5f5f7] px-3 py-5 sm:px-8" : "min-w-0 flex-1 px-5 py-8 sm:px-10"}>
          <div className={['dashboard', 'roadmaps', 'doom-scrolled', 'github-repos', 'time-block-maker', 'learning-tracker', 'cheat-sheet-maker', 'formula-saver', 'skill-inventory', 'hobby-inventory', 'workout-tracker', 'jobs-tracker', 'events-tracker', 'project-and-idea-incubator', 'prompt-library', 'resource-vault', 'watchlist', 'reading-shelf', 'bucket-list'].includes(current?.id ?? '') ? 'mx-auto max-w-6xl' : 'mx-auto max-w-3xl'}>
            <h1 className={writingNote ? "sr-only" : "break-words text-3xl font-semibold tracking-tight"}>{title}</h1>
            {current && !writingNote && <p className="mt-2 mb-6 text-neutral-700">{current.description}</p>}
            {storageError && <p className="my-4 border-l-2 border-neutral-500 pl-3" role="alert">Local database unavailable. {storageError}</p>}
            <DraftFailures />
            <PageBoundary key={mainLocation.pathname}>
              <Routes location={mainLocation}>
                <Route path="/" element={<Navigate to={pathFor('dashboard')} replace />} />
                {modules.map(module => (
                  <Route key={module.id} path={module.path} element={pages[module.id] ??
                    <p className="border-t border-neutral-200 pt-4 text-sm">This module is not implemented yet.</p>} />
                ))}
                <Route path="/ai-workflow-library" element={<Navigate to="/prompt-library?tab=workflows" replace />} />
                <Route path="/visual-link-and-source-saver" element={<Navigate to="/resource-vault" replace />} />
                <Route path="/bookmark-and-resource-vault" element={<Navigate to="/resource-vault" replace />} />
                <Route path="*" element={<Link className="mt-4 inline-block underline" to={pathFor('dashboard')}>Go to Dashboard</Link>} />
              </Routes>
            </PageBoundary>
          </div>
        </main>
      </div>
      {captureOpen && <Modal title="Quick Capture" close={() => setCaptureOpen(false)}>
        <QuickCapture onNavigate={() => setCaptureOpen(false)} />
      </Modal>}
      {accountOpen && <Modal title={signedIn ? 'Account' : 'Log in'} close={() => setAccountOpen(false)}>
        <AccountAccess />
      </Modal>}
      {search && <Modal title="Global Search" close={() => setSearch(false)}>
        <Search close={() => setSearch(false)} navigate={go} />
      </Modal>}
      {background && <Modal title={modules.find(module => module.path === location.pathname)?.name ?? 'Workspace'} close={closePopup} workspace>
        <PageBoundary key={'popup:' + location.pathname}>
          <Routes location={location}>
            {modules.map(module => <Route key={module.id} path={module.path} element={pages[module.id] ??
              <p className="text-sm">This module is not implemented yet.</p>} />)}
          </Routes>
        </PageBoundary>
      </Modal>}
      {radial.wheel && <RadialWheel wheel={radial.wheel} />}
      {radial.category !== null && <RadialFeatures index={radial.category} close={radial.cancel} navigate={go} />}
    </div>
  )
}

export default function App() {
  return <BrowserRouter><Shell /></BrowserRouter>
}

