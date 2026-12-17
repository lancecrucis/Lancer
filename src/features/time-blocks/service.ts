import Dexie from 'dexie'
import { db, type Database, type RecordEntry } from '../../data/db'
import { createLibrary } from '../../data/library'
import {
  activityOf, addDays, at, checkDraft, checkRule, dayDifference, dayRange, defaults, hexColor, increments, intersects,
  isBlock, isCategory, isSeries, isTemplate, localDay, matches, materialize, minuteOf, moduleId, occurrenceId, wallEnd,
  type Activity, type Block, type Draft, type Origin, type Preferences, type Range, type Rule,
  type Scope, type Series, type TemplateItem,
} from './model'

const prefsKey = 'time-block-maker:preferences'
const now = () => new Date().toISOString()

type Candidate = Range & { id: string; title: string }
export type Conflict = { activity: Candidate; other: Candidate }
export class ScheduleConflict extends Error {
  readonly conflicts: Conflict[]
  readonly approval: string
  constructor(conflicts: Conflict[]) {
    super('Some activities overlap.')
    this.conflicts = conflicts
    this.approval = JSON.stringify(conflicts.map(({ activity, other }) =>
      [activity.title, activity.start, activity.end, other.title, other.start, other.end]).sort())
  }
}

function record(title: string, data: RecordEntry['data'], id: string = crypto.randomUUID()): RecordEntry {
  if (!title.trim()) throw new Error('Enter a title.')
  return { id, title: title.trim(), moduleId, data, createdAt: now(), deletedAt: null }
}
function blockRecord(draft: Draft, origin: Origin | null, old?: Block): Block {
  checkDraft(draft)
  const { title, ...fields } = draft
  const base = record(title, {
    ...fields, kind: 'time-block', origin, updatedAt: now(),
    completedAt: draft.status === 'Completed' ? old?.data.completedAt ?? now() : null,
  }, old?.id ?? (origin ? occurrenceId(origin) : undefined))
  return { ...base, createdAt: old?.createdAt ?? base.createdAt } as Block
}

function seriesRecord(activity: Activity, start: number, end: number, rule: Rule, lineage = crypto.randomUUID() as string): Series {
  const day = localDay(start)
  checkRule(rule, day)
  return record(activity.title, {
    kind: 'time-series', activity: { ...activity, title: activity.title.trim() }, lineage, anchor: day, first: day, before: null,
    startMinute: minuteOf(start), endMinute: wallEnd(start, end), rule, updatedAt: now(),
  }) as Series
}

function candidate(block: Block): Candidate {
  return { id: block.id, title: block.title, start: block.data.start, end: block.data.end }
}
function conflicts(next: Block[], existing: Block[], approval?: string) {
  const conflictsFound: Conflict[] = []
  const active = next.filter(block => block.data.status !== 'Skipped')
  const occupied = existing.filter(block => block.data.status !== 'Skipped').map(candidate)
  for (const block of active) {
    const entry = candidate(block)
    for (const other of occupied) {
      if (entry.id !== other.id && intersects(entry, other)) conflictsFound.push({ activity: entry, other })
    }
    occupied.push(entry)
  }
  if (!conflictsFound.length) return
  const warning = new ScheduleConflict(conflictsFound)
  if (warning.approval !== approval) throw warning
}

