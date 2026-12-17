import { db } from '../../data/db'
import { library } from '../../data/library'
import { isExercise, isRoutine, isSession, moduleId, planFrom, sessionExercise, types, units, weekdays,
  type ExerciseData, type Plan, type RoutineData, type SessionData, type SessionExercise, type SetLog } from './model'

const now = () => new Date().toISOString()
const get = (kind: string) => db.records.where('[moduleId+data.kind]').equals([moduleId, kind]).toArray()
const active = <T extends { deletedAt: string | null }>(items: T[]) => items.filter(item => !item.deletedAt)
function required(title: string) {
  const name = title.trim()
  if (!name) throw new Error('Enter a name.')
  return name
}
function finite(value: number | null, label: string, positive = false) {
  if (value !== null && (!Number.isFinite(value) || value < (positive ? 1 : 0))) throw new Error('Enter a valid ' + label + '.')
}
function validatePlan(plan: Plan) {
  if (!types.includes(plan.type) || !units.includes(plan.unit)) throw new Error('Choose a valid exercise type and weight unit.')
  if (!Number.isInteger(plan.sets) || plan.sets < 1 || plan.sets > 100) throw new Error('Target sets must be 1 to 100.')
  if (!Number.isInteger(plan.reps) || plan.reps < 0) throw new Error('Enter valid target repetitions.')
  finite(plan.weight, 'target weight')
  finite(plan.duration, 'target duration')
  finite(plan.distance, 'target distance')
  if (!Number.isInteger(plan.rest) || plan.rest < 0 || plan.rest > 3600) throw new Error('Rest must be 0 to 3600 seconds.')
}
function validateSet(set: SetLog) {
  if (!units.includes(set.unit)) throw new Error('Choose a weight unit.')
  for (const [value, label] of [[set.actualReps, 'repetitions'], [set.actualWeight, 'weight'],
    [set.actualDuration, 'duration'], [set.actualDistance, 'distance'], [set.rpe, 'RPE']] as const) finite(value, label)
  if (set.actualReps !== null && !Number.isInteger(set.actualReps)) throw new Error('Repetitions must be a whole number.')
  if (set.rpe !== null && (set.rpe < 1 || set.rpe > 10)) throw new Error('RPE must be 1 to 10.')
}
function validateSession(data: SessionData) {
  for (const exercise of data.exercises) {
    if (!types.includes(exercise.type)) throw new Error('Choose a valid exercise type.')
    if (!Number.isInteger(exercise.rest) || exercise.rest < 0 || exercise.rest > 3600) throw new Error('Rest must be 0 to 3600 seconds.')
    for (const set of exercise.sets) validateSet(set)
  }
}

