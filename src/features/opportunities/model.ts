import type { RecordEntry } from '../../data/db'

export const jobStatuses = ['Interested', 'Preparing', 'Applied', 'Assessment', 'Interview', 'Offer Received', 'Accepted', 'Rejected', 'Withdrawn'] as const
export const eventStatuses = ['Interested', 'Preparing', 'Registered', 'Participating', 'Submitted', 'Completed', 'Missed', 'Cancelled'] as const
export const jobTypes = ['Internship', 'Full-time', 'Part-time', 'Freelance', 'Contract', 'Startup opportunity', 'Volunteer', 'Other'] as const
export const jobArrangements = ['Unspecified', 'Remote', 'Hybrid', 'On-site'] as const
export const eventArrangements = ['Unspecified', 'Online', 'On-site', 'Hybrid'] as const
export type OpportunityType = 'jobs-tracker' | 'events-tracker'
export type Check = { id: string; title: string; done: boolean }
export type StatusChange = { status: string; at: string }
export type TaskLink = { purpose: string; taskId: string }
type Common = { description: string; category: string; tags: string[]; notes: string; resources: string[];
  favorite: boolean; archived: boolean; status: string; history: StatusChange[]; checks: Check[];
  taskLinks: TaskLink[]; updatedAt: string; imageId: string }
export type JobData = Common & { kind: 'job-opportunity'; company: string; postingUrl: string; applicationUrl: string;
  jobType: string; arrangement: string; location: string; salary: string; currency: string;
  requiredSkills: string[]; skillIds: string[]; learningLinks: { requirement: string; learningId: string }[];
  deadline: string; appliedAt: string; interviews: string[]; contact: string; contactInfo: string }
export type EventData = Common & { kind: 'event-opportunity'; organizer: string; website: string; registrationUrl: string;
  start: string; end: string; registrationDeadline: string; submissionDeadline: string; resultDate: string;
  location: string; arrangement: string; fee: string; currency: string; team: string; eligibility: string; benefits: string }
export type Entry<T> = Omit<RecordEntry, 'data'> & { data: T }
export type Job = Entry<JobData>
export type Event = Entry<EventData>
export type Opportunity = Job | Event

function isKind(record: RecordEntry, module: OpportunityType, kind: string) {
  return record.moduleId === module && record.data && typeof record.data === 'object' &&
    !Array.isArray(record.data) && record.data.kind === kind
}
export const isJob = (record: RecordEntry): record is Job => !!isKind(record, 'jobs-tracker', 'job-opportunity')
export const isEvent = (record: RecordEntry): record is Event => !!isKind(record, 'events-tracker', 'event-opportunity')