export function createScheduler(database: Database) {
  const { records, metadata, attachments } = database
  const library = createLibrary(database)
  const listKind = (kind: string) => records.where('[moduleId+data.kind]').equals([moduleId, kind]).toArray()

  function expand(series: Series, range: Range): Block[] {
    const results: Block[] = []
    const first = addDays(localDay(range.start), -Math.ceil(series.data.endMinute / 1440))
    const last = localDay(range.end)
    for (let day = first < series.data.first ? series.data.first : first; day <= last; day = addDays(day, 1)) {
      if (!matches(series.data, day)) continue
      let start: number
      let end: number
      try {
        start = at(day, series.data.startMinute)
        end = at(day, series.data.endMinute)
      } catch {
        // A recurring wall-clock time can be absent during a daylight-saving transition.
        continue
      }
      if (end <= start || !intersects({ start, end }, range)) continue
      const origin = { lineage: series.data.lineage, day }
      const { title, ...activity } = series.data.activity
      results.push({
        id: occurrenceId(origin), title, moduleId, deletedAt: null, createdAt: series.createdAt, series, virtual: true, data: {
          ...activity, kind: 'time-block', start, end, origin, status: 'Planned',
          completedAt: null, updatedAt: series.data.updatedAt,
        },
      })
    }
    return results
  }

  async function activeSeries() {
    return (await listKind('time-series')).filter(isSeries).filter(entry => !entry.deletedAt)
  }

  function segmentFor(origin: Origin | null, segments: Series[]) {
    if (!origin) return undefined
    return segments.find(series => series.data.lineage === origin.lineage && matches(series.data, origin.day))
  }

  async function readRange(range: Range) {
    const [raw, segments] = await Promise.all([
      records.where('[moduleId+data.kind+data.start]').between(
        [moduleId, 'time-block', Dexie.minKey], [moduleId, 'time-block', range.end], true, false,
      ).filter(entry => isBlock(entry) && !entry.deletedAt && entry.data.end > range.start).toArray(),
      activeSeries(),
    ])
    const stored = raw.filter(isBlock).map(block => ({ ...block, series: segmentFor(block.data.origin, segments) }))
    const virtual = new Map<string, Block>()
    for (const series of segments) {
      for (const block of expand(series, range)) virtual.set(block.id, block)
    }
    const [overrides, aliases] = await Promise.all([
      records.bulkGet([...virtual.keys()]),
      records.where('data.origin.lineage').anyOf([...new Set(segments.map(item => item.data.lineage))]).toArray(),
    ])
    for (const alias of aliases.filter(isBlock)) if (alias.data.origin) virtual.delete(occurrenceId(alias.data.origin))
    for (const override of overrides) if (override) virtual.delete(override.id)
    return [...stored, ...virtual.values()].sort((a, b) => a.data.start - b.data.start || a.id.localeCompare(b.id))
  }

  async function assertCurrent(block: Block) {
    const stored = await records.get(block.id)
    if (stored) {
      if (!isBlock(stored) || stored.deletedAt || JSON.stringify(block.data) !== JSON.stringify(stored.data) || stored.title !== block.title) {
        throw new Error('This activity changed. Reopen it and try again.')
      }
      return stored
    }
    const series = segmentFor(block.data.origin, await activeSeries())
    if (!series || series.id !== block.series?.id || JSON.stringify(series.data) !== JSON.stringify(block.series?.data)) {
      throw new Error('This activity changed. Reopen it and try again.')
    }
    return undefined
  }

  async function checkBatch(batch: Block[], approval?: string, replacing = new Set<string>()) {
    if (!batch.length) return
    const range = batch.reduce((result, entry) => ({
      start: Math.min(result.start, entry.data.start), end: Math.max(result.end, entry.data.end),
    }), { start: Infinity, end: -Infinity })
    conflicts(batch, (await readRange(range)).filter(block => !replacing.has(block.id)), approval)
  }

  async function checkSeries(proposed: Series, range: Range, replaced: Set<string>, approval?: string, extra: Block[] = []) {
    const generated = expand(proposed, range)
    const overrides = await records.where('data.origin.lineage').equals(proposed.data.lineage).toArray()
    const suppressed = new Set([...overrides.filter(isBlock), ...extra].flatMap(entry =>
      entry.data.origin ? [occurrenceId(entry.data.origin)] : []))
    const next = generated.filter(block => !suppressed.has(block.id))
    const others = (await readRange(range)).filter(block => !replaced.has(block.id))
    const persisted = await records.bulkGet(others.map(block => block.id))
    // Keep fixed exceptions and the earlier parts of a split series in the overlap check.
    const occupied = others.filter((block, index) => persisted[index] || !block.series ||
      !replaced.has(block.series.id) || block.data.origin!.day < proposed.data.first)
    conflicts([...next, ...extra], occupied, approval)
  }

  function lookahead(display: Range, anchor: string) {
    const next = dayRange(anchor, 31)
    return { start: next.start, end: intersects(next, display) ? Math.max(next.end, display.end) : next.end }
  }

  return {
    range(range: Range) { return database.transaction('r', records, () => readRange(range)) },
    async preferences() {
      const saved = await metadata.get(prefsKey)
      if (!saved) return defaults
      try {
        const prefs = JSON.parse(saved.value) as Preferences
        if (!increments.some(step => step === prefs.step) || typeof prefs.hour24 !== 'boolean' ||
          !Number.isInteger(prefs.visibleStart) || !Number.isInteger(prefs.visibleEnd) ||
          prefs.visibleStart < 0 || prefs.visibleEnd > 1440 || prefs.visibleStart >= prefs.visibleEnd) return defaults
        return prefs
      } catch { return defaults }
    },
    async savePreferences(value: Preferences) {
      if (!increments.some(step => step === value.step) || !Number.isInteger(value.visibleStart) ||
        !Number.isInteger(value.visibleEnd) || value.visibleStart < 0 || value.visibleEnd > 1440 || value.visibleStart >= value.visibleEnd) {
        throw new Error('Visible hours must start before they end.')
      }
      await metadata.put({ key: prefsKey, value: JSON.stringify(value) })
    },
    async categories() {
      return (await listKind('time-category')).filter(isCategory).sort((a, b) => a.title.localeCompare(b.title))
    },
    saveCategory(title: string, color: string, id?: string) {
      return database.transaction('rw', records, async () => {
        if (!hexColor(color)) throw new Error('Choose a valid category color.')
        const clean = title.trim()
        if ((await listKind('time-category')).filter(isCategory).some(item => !item.deletedAt && item.id !== id &&
          item.title.toLowerCase() === clean.toLowerCase())) throw new Error('That category already exists.')
        const item = record(clean, { kind: 'time-category', color, updatedAt: now() }, id)
        if (!id) return records.add(item)
        const previous = await records.get(id)
        if (!previous || !isCategory(previous) || previous.deletedAt) throw new Error('This category is unavailable.')
        return records.put({ ...previous, title: item.title, data: item.data })
      })
    },
    saveBlock(draft: Draft, target: Block | null, rule: Rule | null, scope: Scope, display: Range, approval?: string) {
      return database.transaction('rw', records, async () => {
        checkDraft(draft)
        const stored = target ? await assertCurrent(target) : undefined
        const original = target?.series
        const origin = target?.data.origin ?? null
        if (original && origin && scope !== 'occurrence') {
          if (!rule) throw new Error('Choose a repeat pattern for the series. To change only this activity, choose This occurrence.')
          const slices = (await activeSeries()).filter(item => item.data.lineage === original.data.lineage)
          const active = slices.filter(item => !item.data.before || item.data.first < item.data.before)
          const first = active.reduce((earliest, item) => item.data.first < earliest ? item.data.first : earliest, original.data.first)
          const { start, end, status, ...activity } = draft
          const shifted = dayDifference(origin.day, localDay(start))
          if (scope === 'future' && shifted < 0) {
            throw new Error('Use This occurrence to move an activity before the start of this series change.')
          }
          const firstDay = scope === 'series' ? addDays(first, shifted) : localDay(start)
          const revised = seriesRecord(activity, start, end, rule, original.data.lineage)
          revised.data.anchor = firstDay
          revised.data.first = firstDay
          checkRule(rule, firstDay)
          const overridden = scope === 'series' ? active : active.filter(item => !item.data.before || item.data.before > origin.day)
          const changed = overridden.map(item => ({
            ...item, data: { ...item.data, before: scope === 'future' && item.data.first < origin.day ? origin.day : item.data.first, updatedAt: now() },
          }))
          // A prior segment can remain visible before the split. Only suppress future virtual entries in the overlap check.
          const replaced = new Set(changed.map(item => item.id))
          const extra = stored || status !== target.data.status
            ? [blockRecord(draft, origin, target)] : []
          for (const item of extra) replaced.add(item.id)
          await checkSeries(revised, lookahead(display, localDay(start)), replaced, approval, extra)
          await records.bulkPut([...changed, revised, ...extra])
          return revised.id
        }

        if (rule && !origin) {
          const { start, end, status, ...activity } = draft
          const series = seriesRecord(activity, start, end, rule)
          const initial = { lineage: series.data.lineage, day: localDay(start) }
          const extra = stored || status !== 'Planned' || !matches(series.data, initial.day)
            ? [blockRecord(draft, initial, stored)] : []
          await checkSeries(series, lookahead(display, localDay(start)), new Set(target ? [target.id] : []), approval, extra)
          // Promote an existing block in place as the first occurrence so its files and ID are preserved.
          if (extra.length) await records.bulkPut(extra)
          await records.add(series)
          return series.id
        }

        const next = blockRecord(draft, origin, stored ?? target ?? undefined)
        if (!target || draft.start !== target.data.start || draft.end !== target.data.end ||
            (target.data.status === 'Skipped' && draft.status !== 'Skipped')) await checkBatch([next], approval)
        await records.put(next)
        return next.id
      })
    },
    duplicate(block: Block, day: string, approval?: string) {
      return database.transaction('rw', records, attachments, async () => {
        const item = { ...activityOf(block), day: 0, startMinute: minuteOf(block.data.start), endMinute: wallEnd(block.data.start, block.data.end) }
        const next = blockRecord(materialize(item, day), null)
        await checkBatch([next], approval)
        await records.add(next)
        const files = await library.listAttachments(block.id)
        await attachments.bulkAdd(files.map(file => ({ ...file, id: crypto.randomUUID(), recordId: next.id, createdAt: now() })))
      })
    },
    createBatch(drafts: Draft[], approval?: string) {
      return database.transaction('rw', records, async () => {
        if (!drafts.length) throw new Error('Choose at least one activity.')
        const batch = drafts.map(draft => blockRecord({ ...draft, status: 'Planned' }, null))
        await checkBatch(batch, approval)
        await records.bulkAdd(batch)
      })
    },
    trashBlock(block: Block) {
      return database.transaction('rw', records, async () => {
        const existing = await assertCurrent(block)
        if (existing) return library.setTrashed('record', existing.id, true)
        const { title, data } = block
        await records.add({ id: block.id, title, data, moduleId, createdAt: now(), deletedAt: now() })
      })
    },
    restoreBlock(id: string, approval?: string) {
      return database.transaction('rw', records, async () => {
        const item = await records.get(id)
        if (!item || !isBlock(item) || !item.deletedAt) throw new Error('This activity is no longer in Trash.')
        const active = { ...item, deletedAt: null }
        await checkBatch([active], approval)
        await library.setTrashed('record', id, false)
      })
    },
    async templates() {
      return (await listKind('time-template')).filter(isTemplate).filter(item => !item.deletedAt)
        .sort((a, b) => a.title.localeCompare(b.title))
    },
    saveTemplate(title: string, span: 1 | 7, categoryId: string, items: TemplateItem[], id?: string) {
      return database.transaction('rw', records, async () => {
        for (const entry of items) {
          if (!entry.title.trim() || !Number.isSafeInteger(entry.day) || entry.day < 0 || entry.day >= span ||
              !Number.isSafeInteger(entry.startMinute) || !Number.isSafeInteger(entry.endMinute) ||
              entry.startMinute < 0 || entry.startMinute >= 1440 || entry.endMinute <= entry.startMinute ||
              (entry.color && !hexColor(entry.color))) throw new Error('Check the template activity titles, days, and times.')
        }
        const next = record(title, { kind: 'time-template', span, categoryId, items, updatedAt: now() }, id)
        if (!id) return records.add(next)
        const previous = await records.get(id)
        if (!previous || !isTemplate(previous) || previous.deletedAt) throw new Error('This template is unavailable.')
        return records.put({ ...previous, title: next.title, data: next.data })
      })
    },
  }
}

export const scheduler = createScheduler(db)



