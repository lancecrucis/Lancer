import type { RecordEntry } from '../../data/db'
import { webUrl } from '../link-library/model'

export const suggestedTypes = ['Documentation', 'Tutorial', 'Research Article', 'Free Tool', 'Online Course', 'Reference',
  'Developer Tool', 'Design Resource', 'Website Design', 'AI Tool', 'Website', 'Other'] as const
export type Relation = { moduleId: string; recordId: string }
export type ResourceData = { kind: 'vault-resource'; url: string; sourceKey: string; domain: string; description: string;
  resourceType: string; category: string; collectionIds: string[]; tags: string[]; notes: string; imageId: string;
  thumbnailUrl: string; faviconUrl: string; favorite: boolean; pinned: boolean; archived: boolean; order: number;
  updatedAt: string; lastOpenedAt: string; openCount: number; metadataAt: string; metadataStatus: 'pending' | 'available' | 'unavailable';
  relations: Relation[]; sourceInboxId: string }
export type CollectionData = { kind: 'vault-collection'; resourceIds: string[]; updatedAt: string }
type Entry<T> = Omit<RecordEntry, 'data'> & { data: T }
export type Resource = Entry<ResourceData>
export type Collection = Entry<CollectionData>
export function kindOf(row: RecordEntry | undefined) {
  const data = row?.data
  return data && typeof data === 'object' && !Array.isArray(data) ? data.kind : null
}
export const isResource = (row: RecordEntry | undefined): row is Resource => row?.moduleId === 'resource-vault' && kindOf(row) === 'vault-resource'
export const isCollection = (row: RecordEntry | undefined): row is Collection => row?.moduleId === 'resource-vault' && kindOf(row) === 'vault-collection'
export function normalized(input: string) {
  const parsed = webUrl(input)
  for (const key of [...parsed.searchParams.keys()]) if (/^utm_/i.test(key) || ['fbclid', 'gclid', 'mc_cid', 'mc_eid'].includes(key.toLowerCase())) parsed.searchParams.delete(key)
  return { url: parsed.href, key: parsed.href, domain: parsed.hostname.toLowerCase() }
}
