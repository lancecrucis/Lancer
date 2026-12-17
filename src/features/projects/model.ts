import type { RecordEntry } from '../../data/db'

export const statuses = ['Raw Idea', 'Researching', 'Planning', 'Building', 'Testing', 'Shipped', 'On Hold', 'Abandoned'] as const
export const featureStatuses = ['Proposed', 'Planned', 'In Progress', 'Implemented', 'Deferred'] as const
export const priorities = ['None', 'Low', 'Medium', 'High'] as const
export type Priority = typeof priorities[number]
export type Feature = { id: string; title: string; description: string; priority: Priority; status: string; taskId: string; deletedAt: string | null }
export type Technology = { id: string; name: string; category: string; url: string; notes: string }
export type RepositoryLink = { id: string; role: 'Project' | 'Reference' }
export type ProjectData = {
  kind: 'incubator-project'; stage: 'idea' | 'project'; description: string; problem: string; solution: string; audience: string;
  objectives: string; requirements: string; alternatives: string; risks: string; notes: string; team: string;
  category: string; tags: string[]; status: string; history: { status: string; at: string }[];
  priority: Priority; progress: number | null; start: string; target: string; release: string;
  features: Feature[]; stack: Technology[]; resources: string[]; deployment: string;
  repositories: RepositoryLink[]; taskIds: string[]; roadmapIds: string[];
  coverId: string; sourceInboxId: string; favorite: boolean; pinned: boolean; archived: boolean; updatedAt: string
}
export type Project = Omit<RecordEntry, 'data'> & { data: ProjectData }
export function isProject(record: RecordEntry | undefined): record is Project {
  const data = record?.data
  return record?.moduleId === 'project-and-idea-incubator' && !!data && typeof data === 'object' &&
    !Array.isArray(data) && data.kind === 'incubator-project'
}
