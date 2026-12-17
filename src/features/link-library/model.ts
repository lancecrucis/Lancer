import type { RecordEntry } from '../../data/db'

export const platforms = ['Instagram', 'Facebook', 'Reddit', 'YouTube', 'TikTok', 'X / Twitter', 'Other websites'] as const
export type Platform = typeof platforms[number]
export type LinkModule = 'doom-scrolled' | 'github-repos'
export type Asset = { url: string; fileId: string | null }
export type CommonFields = { url: string; title: string; category: string; tags: string[]; notes: string }
type BaseData = {
  url: string; sourceKey: string; customTitle: string; category: string; tags: string[]; notes: string
  favorite: boolean; updatedAt: string; manualImageId: string | null; artwork: Asset | null
}
export type Resource = { title: string; url: string }
export type SocialFields = { learned: string; takeaways: string; transcript: string; resources: Resource[] }
export type SocialData = BaseData & SocialFields & {
  kind: 'social-link'; platform: Platform
}
export type RepoInformation = {
  name: string; owner: string; description: string; language: string; license: string
  stars: number | null; updated: string | null; avatar: Asset | null
}
export type RepoDetails = Omit<RepoInformation, 'avatar'>
export type RepoData = BaseData & {
  kind: 'github-repo'; repo: RepoInformation; fetchedAt: string | null
}
type Entry<T> = Omit<RecordEntry, 'data'> & { data: T }
export type SocialEntry = Entry<SocialData>
export type RepoEntry = Entry<RepoData>
export type SavedLink = SocialEntry | RepoEntry

export const emptySocial: SocialFields = { learned: '', takeaways: '', transcript: '', resources: [] }
export const emptyRepo: RepoInformation = {
  name: '', owner: '', description: '', language: '', license: '', stars: null, updated: null, avatar: null,
}

export function isSavedLink(entry: RecordEntry | undefined): entry is SavedLink {
  const data = entry?.data
  return !!data && typeof data === 'object' && !Array.isArray(data) &&
    ((entry?.moduleId === 'doom-scrolled' && data.kind === 'social-link') ||
     (entry?.moduleId === 'github-repos' && data.kind === 'github-repo'))
}

export function webUrl(value: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('Enter a full URL starting with https:// or http://.')
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use an http or https URL without a username or password.')
  }
  return url
}

export function safeLink(value: string) {
  try { return webUrl(value).href } catch { return undefined }
}

const onDomain = (host: string, domain: string) => host === domain || host.endsWith('.' + domain)

function platformFor(host: string): Platform {
  if (onDomain(host, 'instagram.com')) return 'Instagram'
  if (onDomain(host, 'facebook.com') || host === 'fb.watch' || host === 'fb.com') return 'Facebook'
  if (onDomain(host, 'reddit.com') || host === 'redd.it') return 'Reddit'
  if (onDomain(host, 'youtube.com') || host === 'youtu.be' || onDomain(host, 'youtube-nocookie.com')) return 'YouTube'
  if (onDomain(host, 'tiktok.com')) return 'TikTok'
  if (onDomain(host, 'x.com') || onDomain(host, 'twitter.com') || host === 't.co') return 'X / Twitter'
  return 'Other websites'
}

export function socialSource(value: string) {
  const url = webUrl(value)
  const platform = platformFor(url.hostname)
  const parts = url.pathname.split('/').filter(Boolean)
  const video = platform === 'YouTube' && (url.hostname === 'youtu.be' ? parts[0] :
    parts[0] === 'watch' ? url.searchParams.get('v') :
    ['shorts', 'embed', 'live'].includes(parts[0]) ? parts[1] : null)
  const videoId = typeof video === 'string' && /^[\w-]{11}$/.test(video) ? video : null
  const xStatus = platform === 'X / Twitter' && url.pathname.match(/\/status\/(\d+)(?:\/|$)/)?.[1]
  const redditMatch = platform === 'Reddit' ? /\/comments\/([a-z0-9]+)(?:\/[^/]+\/([a-z0-9]+))?/i.exec(url.pathname) : null
  const redditId = platform === 'Reddit' && (url.hostname === 'redd.it' ? parts[0] :
    redditMatch && [redditMatch[1], redditMatch[2]].filter(Boolean).join(':'))
  const instagramId = platform === 'Instagram' && ['p', 'reel', 'reels', 'tv'].includes(parts[0]) ? parts[1] : ''
  const normalized = new URL(url)
  if (!normalized.hash.startsWith('#/')) normalized.hash = ''
  normalized.hostname = normalized.hostname.replace(/^www\./, '')
  normalized.pathname = normalized.pathname.replace(/\/+$/, '')
  for (const key of [...normalized.searchParams.keys()]) {
    if (/^(utm_.+|fbclid|gclid|igsh|igshid|mc_cid|mc_eid)$/i.test(key)) normalized.searchParams.delete(key)
  }
  normalized.searchParams.sort()
  const key = videoId ? 'youtube:' + videoId : xStatus ? 'x:' + xStatus :
    redditId ? 'reddit:' + redditId.toLowerCase() : instagramId ? 'instagram:' + instagramId :
    normalized.href.replace(/^https?:\/\//, '')
  return { url: url.href, platform, key, fallback: url.hostname.replace(/^www\./, ''),
    preview: videoId ? 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' : null }
}

export function repoSource(value: string) {
  const url = webUrl(value)
  const [owner, rawName] = url.pathname.split('/').filter(Boolean)
  const name = rawName?.replace(/\.git$/i, '')
  if (!['github.com', 'www.github.com'].includes(url.hostname) || url.port ||
    !owner || !/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(owner) || !name || !/^[a-z\d_.-]+$/i.test(name) ||
    name === '.' || name === '..' ||
    ['about', 'apps', 'collections', 'contact', 'events', 'explore', 'features', 'join', 'login', 'marketplace', 'new',
      'notifications', 'orgs', 'pricing', 'search', 'security', 'settings', 'site', 'topics', 'trending', 'users'].includes(owner.toLowerCase())) {
    throw new Error('Enter a public repository URL like https://github.com/owner/repository.')
  }
  return { owner, name, url: 'https://github.com/' + owner + '/' + name, key: (owner + '/' + name).toLowerCase() }
}

export function trustedImage(value: string, scope: 'youtube' | 'github') {
  const href = safeLink(value)
  if (!href) return null
  const url = new URL(href)
  const hosts = scope === 'youtube' ? ['i.ytimg.com'] : [
    'opengraph.githubassets.com', 'repository-images.githubusercontent.com',
    'avatars.githubusercontent.com', 'avatars0.githubusercontent.com', 'github.com', 'github.githubassets.com',
  ]
  return url.protocol === 'https:' && !url.port && hosts.includes(url.hostname) ? href : null
}



