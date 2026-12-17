import type { RecordEntry } from '../../data/db'

export type LibraryKind = 'prompt' | 'workflow' | 'instruction'
export type Version = { id: string; content: string; note: string; savedAt: string }
export type Step = { id: string; title: string; content: string; promptId: string; promptMode: 'current' | 'snapshot'; promptSnapshot: string;
  modelConfigId: string; model: string; reasoning: string; expected: string; notes: string }
type Common = { description: string; category: string; tags: string[]; notes: string; resources: string[];
  favorite: boolean; pinned: boolean; archived: boolean; updatedAt: string; lastCopiedAt: string; copyCount: number;
  projectIds: string[]; repoIds: string[] }
export type PromptData = Common & { kind: 'prompt'; content: string; model: string; reasoning: string; platform: string;
  useCase: string; modelConfigId: string; versions: Version[] }
export type WorkflowData = Common & { kind: 'workflow'; steps: Step[] }
export type InstructionData = Common & { kind: 'instruction'; content: string; instructionType: string }
export type ConfigurationData = { kind: 'model-configuration'; provider: string; model: string; reasoning: string;
  temperature: number | null; maxTokens: number | null; notes: string; updatedAt: string }
export type RunData = { kind: 'workflow-run'; workflowId: string; completed: string[]; updatedAt: string }
type Entry<T> = Omit<RecordEntry, 'data'> & { data: T }
export type Prompt = Entry<PromptData>
export type Workflow = Entry<WorkflowData>
export type Instruction = Entry<InstructionData>
export type Configuration = Entry<ConfigurationData>
export type Run = Entry<RunData>
export type LibraryEntry = Prompt | Workflow | Instruction
export function kindOf(record: RecordEntry | undefined): string {
  const data = record?.data
  return data && typeof data === 'object' && !Array.isArray(data) && typeof data.kind === 'string' ? data.kind : ''
}
export const isPrompt = (record: RecordEntry | undefined): record is Prompt => record?.moduleId === 'prompt-library' && kindOf(record) === 'prompt'
export const isWorkflow = (record: RecordEntry | undefined): record is Workflow => record?.moduleId === 'prompt-library' && kindOf(record) === 'workflow'
export const isInstruction = (record: RecordEntry | undefined): record is Instruction => record?.moduleId === 'prompt-library' && kindOf(record) === 'instruction'
export const isConfiguration = (record: RecordEntry | undefined): record is Configuration => record?.moduleId === 'prompt-library' && kindOf(record) === 'model-configuration'
export const isRun = (record: RecordEntry | undefined): record is Run => record?.moduleId === 'prompt-library' && kindOf(record) === 'workflow-run'
export function variables(content: string) {
  return [...new Set([...content.matchAll(/\{\{\s*([a-zA-Z][\w.-]*)\s*\}\}/g)].map(match => match[1]))]
}
export function substitute(content: string, values: Record<string, string>) {
  const unresolved = variables(content).filter(key => !values[key]?.trim())
  const text = content.replace(/\{\{\s*([a-zA-Z][\w.-]*)\s*\}\}/g, (match, key: string) => values[key]?.trim() ? values[key] : match)
  return { text, unresolved }
}
