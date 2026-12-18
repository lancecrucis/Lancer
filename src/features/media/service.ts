import { db } from '../../data/db'
import { library } from '../../data/library'
import { isMedia, planned, statuses, types, type MediaData, type MediaEntry, type MediaModule } from './model'

const now = () => new Date().toISOString()
const number = (value: number | null, name: string) => {
  if (value !== null && (!Number.isFinite(value) || value < 0)) throw new Error(name + ' must be zero or greater.')
}
function validate(moduleId: MediaModule, title: string, data: MediaData) {
  if (!title.trim()) throw new Error('Enter a title.')
  if (!types(moduleId).some(value => value === data.type) || !statuses(moduleId).some(value => value === data.status)) throw new Error('Choose a valid type and status.')
  for (const [name, value] of [['Progress', data.progress], ['Total', data.total], ['Runtime', data.runtimeMinutes],
    ['Episode duration', data.episodeMinutes], ['Session duration', data.sessionMinutes], ['Rating', data.rating],
    ['Total seasons', data.totalSeasons], ['Current season', data.currentSeason], ['Release year', data.releaseYear]] as const) number(value, name)
  if (!Number.isInteger(data.progress) || data.total !== null && !Number.isInteger(data.total)) throw new Error('Progress and total must be whole numbers.')
  if ([data.releaseYear, data.totalSeasons, data.currentSeason].some(value => value !== null && !Number.isInteger(value))) throw new Error('Year and seasons must be whole numbers.')
  if (data.progressUnit === 'percent' && data.progress > 100) throw new Error('Percentage cannot exceed 100.')
  if (data.rating !== null && (data.rating < 1 || data.rating > 5)) throw new Error('Rating must be from 1 to 5.')
  if (data.total !== null && data.total < data.progress) throw new Error('Total cannot be less than current progress.')
  if (data.totalSeasons !== null && data.currentSeason !== null && data.currentSeason > data.totalSeasons) throw new Error('Current season exceeds total seasons.')
  if (data.status === 'Completed' && data.completedDate && data.startDate && data.completedDate < data.startDate) throw new Error('Completion date is before start date.')
  if (moduleId === 'watchlist' && data.progressUnit !== 'episodes') throw new Error('Watchlist progress uses episodes.')
  for (const url of data.sourceUrls) { const parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Use an http or https source URL.') }
}
export function emptyData(moduleId: MediaModule, order: number): MediaData {
  return { kind: 'media-title', alternativeTitle: '', author: '', type: moduleId === 'watchlist' ? 'Movie' : 'Book',
    description: '', coverId: '', spineColor: '', releaseYear: null, genres: [], tags: [], moods: [], status: planned(moduleId),
    runtimeMinutes: null, episodeMinutes: null, totalSeasons: null, currentSeason: null,
    progressUnit: moduleId === 'watchlist' ? 'episodes' : 'chapters', progress: 0, total: null, sessionMinutes: null,
    rating: null, sourceUrls: [], quotes: '', notes: '', favorite: false, startDate: '', completedDate: '',
    updatedAt: now(), order, metadataSource: '', metadataId: '' }
}
async function read(id: string) {
  const row = await db.records.get(id)
  if (!isMedia(row) || row.deletedAt) throw new Error('Title unavailable.')
  return row
}
export const media = {
  list(moduleId: MediaModule): Promise<MediaEntry[]> {
    return db.records.where('[moduleId+data.kind]').equals([moduleId, 'media-title']).filter(row => !row.deletedAt).toArray()
      .then(rows => rows.filter(isMedia))
  },
  read,
  async save(moduleId: MediaModule, title: string, data: MediaData, id?: string) {
    validate(moduleId, title, data)
    const stamp = now()
    if (id) {
      await db.transaction('rw', db.records, db.attachments, async () => {
        const row = await read(id)
        if (row.moduleId !== moduleId) throw new Error('Title belongs to another library.')
        if (data.coverId) {
          const cover = await db.attachments.get(data.coverId)
          if (!cover || cover.recordId !== id || cover.deletedAt || !cover.mime.startsWith('image/')) throw new Error('Choose an attached image.')
        }
        await db.records.put({ ...row, title: title.trim(), data: { ...data, updatedAt: stamp } })
      })
      return id
    }
    return library.createRecord({ moduleId, title: title.trim(), data: { ...data, updatedAt: stamp } })
  },
  async progress(id: string, change: number) {
    return db.transaction('rw', db.records, async () => {
      const row = await read(id)
      const value = Math.max(0, Math.min(row.data.progressUnit === 'percent' ? 100 : Number.MAX_SAFE_INTEGER, row.data.progress + change))
      if (row.data.total !== null && value > row.data.total) throw new Error('Progress exceeds the known total. Edit the total first.')
      await db.records.put({ ...row, data: { ...row.data, progress: value, updatedAt: now() } })
      return value > row.data.progress && row.data.total !== null && value === row.data.total && row.data.status !== 'Completed'
    })
  },
  async status(id: string, status: string) {
    await db.transaction('rw', db.records, async () => { const row = await read(id)
      await db.records.put({ ...row, data: { ...row.data, status,
        startDate: row.data.startDate,
        completedDate: status === 'Completed' ? row.data.completedDate || new Date().toISOString().slice(0, 10) : '', updatedAt: now() } }) })
  },
  async favorite(id: string) { await db.transaction('rw', db.records, async () => { const row = await read(id)
    await db.records.put({ ...row, data: { ...row.data, favorite: !row.data.favorite, updatedAt: now() } }) }) },
  async rating(id: string, rating: number | null) {
    if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new Error('Rating must be from 1 to 5.')
    await db.transaction('rw', db.records, async () => {
      const row = await read(id)
      await db.records.put({ ...row, data: { ...row.data, rating, updatedAt: now() } })
    })
  },
  async cover(id: string, file: File) {
    if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
    const fileId = await library.addAttachment(id, file)
    await db.transaction('rw', db.records, async () => { const row = await read(id)
      await db.records.put({ ...row, data: { ...row.data, coverId: fileId, updatedAt: now() } }) })
  },
  async move(id: string, target: number) { await db.transaction('rw', db.records, async () => {
    const row = await read(id)
    const entries = (await media.list(row.moduleId)).sort((a, b) => a.data.order - b.data.order)
    const index = entries.findIndex(entry => entry.id === id)
    if (index < 0 || target < 0 || target >= entries.length) return
    entries.splice(target, 0, ...entries.splice(index, 1))
    await db.records.bulkPut(entries.map((entry, order) => ({ ...entry, data: { ...entry.data, order } })))
  }) },
}
