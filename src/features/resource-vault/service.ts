import { db, type Json } from '../../data/db'
import { library, downloadBlob } from '../../data/library'
import { isCapture } from '../capture/service'
import { webUrl } from '../link-library/model'
import { isCollection, isResource, normalized, type Collection, type Relation, type Resource, type ResourceData } from './model'

const moduleId = 'resource-vault'
const now = () => new Date().toISOString()
const title = (value: string) => { const clean = value.trim(); if (!clean) throw new Error('Enter a name.'); return clean }
async function read(id: string) { const row = await db.records.get(id); if (!isResource(row) || row.deletedAt) throw new Error('Resource unavailable.'); return row }
async function readCollection(id: string) { const row = await db.records.get(id); if (!isCollection(row) || row.deletedAt) throw new Error('Collection unavailable.'); return row }
type Fields = Pick<ResourceData, 'description' | 'resourceType' | 'category' | 'tags' | 'notes' | 'thumbnailUrl' | 'faviconUrl' | 'relations'>
function validateFields(fields: Fields) { if (fields.thumbnailUrl) webUrl(fields.thumbnailUrl); if (fields.faviconUrl) webUrl(fields.faviconUrl) }
async function metadata(id: string) {
  const row = await read(id)
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const response = await fetch(row.data.url, { mode: 'cors', signal: controller.signal, credentials: 'omit' })
    if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('text/html')) throw new Error('Metadata unavailable.')
    const html = (await response.text()).slice(0, 1_500_000)
    const page = new DOMParser().parseFromString(html, 'text/html')
    const meta = (name: string) => page.querySelector(`meta[property="${name}"],meta[name="${name}"]`)?.getAttribute('content')?.trim() ?? ''
    const siteTitle = meta('og:title') || page.title.trim()
    const description = meta('og:description') || meta('description')
    const image = meta('og:image') || meta('og:image:secure_url') || meta('twitter:image') ||
      page.querySelector('link[rel="image_src"]')?.getAttribute('href')?.trim() || ''
    const icon = page.querySelector('link[rel~="icon"]')?.getAttribute('href') ?? ''
    const safe = (value: string) => { try { const url = new URL(value, row.data.url); return ['http:', 'https:'].includes(url.protocol) ? url.href : '' } catch { return '' } }
    await db.transaction('rw', db.records, async () => { const current = await read(id)
      // A metadata refresh never replaces the user's edited title or description.
      await db.records.put({ ...current, title: current.title === current.data.domain ? siteTitle || current.title : current.title,
        data: { ...current.data, description: current.data.description || description,
          thumbnailUrl: current.data.thumbnailUrl || safe(image),
          faviconUrl: current.data.faviconUrl === new URL('/favicon.ico', current.data.url).href
            ? safe(icon) || current.data.faviconUrl : current.data.faviconUrl || safe(icon) || new URL('/favicon.ico', current.data.url).href,
          metadataAt: now(), metadataStatus: siteTitle || description || image || icon ? 'available' : 'unavailable', updatedAt: now() } }) })
  } catch {
    await db.transaction('rw', db.records, async () => { const current = await read(id).catch(() => null)
      if (current) await db.records.put({ ...current, data: { ...current.data, metadataAt: now(), metadataStatus: 'unavailable', updatedAt: now() } }) })
  } finally { clearTimeout(timer) }
}
export class DuplicateResourceError extends Error {
  readonly existing: Resource
  constructor(existing: Resource) { super(existing.deletedAt ? 'This URL is in Trash.' : 'This URL is already saved.'); this.existing = existing }
}
export type BookmarkPreview = { title: string; url: string; folder: string; duplicate: boolean }
export const resourceVault = {
  async list() { return (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'vault-resource']).toArray()).filter(isResource).filter(row => !row.deletedAt) },
  async collections() { return (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'vault-collection']).toArray()).filter(isCollection).filter(row => !row.deletedAt) },
  read,
  async saveUrl(value: string, name = '', sourceInboxId = '', resourceType = '') {
    const source = normalized(value)
    const id = await db.transaction('rw', db.records, async () => {
      const matches = (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'vault-resource']).toArray()).filter(isResource)
        .filter(row => row.data.url === source.url)
      if (matches.length) throw new DuplicateResourceError(matches.find(row => !row.deletedAt) ?? matches[0])
      const existing = await this.list()
      return library.createRecord({ moduleId, title: name.trim() || source.domain, data: { kind: 'vault-resource', url: source.url,
        sourceKey: source.key, domain: source.domain, description: '', resourceType, category: '', collectionIds: [], tags: [], notes: '', imageId: '',
        thumbnailUrl: '', faviconUrl: new URL('/favicon.ico', source.url).href, favorite: false, pinned: false, archived: false, order: existing.length,
        updatedAt: now(), lastOpenedAt: '', openCount: 0, metadataAt: '', metadataStatus: 'pending', relations: [], sourceInboxId } })
    })
    void metadata(id).catch(() => {})
    return id
  },
  async edit(id: string, value: string, name: string, fields: Fields) {
    validateFields(fields); const source = normalized(value)
    await db.transaction('rw', db.records, async () => { const row = await read(id)
      const duplicateCopyKey = row.data.sourceKey.startsWith(source.key + '#copy:')
      if (source.key !== row.data.sourceKey && !duplicateCopyKey) { const match = (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'vault-resource']).toArray()).filter(isResource).find(other => other.id !== id && other.data.url === source.url)
        if (match) throw new DuplicateResourceError(match) }
      await db.records.put({ ...row, title: title(name), data: { ...row.data, ...fields, url: source.url, sourceKey: source.key,
        ...(duplicateCopyKey ? { sourceKey: row.data.sourceKey } : {}), domain: source.domain, updatedAt: now() } }) })
  },
  refresh: metadata,
  async flag(id: string, key: 'favorite' | 'pinned' | 'archived') { await db.transaction('rw', db.records, async () => { const row = await read(id)
    await db.records.put({ ...row, data: { ...row.data, [key]: !row.data[key], updatedAt: now() } }) }) },
  async opened(id: string) { await db.transaction('rw', db.records, async () => { const row = await read(id)
    await db.records.put({ ...row, data: { ...row.data, openCount: row.data.openCount + 1, lastOpenedAt: now() } }) }) },
  async image(id: string, fileId: string) { await db.transaction('rw', db.records, db.attachments, async () => { const row = await read(id)
    if (fileId) { const file = await db.attachments.get(fileId); if (!file || file.recordId !== id || file.deletedAt || !file.mime.startsWith('image/')) throw new Error('Choose an attached image.') }
    await db.records.put({ ...row, data: { ...row.data, imageId: fileId, updatedAt: now() } }) }) },
  async duplicate(id: string) { return db.transaction('rw', db.records, db.attachments, async () => { const row = await read(id)
    const copyId = await library.createRecord({ moduleId, title: row.title + ' (copy)', data: { ...row.data, sourceKey: row.data.sourceKey + '#copy:' + crypto.randomUUID(),
      collectionIds: [], favorite: false, pinned: false, archived: false, imageId: '', openCount: 0, lastOpenedAt: '', updatedAt: now() } as Json })
    const files = await library.listAttachments(id)
    const copies = files.map(file => ({ ...file, id: crypto.randomUUID(), recordId: copyId, createdAt: now() }))
    await db.attachments.bulkAdd(copies)
    const image = files.findIndex(file => file.id === row.data.imageId)
    if (image >= 0) { const copy = await db.records.get(copyId); if (copy && isResource(copy)) await db.records.put({ ...copy, data: { ...copy.data, imageId: copies[image].id } }) }
    return copyId }) },
  async collection(name: string) { return db.transaction('rw', db.records, async () => { const clean = title(name)
    if ((await this.collections()).some(row => row.title.toLowerCase() === clean.toLowerCase())) throw new Error('Collection already exists.')
    return library.createRecord({ moduleId, title: clean, data: { kind: 'vault-collection', resourceIds: [], updatedAt: now() } }) }) },
  async renameCollection(id: string, name: string) { await db.transaction('rw', db.records, async () => { const row = await readCollection(id); const clean = title(name)
    if ((await this.collections()).some(other => other.id !== id && other.title.toLowerCase() === clean.toLowerCase())) throw new Error('Collection already exists.')
    await db.records.put({ ...row, title: clean, data: { ...row.data, updatedAt: now() } }) }) },
  async membership(resourceId: string, collectionId: string, add: boolean) { await db.transaction('rw', db.records, async () => { const resource = await read(resourceId), collection = await readCollection(collectionId)
    const resourceIds = add ? [...new Set([...collection.data.resourceIds, resourceId])] : collection.data.resourceIds.filter(id => id !== resourceId)
    const collectionIds = add ? [...new Set([...resource.data.collectionIds, collectionId])] : resource.data.collectionIds.filter(id => id !== collectionId)
    await db.records.put({ ...collection, data: { ...collection.data, resourceIds, updatedAt: now() } })
    await db.records.put({ ...resource, data: { ...resource.data, collectionIds, updatedAt: now() } }) }) },
  async move(id: string, to: number, collectionId = '') { await db.transaction('rw', db.records, async () => { if (collectionId) { const collection = await readCollection(collectionId)
      const rows = [...collection.data.resourceIds]; const index = rows.indexOf(id); if (index < 0 || to < 0 || to >= rows.length) throw new Error('Resource unavailable.')
      rows.splice(to, 0, ...rows.splice(index, 1)); await db.records.put({ ...collection, data: { ...collection.data, resourceIds: rows, updatedAt: now() } }); return }
    const rows = (await this.list()).sort((a, b) => a.data.order - b.data.order)
    const index = rows.findIndex(row => row.id === id); if (index < 0 || to < 0 || to >= rows.length) throw new Error('Resource unavailable.')
    rows.splice(to, 0, ...rows.splice(index, 1)); await db.records.bulkPut(rows.map((row, order) => ({ ...row, data: { ...row.data, order } }))) }) },
  async convertInbox(id: string) { const result = await db.transaction('rw', db.records, async () => { const capture = await db.records.get(id)
    if (!isCapture(capture) || capture.deletedAt || capture.data.type !== 'Link') throw new Error('Inbox link unavailable.')
    if (capture.data.destination) { if (capture.data.destination.module === moduleId) return capture.data.destination.id; throw new Error('This capture was already converted.') }
    const value = capture.data.content.match(/https?:\/\/[^\s]+/i)?.[0]; if (!value) throw new Error('The capture needs a valid URL.')
    const source = normalized(value)
    const existing = (await db.records.where('[moduleId+data.kind]').equals([moduleId, 'vault-resource']).toArray()).filter(isResource).find(row => row.data.url === source.url)
    if (existing) throw new DuplicateResourceError(existing)
    const resourceId = await library.createRecord({ moduleId, title: source.domain, data: { kind: 'vault-resource', url: source.url,
      sourceKey: source.key, domain: source.domain, description: '', resourceType: '', category: capture.data.category,
      collectionIds: [], tags: capture.data.tags, notes: capture.data.original, imageId: '', thumbnailUrl: '', faviconUrl: '', favorite: false,
      pinned: false, archived: false, order: (await this.list()).length, updatedAt: now(), lastOpenedAt: '', openCount: 0,
      metadataAt: '', metadataStatus: 'pending', relations: [], sourceInboxId: id } })
    await db.records.put({ ...capture, data: { ...capture.data, destination: { module: moduleId, id: resourceId }, processedAt: now(), updatedAt: now() } })
    return resourceId })
    void metadata(result).catch(() => {}); return result },
  async importBookmarks(file: File): Promise<BookmarkPreview[]> {
    if (file.size > 20_000_000 || !/\.html?$/i.test(file.name)) throw new Error('Choose an HTML bookmarks file under 20 MB.')
    const document = new DOMParser().parseFromString(await file.text(), 'text/html')
    const current = new Set((await this.list()).map(row => row.data.url))
    const seen = new Set<string>(); const rows: BookmarkPreview[] = []
    for (const anchor of document.querySelectorAll('a[href]')) {
      const href = anchor.getAttribute('href') ?? ''
      let source: ReturnType<typeof normalized>
      try { source = normalized(href) } catch { continue }
      const folders: string[] = []
      for (let parent = anchor.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DL') {
        const preceding = parent.previousElementSibling
        const heading = preceding?.tagName === 'H3' ? preceding : preceding?.querySelector('h3')
        if (heading?.textContent?.trim()) folders.unshift(heading.textContent.trim())
      }
      rows.push({ title: anchor.textContent?.trim() || source.domain, url: source.url, folder: folders.join(' / '), duplicate: current.has(source.key) || seen.has(source.key) })
      seen.add(source.key)
    }
    return rows
  },
  async commitBookmarks(preview: BookmarkPreview[], skipDuplicates: boolean) {
    return db.transaction('rw', db.records, async () => { let added = 0, skipped = 0
      const collections = await this.collections()
      const known = new Set((await this.list()).map(row => row.data.url))
      const byFolder = new Map(collections.map(row => [row.title.toLowerCase(), row]))
      for (const entry of preview) {
        const source = normalized(entry.url)
        if (known.has(source.key)) { if (skipDuplicates) { skipped++; continue } throw new Error('A bookmark URL is already saved.') }
        let collection: Collection | undefined
        if (entry.folder) { collection = byFolder.get(entry.folder.toLowerCase())
          if (!collection) { const id = await library.createRecord({ moduleId, title: entry.folder, data: { kind: 'vault-collection', resourceIds: [], updatedAt: now() } })
            collection = await readCollection(id); byFolder.set(entry.folder.toLowerCase(), collection) } }
        const id = await library.createRecord({ moduleId, title: title(entry.title), data: { kind: 'vault-resource', url: source.url,
          sourceKey: source.key, domain: source.domain, description: '', resourceType: '', category: '', collectionIds: collection ? [collection.id] : [],
          tags: [], notes: '', imageId: '', thumbnailUrl: '', faviconUrl: '', favorite: false, pinned: false, archived: false,
          order: known.size, updatedAt: now(), lastOpenedAt: '', openCount: 0, metadataAt: '', metadataStatus: 'unavailable', relations: [], sourceInboxId: '' } })
        if (collection) { collection = { ...collection, data: { ...collection.data, resourceIds: [...collection.data.resourceIds, id], updatedAt: now() } }
          byFolder.set(collection.title.toLowerCase(), collection); await db.records.put(collection) }
        known.add(source.key); added++
      }
      return { added, skipped } })
  },
  async exportFile(format: 'html' | 'json' | 'txt') { const [resources, collections] = await Promise.all([this.list(), this.collections()])
    const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    const content = format === 'json' ? JSON.stringify({ format: 'lancer-resource-vault', version: 1, resources, collections }, null, 2) :
      format === 'txt' ? resources.map(row => row.data.url).join('\n') : '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Lancer Resource Vault</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n' +
      resources.filter(row => !row.data.collectionIds.some(id => collections.some(collection => collection.id === id))).map(row => `<DT><A HREF="${escape(row.data.url)}">${escape(row.title)}</A>\n`).join('') +
      collections.map(collection => `<DT><H3>${escape(collection.title)}</H3>\n<DL><p>\n${collection.data.resourceIds.map(id => resources.find(row => row.id === id)).filter((row): row is Resource => !!row).map(row => `<DT><A HREF="${escape(row.data.url)}">${escape(row.title)}</A>\n`).join('')}</DL><p>\n`).join('') + '</DL><p>\n'
    downloadBlob(new Blob([content], { type: format === 'html' ? 'text/html' : format === 'json' ? 'application/json' : 'text/plain' }), 'lancer-resources.' + format) },
  async relation(id: string, relation: Relation, add: boolean) { await db.transaction('rw', db.records, async () => { const row = await read(id)
    const relations = add ? [...row.data.relations, relation].filter((value, index, all) => all.findIndex(item => item.moduleId === value.moduleId && item.recordId === value.recordId) === index) :
      row.data.relations.filter(value => value.moduleId !== relation.moduleId || value.recordId !== relation.recordId)
    await db.records.put({ ...row, data: { ...row.data, relations, updatedAt: now() } }) }) },
}
