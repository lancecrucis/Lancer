import { errorMessage, type Database } from '../../data/db'
import { repoSource, trustedImage, type RepoDetails } from './model'

const cooldownKey = 'github-repos:retry-after'

function request(url: string, ms = 6000, headers?: HeadersInit) {
  return fetch(url, {
    headers, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(ms),
  })
}

function retryAt(response: Response) {
  const retry = response.headers.get('retry-after')
  const now = Date.now()
  if (retry && /^\d+$/.test(retry)) return Math.max(now + 1000, now + Number(retry) * 1000)
  if (retry && Number.isFinite(Date.parse(retry))) return Math.max(now + 1000, Date.parse(retry))
  const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000
  return reset > now ? reset : now + 60_000
}

async function publicRepoInformation(database: Database, value: string) {
  const source = repoSource(value)
  const until = Number((await database.metadata.get(cooldownKey))?.value ?? 0)
  if (until > Date.now()) throw new Error('GitHub rate limit reached. Try again after ' + new Date(until).toLocaleTimeString() + '.')
  let response: Response
  try {
    response = await request('https://api.github.com/repos/' + source.owner + '/' + source.name, 8000, {
      Accept: 'application/vnd.github+json',
    })
  } catch (error) {
    throw new Error('Could not reach GitHub. ' + errorMessage(error))
  }
  const limited = response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0' ||
    (response.status === 403 && response.headers.has('retry-after'))
  const blockedUntil = limited ? retryAt(response) : 0
  if (blockedUntil) await database.metadata.put({ key: cooldownKey, value: String(blockedUntil) })
  if (!response.ok) {
    if (limited) throw new Error('GitHub rate limit reached. Try again after ' + new Date(blockedUntil).toLocaleTimeString() + '.')
    throw new Error(response.status === 404 ? 'Public repository metadata was unavailable.' :
      'GitHub returned HTTP ' + response.status + '.')
  }

  const valueFromApi: unknown = await response.json()
  if (!valueFromApi || typeof valueFromApi !== 'object') throw new Error('GitHub sent an unexpected response.')
  const api = valueFromApi as Record<string, unknown>
  const owner = api.owner && typeof api.owner === 'object' ? api.owner as Record<string, unknown> : {}
  const license = api.license && typeof api.license === 'object' ? api.license as Record<string, unknown> : {}
  if (api.private === true || typeof api.name !== 'string' || typeof owner.login !== 'string' || typeof api.html_url !== 'string') {
    throw new Error('GitHub did not return public repository details.')
  }
  const details: RepoDetails = {
    name: api.name, owner: owner.login, description: typeof api.description === 'string' ? api.description : '',
    language: typeof api.language === 'string' ? api.language : '',
    license: typeof license.spdx_id === 'string' && license.spdx_id !== 'NOASSERTION' ? license.spdx_id :
      typeof license.name === 'string' ? license.name : '',
    stars: typeof api.stargazers_count === 'number' && Number.isSafeInteger(api.stargazers_count) && api.stargazers_count >= 0
      ? api.stargazers_count : null,
    updated: typeof api.updated_at === 'string' && Number.isFinite(Date.parse(api.updated_at)) ? api.updated_at : null,
  }
  return { details, source: repoSource(api.html_url), avatarUrl: typeof owner.avatar_url === 'string' ? trustedImage(owner.avatar_url, 'github') : null }
}

async function socialPreview(url: string) {
  try {
    const response = await request(url, 3500)
    if (!response.ok) return null
    const html = await response.text()
    // Only parse the metadata elements returned by a normal CORS request.
    for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
      const element = new DOMParser().parseFromString(tag, 'text/html').querySelector('meta')
      if (element?.getAttribute('property')?.toLowerCase() === 'og:image') {
        const content = element.getAttribute('content')
        if (content) return trustedImage(content, 'github')
      }
    }
  } catch {
    // Repositories without a browser-accessible preview fall back to their owner avatar.
  }
  return null
}

export async function availableImage(url: string | null, filename: string) {
  if (!url) return null
  try {
    const response = await request(url, 3500)
    if (response.ok && response.headers.get('content-type')?.startsWith('image/')) {
      const blob = await response.blob()
      if (blob.size > 0 && blob.size <= 8 * 1024 * 1024) return { url, file: new File([blob], filename, { type: blob.type }) }
    }
  } catch {
    // An image can sometimes be displayed by the browser even when CORS prevents caching it.
  }
  return { url, file: null }
}

export async function githubMetadata(database: Database, url: string) {
  const result = await publicRepoInformation(database, url)
  const [previewUrl, avatar] = await Promise.all([
    socialPreview(result.source.url), availableImage(result.avatarUrl, 'GitHub owner avatar'),
  ])
  return { ...result, avatar, preview: await availableImage(previewUrl, 'GitHub social preview') }
}