export const workouts = {
  async exercises() { return active((await get('workout-exercise')).filter(isExercise)) },
  async routines() { return active((await get('workout-routine')).filter(isRoutine)) },
  async sessions() { return active((await get('workout-session')).filter(isSession)) },
  async preferences() {
    const entry = await db.metadata.get('workout:rest-preferences')
    if (!entry) return { seconds: 90, sound: false, auto: true }
    try {
      const value = JSON.parse(entry.value) as { seconds: number; sound: boolean; auto: boolean }
      if (Number.isInteger(value.seconds) && value.seconds >= 0 && value.seconds <= 3600) return value
    } catch { /* Earlier or damaged preference data falls back to defaults. */ }
    return { seconds: 90, sound: false, auto: true }
  },
  async savePreferences(seconds: number, sound: boolean, auto: boolean) {
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 3600) throw new Error('Rest must be 0 to 3600 seconds.')
    await db.metadata.put({ key: 'workout:rest-preferences', value: JSON.stringify({ seconds, sound, auto }) })
  },
  async saveExercise(title: string, fields: Omit<ExerciseData, 'kind' | 'updatedAt'>, id?: string) {
    if (!types.includes(fields.type)) throw new Error('Choose an exercise type.')
    return db.transaction('rw', db.records, async () => {
      const previous = id ? await db.records.get(id) : undefined
      if (id && (!previous || !isExercise(previous) || previous.deletedAt)) throw new Error('Exercise unavailable.')
      const data = { ...fields, kind: 'workout-exercise' as const, updatedAt: now() }
      if (previous) { await db.records.put({ ...previous, title: required(title), data }); return id! }
      return library.createRecord({ moduleId, title: required(title), data })
    })
  },
  async saveRoutine(title: string, fields: Omit<RoutineData, 'kind' | 'updatedAt' | 'archived'>, id?: string) {
    if (fields.days.some(day => !weekdays.includes(day as typeof weekdays[number]))) throw new Error('Choose valid days.')
    fields.plans.forEach(validatePlan)
    return db.transaction('rw', db.records, async () => {
      const previous = id ? await db.records.get(id) : undefined
      if (id && (!previous || !isRoutine(previous) || previous.deletedAt)) throw new Error('Routine unavailable.')
      const data = { ...fields, kind: 'workout-routine' as const, archived: previous && isRoutine(previous) ? previous.data.archived : false, updatedAt: now() }
      if (previous) { await db.records.put({ ...previous, title: required(title), data }); return id! }
      return library.createRecord({ moduleId, title: required(title), data })
    })
  },
  async duplicateRoutine(id: string) {
    return db.transaction('rw', db.records, db.attachments, async () => {
      const routine = await db.records.get(id)
      if (!routine || !isRoutine(routine) || routine.deletedAt) throw new Error('Routine unavailable.')
      const createdAt = now()
      const copyId = await library.createRecord({ moduleId, title: routine.title + ' (copy)', data: {
        ...routine.data, archived: false, plans: routine.data.plans.map(plan => ({ ...plan, id: crypto.randomUUID() })), updatedAt: createdAt,
      } })
      const files = await library.listAttachments(id)
      await db.attachments.bulkAdd(files.map(file => ({ ...file, id: crypto.randomUUID(), recordId: copyId, createdAt })))
      return copyId
    })
  },
  async archiveRoutine(id: string) {
    await db.transaction('rw', db.records, async () => {
      const routine = await db.records.get(id)
      if (!routine || !isRoutine(routine) || routine.deletedAt) throw new Error('Routine unavailable.')
      await db.records.put({ ...routine, data: { ...routine.data, archived: !routine.data.archived, updatedAt: now() } })
    })
  },
  async start(routineId: string) {
    return db.transaction('rw', db.records, async () => {
      const routine = await db.records.get(routineId)
      if (!routine || !isRoutine(routine) || routine.deletedAt) throw new Error('Routine unavailable.')
      return library.createRecord({ moduleId, title: routine.title, data: {
        kind: 'workout-session', routineId, routineName: routine.title, startedAt: now(), finishedAt: null,
        exercises: routine.data.plans.map(sessionExercise), notes: '', difficulty: null, updatedAt: now(),
      } })
    })
  },
  async updateSession(id: string, update: (data: SessionData) => SessionData) {
    await db.transaction('rw', db.records, async () => {
      const session = await db.records.get(id)
      if (!session || !isSession(session) || session.deletedAt) throw new Error('Workout unavailable.')
      const data = update(session.data)
      validateSession(data)
      await db.records.put({ ...session, data: { ...data, updatedAt: now() } })
    })
  },
  async saveToRoutine(sessionId: string) {
    await db.transaction('rw', db.records, async () => {
      const session = await db.records.get(sessionId)
      if (!session || !isSession(session) || session.deletedAt) throw new Error('Workout unavailable.')
      const routine = await db.records.get(session.data.routineId)
      if (!routine || !isRoutine(routine) || routine.deletedAt) throw new Error('Original routine unavailable.')
      const old = new Map(routine.data.plans.map(plan => [plan.id, plan]))
      const plans = session.data.exercises.map(exercise => {
        const source = old.get(exercise.sourcePlanId)
        const first = exercise.sets[0]
        return { ...(source ?? planFrom({ id: exercise.exerciseId, title: exercise.name,
          data: { kind: 'workout-exercise', type: exercise.type, primary: exercise.primary, secondary: [],
            equipment: exercise.equipment, instructions: '', demoUrl: '', notes: '', alternatives: [], updatedAt: now() },
          moduleId, createdAt: now(), deletedAt: null })),
          id: source?.id ?? crypto.randomUUID(), exerciseId: exercise.exerciseId, name: exercise.name,
          type: exercise.type, primary: exercise.primary, equipment: exercise.equipment, sets: exercise.sets.length || 1,
          reps: first?.targetReps ?? 0, weight: first?.targetWeight ?? null, unit: first?.unit ?? 'kg',
          duration: first?.targetDuration ?? null, distance: first?.targetDistance ?? null,
          rest: exercise.rest, warmup: exercise.warmup, notes: exercise.notes } as Plan
      })
      await db.records.put({ ...routine, data: { ...routine.data, plans, updatedAt: now() } })
    })
  },
  async previous(exerciseId: string, before: string) {
    return (await this.sessions()).filter(session => !!session.data.finishedAt && session.data.startedAt < before)
      .sort((a, b) => b.data.startedAt.localeCompare(a.data.startedAt))
      .flatMap(session => session.data.exercises.filter(exercise => exercise.exerciseId === exerciseId && !exercise.skipped)
        .map(exercise => ({ session, exercise })))[0]
  },
  async records(exerciseId: string) {
    const sessions = (await this.sessions()).filter(session => !!session.data.finishedAt)
      .sort((a, b) => a.data.startedAt.localeCompare(b.data.startedAt))
    return sessions.flatMap(session => session.data.exercises.filter(exercise => exercise.exerciseId === exerciseId && !exercise.skipped)
      .flatMap(exercise => exercise.sets.filter(set => set.completed).map(set => ({ session, exercise, set }))))
  },
}

export function editExercise(data: SessionData, exerciseId: string, update: (exercise: SessionExercise) => SessionExercise): SessionData {
  return { ...data, exercises: data.exercises.map(exercise => exercise.id === exerciseId ? update(exercise) : exercise) }
}
