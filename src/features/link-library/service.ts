import { db, type Database } from '../../data/db'
import { createLibrary } from '../../data/library'
import { availableImage, githubMetadata } from './network'
import {
  emptyRepo, emptySocial, isSavedLink, repoSource, socialSource, webUrl,
  type Asset, type CommonFields, type LinkModule, type RepoData, type RepoDetails, type SavedLink, type SocialData, type SocialFields,
} from './model'

const now = () => new Date().toISOString()

export class DuplicateLinkError extends Error {
  readonly existing: SavedLink
  constructor(existing: SavedLink) {
    super(existing.deletedAt ? 'This link is already in Trash.' : 'This link is already saved.')
    this.existing = existing
  }
}

export function createLinkLibrary(database: Database) {
  const { records, attachments } = database
  const shared = createLibrary(database)
  const refreshing = new Map<string, Promise<void>>()

  async function get(id: string) {
    const entry = await records.get(id)
    if (!isSavedLink(entry) || entry.deletedAt) throw new Error('This saved link is unavailable.')
    return entry
  }

  async function duplicate(moduleId: string, key: string, except?: string) {
    const matches = (await records.where('[moduleId+data.sourceKey]').equals([moduleId, key]).toArray())
      .filter(isSavedLink).filter(record => record.id !== except)
    return matches.find(record => !record.deletedAt) ?? matches[0]
  }

  async function cacheAsset(id: string, previous: Asset | null, candidate: Awaited<ReturnType<typeof availableImage>>) {
    if (!candidate) return null
    if (previous?.url === candidate.url && previous.fileId) {
      const cached = await attachments.get(previous.fileId)
      if (cached && !cached.deletedAt) return previous
      if (cached?.deletedAt) return previous
    }
    const fileId = candidate.file ? await shared.addAttachment(id, candidate.file) : null
    return { url: candidate.url, fileId }
  }

  function create(moduleId: LinkModule, value: string, allowDuplicate = false) {
    return database.transaction('rw', records, async () => {
      const source = moduleId === 'github-repos' ? repoSource(value) : socialSource(value)
      const match = await duplicate(moduleId, source.key)
      if (match && !(allowDuplicate && moduleId === 'doom-scrolled')) throw new DuplicateLinkError(match)
      const base = {
        url: source.url, sourceKey: source.key, customTitle: '', favorite: false,
        category: '', tags: [], notes: '', updatedAt: now(), manualImageId: null, artwork: null,
      }
      const data: SocialData | RepoData = 'platform' in source ? {
        ...base, ...emptySocial, kind: 'social-link', platform: source.platform,
        artwork: source.preview ? { url: source.preview, fileId: null } : null,
      } : {
        ...base, kind: 'github-repo', repo: { ...emptyRepo, owner: source.owner, name: source.name }, fetchedAt: null,
      }
      return shared.createRecord({ moduleId, title: 'fallback' in source ? source.fallback : source.name, data })
    })
  }

  function edit(id: string, fields: CommonFields, details: SocialFields | RepoDetails, allowDuplicate = false) {
    return database.transaction('rw', records, async () => {
      const entry = await get(id)
      const source = entry.data.kind === 'social-link' ? socialSource(fields.url) : repoSource(fields.url)
      const sameSource = source.key === entry.data.sourceKey
      if (!sameSource) {
        const match = await duplicate(entry.moduleId, source.key, id)
        if (match && !(allowDuplicate && entry.data.kind === 'social-link')) throw new DuplicateLinkError(match)
      }
      const { title, ...common } = fields
      const base = { ...common, url: source.url, sourceKey: source.key, customTitle: title.trim(), updatedAt: now() }
      if ('platform' in source && entry.data.kind === 'social-link' && 'resources' in details) {
        const resources = details.resources.map(resource => ({ title: resource.title.trim(), url: webUrl(resource.url).href }))
        const data: SocialData = {
          ...entry.data, ...base, ...details, resources, platform: source.platform,
          artwork: sameSource ? entry.data.artwork : source.preview ? { url: source.preview, fileId: null } : null,
        }
        await records.put({ ...entry, title: base.customTitle || source.fallback, data })
        return
      }
      if (!('platform' in source) && entry.data.kind === 'github-repo' && 'name' in details) {
        if (details.stars !== null && (!Number.isSafeInteger(details.stars) || details.stars < 0)) {
          throw new Error('Enter a whole, non-negative star count.')
        }
        const previous = entry.data.repo
        const repo = sameSource ? { ...previous, ...details } : {
          ...emptyRepo, ...details, avatar: null,
          name: details.name !== previous.name ? details.name : source.name,
          owner: details.owner !== previous.owner ? details.owner : source.owner,
          description: details.description !== previous.description ? details.description : '',
          language: details.language !== previous.language ? details.language : '',
          license: details.license !== previous.license ? details.license : '',
          stars: details.stars !== previous.stars ? details.stars : null,
          updated: details.updated !== previous.updated ? details.updated : null,
        }
        await records.put({ ...entry, title: base.customTitle || repo.name || source.name, data: {
          ...entry.data, ...base, repo, fetchedAt: sameSource ? entry.data.fetchedAt : null, artwork: sameSource ? entry.data.artwork : null,
        } })
        return
      }
      throw new Error('These fields do not match this module.')
    })
  }

  async function refresh(id: string) {
    const before = await get(id)
    if (before.data.kind !== 'github-repo') throw new Error('Choose a GitHub repository.')
    const previous = before.data
    const metadata = await githubMetadata(database, previous.url)
    await database.transaction('rw', records, attachments, async () => {
      const current = await get(id)
      if (current.data.kind !== 'github-repo' || current.data.sourceKey !== previous.sourceKey ||
        JSON.stringify(current.data.repo) !== JSON.stringify(previous.repo)) {
        throw new Error('Repository details changed during the refresh. Try again.')
      }
      if (current.data.sourceKey !== metadata.source.key && await duplicate(current.moduleId, metadata.source.key, id)) {
        throw new Error('GitHub redirected to a repository that is already saved.')
      }
      const sameSource = current.data.sourceKey === metadata.source.key
      const artwork = await cacheAsset(id, current.data.artwork, metadata.preview) ?? (sameSource ? current.data.artwork : null)
      const avatar = await cacheAsset(id, current.data.repo.avatar, metadata.avatar)
      await records.put({ ...current, title: current.data.customTitle || metadata.details.name, data: {
        ...current.data, url: metadata.source.url, sourceKey: metadata.source.key,
        repo: { ...metadata.details, avatar }, artwork, fetchedAt: now(), updatedAt: now(),
      } })
    })
  }

  return {
    create,
    edit,
    async list(moduleId: LinkModule) {
      return (await records.where('moduleId').equals(moduleId).toArray())
        .filter(isSavedLink).filter(entry => !entry.deletedAt)
    },
    refreshRepo(id: string) {
      const pending = refreshing.get(id)
      if (pending) return pending
      const request = refresh(id).finally(() => { refreshing.delete(id) })
      refreshing.set(id, request)
      return request
    },
    async cacheSocialThumbnail(id: string) {
      const entry = await get(id)
      if (entry.data.kind !== 'social-link' || entry.data.artwork?.fileId) return
      const url = socialSource(entry.data.url).preview
      const candidate = await availableImage(url, 'YouTube thumbnail')
      if (!candidate?.file) return
      await database.transaction('rw', records, attachments, async () => {
        const current = await get(id)
        if (current.data.kind !== 'social-link' || current.data.sourceKey !== entry.data.sourceKey || current.data.artwork?.fileId) return
        const artwork = await cacheAsset(id, current.data.artwork, candidate)
        await records.put({ ...current, data: { ...current.data, artwork } })
      })
    },
    favorite(id: string) {
      return database.transaction('rw', records, async () => {
        const entry = await get(id)
        await records.put({ ...entry, data: { ...entry.data, favorite: !entry.data.favorite, updatedAt: now() } })
      })
    },
    setThumbnail(id: string, file: File) {
      return database.transaction('rw', records, attachments, async () => {
        if (!file.type.startsWith('image/') || !file.size) throw new Error('Choose a non-empty image file.')
        const entry = await get(id)
        const fileId = await shared.addAttachment(id, file)
        // Prior uploaded images remain as attachments and can still be restored or downloaded.
        await records.put({ ...entry, data: { ...entry.data, manualImageId: fileId, updatedAt: now() } })
      })
    },
    useDefaultThumbnail(id: string) {
      return database.transaction('rw', records, async () => {
        const entry = await get(id)
        await records.put({ ...entry, data: { ...entry.data, manualImageId: null, updatedAt: now() } })
      })
    },
  }
}

export const linkLibrary = createLinkLibrary(db)


