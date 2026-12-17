import type { RecordEntry } from '../../data/db'

export const moduleId = 'workout-tracker'
export const types = ['Weighted', 'Bodyweight', 'Timed', 'Distance'] as const
export const units = ['kg', 'lb'] as const
export const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export type ExerciseType = typeof types[number]
export type WeightUnit = typeof units[number]
type Entry<T> = Omit<RecordEntry, 'data'> & { data: T }
export type ExerciseData = {
  kind: 'workout-exercise'; type: ExerciseType; primary: string; secondary: string[]; equipment: string
  instructions: string; demoUrl: string; notes: string; alternatives: string[]; updatedAt: string
}
export type Exercise = Entry<ExerciseData>
export type Plan = {
  id: string; exerciseId: string; name: string; type: ExerciseType; primary: string; equipment: string
  sets: number; reps: number; weight: number | null; unit: WeightUnit; duration: number | null; distance: number | null
  rest: number; warmup: boolean; notes: string
}
export type RoutineData = { kind: 'workout-routine'; description: string; days: string[]; plans: Plan[]; archived: boolean; updatedAt: string }
export type Routine = Entry<RoutineData>
export type SetLog = {
  id: string; targetReps: number; actualReps: number | null; targetWeight: number | null; actualWeight: number | null
  unit: WeightUnit; targetDuration: number | null; actualDuration: number | null
  targetDistance: number | null; actualDistance: number | null; completed: boolean; notes: string; rpe: number | null
}
export type SessionExercise = {
  id: string; exerciseId: string; name: string; type: ExerciseType; primary: string; equipment: string
  sourcePlanId: string; rest: number; warmup: boolean; notes: string; skipped: boolean; sets: SetLog[]
}
export type SessionData = {
  kind: 'workout-session'; routineId: string; routineName: string; startedAt: string; finishedAt: string | null
  exercises: SessionExercise[]; notes: string; difficulty: number | null; updatedAt: string
}
export type Session = Entry<SessionData>

function kind(record: RecordEntry, value: string) {
  return record.moduleId === moduleId && record.data && typeof record.data === 'object' &&
    !Array.isArray(record.data) && record.data.kind === value
}
export const isExercise = (record: RecordEntry): record is Exercise => !!kind(record, 'workout-exercise')
export const isRoutine = (record: RecordEntry): record is Routine => !!kind(record, 'workout-routine')
export const isSession = (record: RecordEntry): record is Session => !!kind(record, 'workout-session')

export function planFrom(exercise: Exercise): Plan {
  return { id: crypto.randomUUID(), exerciseId: exercise.id, name: exercise.title, type: exercise.data.type,
    primary: exercise.data.primary, equipment: exercise.data.equipment, sets: 3, reps: 8, weight: null,
    unit: 'kg', duration: null, distance: null, rest: 90, warmup: false, notes: '' }
}
export function sessionExercise(plan: Plan): SessionExercise {
  return { id: crypto.randomUUID(), exerciseId: plan.exerciseId, name: plan.name, type: plan.type,
    primary: plan.primary, equipment: plan.equipment, sourcePlanId: plan.id, rest: plan.rest,
    warmup: plan.warmup, notes: plan.notes, skipped: false,
    sets: Array.from({ length: plan.sets }, () => ({ id: crypto.randomUUID(), targetReps: plan.reps,
      actualReps: null, targetWeight: plan.weight, actualWeight: null, unit: plan.unit,
      targetDuration: plan.duration, actualDuration: null, targetDistance: plan.distance,
      actualDistance: null, completed: false, notes: '', rpe: null })) }
}
export function completedSets(session: Session) {
  return session.data.exercises.flatMap(exercise => exercise.skipped ? [] : exercise.sets.filter(set => set.completed))
}
