import type { Json, RecordEntry } from '../../data/db'

export type MediaModule = 'watchlist' | 'reading-shelf'
export const watchTypes = ['Movie', 'Anime', 'TV series', 'Documentary', 'Other'] as const
export const readingTypes = ['Book', 'Manga', 'Manhwa', 'Light novel', 'Web novel', 'Comic', 'Other'] as const
export const watchStatuses = ['Plan to Watch', 'Watching', 'On Hold', 'Completed', 'Dropped'] as const
export const readingStatuses = ['Plan to Read', 'Reading', 'On Hold', 'Completed', 'Dropped'] as const
export type ProgressUnit = 'episodes' | 'pages' | 'chapters' | 'percent'
export interface MediaData {
  [key: string]: Json
  kind: 'media-title'
  alternativeTitle: string
  author: string
  type: string
  description: string
  coverId: string
  releaseYear: number | null
  genres: string[]
  tags: string[]
  moods: string[]
  status: string
  runtimeMinutes: number | null
  episodeMinutes: number | null
  totalSeasons: number | null
  currentSeason: number | null
  progressUnit: ProgressUnit
  progress: number
  total: number | null
  sessionMinutes: number | null
  rating: number | null
  sourceUrls: string[]
  quotes: string
  notes: string
  favorite: boolean
  startDate: string
  completedDate: string
  updatedAt: string
  order: number
  metadataSource: string
  metadataId: string
}
export type MediaEntry = Omit<RecordEntry, 'data'> & { moduleId: MediaModule; data: MediaData }
export function isMedia(row: RecordEntry | undefined): row is MediaEntry {
  return !!row && (row.moduleId === 'watchlist' || row.moduleId === 'reading-shelf') &&
    !!row.data && typeof row.data === 'object' && !Array.isArray(row.data) && row.data.kind === 'media-title'
}
export const statuses = (moduleId: MediaModule) => moduleId === 'watchlist' ? watchStatuses : readingStatuses
export const types = (moduleId: MediaModule) => moduleId === 'watchlist' ? watchTypes : readingTypes
export const planned = (moduleId: MediaModule) => moduleId === 'watchlist' ? 'Plan to Watch' : 'Plan to Read'
export const active = (moduleId: MediaModule) => moduleId === 'watchlist' ? 'Watching' : 'Reading'
export function percent(entry: MediaEntry) {
  if (entry.data.progressUnit === 'percent') return Math.min(100, entry.data.progress)
  return entry.data.total && entry.data.total > 0 ? Math.min(100, Math.round(entry.data.progress / entry.data.total * 100)) : null
}
export function duration(entry: MediaEntry) {
  if (entry.moduleId === 'reading-shelf') return entry.data.sessionMinutes
  if (entry.data.type === 'Movie' || entry.data.type === 'Documentary') return entry.data.runtimeMinutes
  return entry.data.episodeMinutes
}
export interface PickerFilters {
  type: string
  genre: string
  mood: string
  minutes: string
  status: string
  favorites: boolean
  includeCompleted: boolean
  includeUnknown: boolean
}
export const defaultPicker: PickerFilters = { type: '', genre: '', mood: '', minutes: '', status: '', favorites: false,
  includeCompleted: false, includeUnknown: true }
export function pickerMatches(entry: MediaEntry, filters: PickerFilters) {
  if (entry.deletedAt || entry.data.status === 'Dropped' && filters.status !== 'Dropped') return false
  if (filters.status ? entry.data.status !== filters.status :
    !(entry.data.status === planned(entry.moduleId) || entry.data.status === active(entry.moduleId) ||
      filters.includeCompleted && entry.data.status === 'Completed')) return false
  if (filters.type && entry.data.type !== filters.type) return false
  if (filters.genre && !entry.data.genres.some(value => value.toLowerCase() === filters.genre.toLowerCase())) return false
  if (filters.mood && !entry.data.moods.some(value => value.toLowerCase() === filters.mood.toLowerCase())) return false
  if (filters.favorites && !entry.data.favorite) return false
  if (filters.minutes) {
    const length = duration(entry)
    if (length === null) return filters.includeUnknown
    if (length > Number(filters.minutes)) return false
  }
  return true
}
export function pickOne(entries: MediaEntry[], previousId = '', random = Math.random) {
  const pool = entries.length > 1 ? entries.filter(entry => entry.id !== previousId) : entries
  return pool[Math.floor(random() * pool.length)]
}
