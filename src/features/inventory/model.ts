import { db, type Json, type RecordEntry } from '../../data/db'
import { library } from '../../data/library'

export const levels = ['Unrated', 'Beginner', 'Intermediate', 'Advanced', 'Expert'] as const
export const hobbyStatuses = ['', 'Interested', 'Active', 'Occasional', 'Inactive'] as const
type Common = { [key: string]: Json; kind: string; description: string; category: string; tags: string[]; notes: string; resources: string[]; favorite: boolean; order: number; updatedAt: string }
export type SkillData = Common & { proficiency: string; acquired: string; learningId: string; roadmapId: string }
export type HobbyData = Common & { status: string; skillIds: string[]; coverId: string }
export type Item<T> = Omit<RecordEntry, 'data'> & { data: T }
export type Skill = Item<SkillData>
export type Hobby = Item<HobbyData>
type InventoryType = 'skill-inventory' | 'hobby-inventory'
const kind = (module: InventoryType) => module === 'skill-inventory' ? 'skill' : 'hobby'
const time = () => new Date().toISOString()
function isItem<T extends Common>(record: RecordEntry, module: InventoryType): record is Item<T> {
  return record.moduleId === module && !!record.data && typeof record.data === 'object' &&
    !Array.isArray(record.data) && record.data.kind === kind(module)
}
function store<T extends SkillData | HobbyData>(module: InventoryType) {
  return {
    module,
    async list(): Promise<Item<T>[]> {
      return (await library.listRecords(module)).filter((record): record is Item<T> => isItem<T>(record, module))
    },
    async categories() {
      return (await db.records.where('[moduleId+data.kind]').equals([module, 'inventory-category']).toArray())
        .filter(record => !record.deletedAt)
    },
    async addCategory(name: string) {
      const title = name.trim()
      if (!title) throw new Error('Enter a category name.')
      const existing = await this.categories()
      if (existing.some(item => item.title.toLocaleLowerCase() === title.toLocaleLowerCase())) throw new Error('Category already exists.')
      return library.createRecord({ moduleId: module, title, data: { kind: 'inventory-category', updatedAt: time() } })
    },
    async renameCategory(id: string, name: string) {
      const title = name.trim()
      if (!title) throw new Error('Enter a category name.')
      await db.transaction('rw', db.records, async () => {
        const categories = await this.categories()
        const category = categories.find(item => item.id === id)
        if (!category) throw new Error('Category unavailable.')
        if (categories.some(item => item.id !== id && item.title.toLocaleLowerCase() === title.toLocaleLowerCase())) throw new Error('Category already exists.')
        const items = await this.list()
        await db.records.put({ ...category, title, data: { kind: 'inventory-category', updatedAt: time() } })
        await db.records.bulkPut(items.filter(item => item.data.category === category.title).map(item =>
          ({ ...item, data: { ...item.data, category: title, updatedAt: time() } })))
      })
    },
    async removeCategory(id: string) {
      await db.transaction('rw', db.records, async () => {
        const category = (await this.categories()).find(item => item.id === id)
        if (!category) throw new Error('Category unavailable.')
        const items = await this.list()
        await db.records.bulkPut(items.filter(item => item.data.category === category.title).map(item =>
          ({ ...item, data: { ...item.data, category: '', updatedAt: time() } })))
        await db.records.update(id, { deletedAt: time() })
      })
    },
    async save(title: string, fields: Omit<T, 'kind' | 'favorite' | 'order' | 'updatedAt'>, id?: string) {
      const name = title.trim()
      if (!name) throw new Error('Enter a name.')
      if ('proficiency' in fields && !levels.includes(fields.proficiency as typeof levels[number])) throw new Error('Choose a proficiency level.')
      if ('status' in fields && !hobbyStatuses.includes(fields.status as typeof hobbyStatuses[number])) throw new Error('Choose a hobby status.')
      return db.transaction('rw', db.records, async () => {
        const items = await this.list()
        const old = id ? items.find(item => item.id === id) : undefined
        if (id && !old) throw new Error('Item unavailable.')
        const category = String(fields.category ?? '').trim()
        if (category && !(await this.categories()).some(item => item.title === category)) {
          await library.createRecord({ moduleId: module, title: category, data: { kind: 'inventory-category', updatedAt: time() } })
        }
        const data = { ...fields, kind: kind(module), favorite: old?.data.favorite ?? false,
          order: old?.data.order ?? Math.max(-1, ...items.map(item => item.data.order ?? -1)) + 1, updatedAt: time() } as T
        if (old) {
          await db.records.put({ ...old, title: name, data })
          return old.id
        }
        return library.createRecord({ moduleId: module, title: name, data })
      })
    },
    async favorite(id: string) {
      await db.transaction('rw', db.records, async () => {
        const item = (await this.list()).find(entry => entry.id === id)
        if (!item) throw new Error('Item unavailable.')
        await db.records.put({ ...item, data: { ...item.data, favorite: !item.data.favorite, updatedAt: time() } })
      })
    },
    async move(id: string, destination: number) {
      await db.transaction('rw', db.records, async () => {
        const items = (await this.list()).sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0) || a.createdAt.localeCompare(b.createdAt))
        const index = items.findIndex(item => item.id === id)
        if (index < 0 || destination < 0 || destination >= items.length) throw new Error('Item unavailable.')
        items.splice(destination, 0, ...items.splice(index, 1))
        await db.records.bulkPut(items.map((item, order) => ({ ...item, data: { ...item.data, order } })))
      })
    },
  }
}
export const skills = store<SkillData>('skill-inventory')
export const hobbies = store<HobbyData>('hobby-inventory')
