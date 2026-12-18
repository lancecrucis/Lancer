import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { button, input, Modal, TrashButton } from '../../app/ui'
import { library } from '../../data/library'
import { RecordFiles } from '../capture/Shared'
import { Feedback, Field, useAction } from '../checklist/controls'
import { OpenTrashButton } from '../Trash'
import { webUrl } from '../knowledge/model'
import { dayRange, draftOf, localDay } from '../time-blocks/model'
import { scheduler } from '../time-blocks/service'
import { editExercise, workouts } from './service'
import { planFrom, sessionExercise, types, units, weekdays,
  type Exercise, type Plan, type Routine, type Session, type SessionExercise, type SetLog } from './model'

const tabs = ['Workout Routines', 'Exercise Library', 'Active Workout', 'Workout History', 'Exercise Progress'] as const
const number = (value: string) => value.trim() === '' ? null : Number(value)
const date = (value: string) => new Date(value).toLocaleDateString()

function ExerciseForm({ exercise, close }: { exercise?: Exercise; close: () => void }) {
  const action = useAction()
  const all = useLiveQuery(() => workouts.exercises())
  return <Modal title={exercise ? 'Edit exercise' : 'Add exercise'} close={close}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const get = (field: string) => String(values.get(field) ?? '').trim()
      void action.run(async () => {
        await workouts.saveExercise(get('name'), { type: get('type') as Exercise['data']['type'], primary: get('primary'),
          secondary: get('secondary').split(',').map(value => value.trim()).filter(Boolean), equipment: get('equipment'),
          instructions: get('instructions'), demoUrl: get('demo'), notes: get('notes'),
          alternatives: values.getAll('alternative').map(String) }, exercise?.id)
        close()
      })
    }}>
      <Field label="Exercise name"><input name="name" className={input} defaultValue={exercise?.title} autoFocus required /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Exercise type"><select name="type" className={input} defaultValue={exercise?.data.type ?? 'Weighted'}>{types.map(type => <option key={type}>{type}</option>)}</select></Field>
        <Field label="Primary muscle group"><input name="primary" className={input} defaultValue={exercise?.data.primary} /></Field>
        <Field label="Secondary muscle groups"><input name="secondary" className={input} defaultValue={exercise?.data.secondary.join(', ')} placeholder="Comma separated" /></Field>
        <Field label="Equipment"><input name="equipment" className={input} defaultValue={exercise?.data.equipment} /></Field>
      </div>
      <Field label="Instructions"><textarea name="instructions" className={input} rows={3} defaultValue={exercise?.data.instructions} /></Field>
      <Field label="Demonstration URL"><input name="demo" type="url" className={input} defaultValue={exercise?.data.demoUrl} /></Field>
      <Field label="Personal notes"><textarea name="notes" className={input} rows={2} defaultValue={exercise?.data.notes} /></Field>
      <Field label="Alternative exercises"><select name="alternative" className={input} multiple size={Math.min(5, Math.max(2, all?.length ?? 2))}
        defaultValue={exercise?.data.alternatives ?? []}>
        {all?.filter(item => item.id !== exercise?.id).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></Field>
      <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save exercise</button>
    </form>
  </Modal>
}

function PlanFields({ plan, update, remove, move, count }: { plan: Plan; update: (plan: Plan) => void; remove: () => void; move: (by: number) => void; count: number }) {
  return <fieldset className="space-y-2 border-t border-neutral-200 pt-3">
    <legend className="font-medium">{plan.name}</legend>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Field label="Target sets"><input type="number" min={1} max={100} className={input} value={plan.sets} onChange={event => update({ ...plan, sets: Number(event.target.value) })} /></Field>
      {['Weighted', 'Bodyweight'].includes(plan.type) && <Field label="Target reps"><input type="number" min={0} className={input} value={plan.reps} onChange={event => update({ ...plan, reps: Number(event.target.value) })} /></Field>}
      {plan.type === 'Weighted' && <><Field label="Target weight"><input type="number" min={0} step="any" className={input} value={plan.weight ?? ''} onChange={event => update({ ...plan, weight: number(event.target.value) })} /></Field>
        <Field label="Unit"><select className={input} value={plan.unit} onChange={event => update({ ...plan, unit: event.target.value as Plan['unit'] })}>{units.map(unit => <option key={unit}>{unit}</option>)}</select></Field></>}
      {plan.type === 'Timed' && <Field label="Target seconds"><input type="number" min={0} className={input} value={plan.duration ?? ''} onChange={event => update({ ...plan, duration: number(event.target.value) })} /></Field>}
      {plan.type === 'Distance' && <Field label="Target distance"><input type="number" min={0} step="any" className={input} value={plan.distance ?? ''} onChange={event => update({ ...plan, distance: number(event.target.value) })} /></Field>}
      <Field label="Rest seconds"><input type="number" min={0} max={3600} className={input} value={plan.rest} onChange={event => update({ ...plan, rest: Number(event.target.value) })} /></Field>
    </div>
    <Field label="Exercise notes"><input className={input} value={plan.notes} onChange={event => update({ ...plan, notes: event.target.value })} /></Field>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={plan.warmup} onChange={event => update({ ...plan, warmup: event.target.checked })} />Warm-up</label>
    <div className="flex gap-2"><button type="button" className={button} onClick={() => move(-1)} disabled={count < 2}>Move up</button><button type="button" className={button} onClick={() => move(1)} disabled={count < 2}>Move down</button><button type="button" className={button} onClick={remove}>Remove</button></div>
  </fieldset>
}

function RoutineForm({ routine, exercises, close }: { routine?: Routine; exercises: Exercise[]; close: () => void }) {
  const [plans, setPlans] = useState(routine?.data.plans ?? [])
  const [selected, setSelected] = useState('')
  const action = useAction()
  function update(plan: Plan) { setPlans(current => current.map(item => item.id === plan.id ? plan : item)) }
  function move(index: number, by: number) {
    const destination = index + by
    if (destination < 0 || destination >= plans.length) return
    const next = [...plans]
    next.splice(destination, 0, ...next.splice(index, 1))
    setPlans(next)
  }
  return <Modal title={routine ? 'Edit routine' : 'Create routine'} close={close}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      void action.run(async () => {
        await workouts.saveRoutine(String(values.get('name') ?? ''), {
          description: String(values.get('description') ?? ''), days: values.getAll('day').map(String), plans,
        }, routine?.id)
        close()
      })
    }}>
      <Field label="Routine name"><input name="name" className={input} defaultValue={routine?.title} required autoFocus /></Field>
      <Field label="Description"><textarea name="description" className={input} defaultValue={routine?.data.description} rows={2} /></Field>
      <fieldset className="text-sm"><legend className="font-medium">Workout days (optional)</legend><div className="flex flex-wrap gap-3">
        {weekdays.map(day => <label key={day} className="flex items-center gap-1"><input type="checkbox" name="day" value={day} defaultChecked={routine?.data.days.includes(day)} />{day}</label>)}
      </div></fieldset>
      <div className="flex flex-wrap gap-2"><select aria-label="Exercise to add" className={input + ' max-w-xs'} value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">Choose exercise</option>{exercises.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select><button type="button" className={button} disabled={!selected} onClick={() => {
        const exercise = exercises.find(item => item.id === selected)
        if (exercise) setPlans(current => [...current, planFrom(exercise)])
      }}>Add exercise</button></div>
      {plans.map((plan, index) => <PlanFields key={plan.id} plan={plan} update={update} remove={() => setPlans(plans.filter(item => item.id !== plan.id))}
        move={by => move(index, by)} count={plans.length} />)}
      <Feedback error={action.error} /><button className={button} disabled={action.busy}>Save routine</button>
    </form>
  </Modal>
}

function RestTimer({ seconds, sound, autoStart }: { seconds: number; sound: boolean; autoStart: number }) {
  const [remaining, setRemaining] = useState(seconds)
  const [end, setEnd] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  useEffect(() => { if (autoStart) { setRemaining(seconds); setEnd(Date.now() + seconds * 1000); setRunning(true) } }, [autoStart, seconds])
  useEffect(() => {
    if (!running || end === null) return
    const timer = window.setInterval(() => {
      const next = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setRemaining(next)
      if (next === 0) { setRunning(false); setEnd(null); if (sound) {
        try {
          const audio = new AudioContext()
          const oscillator = audio.createOscillator()
          oscillator.connect(audio.destination); oscillator.start(); oscillator.stop(audio.currentTime + 0.15)
          oscillator.onended = () => void audio.close()
        } catch { /* Audio playback depends on browser permission. */ }
      } }
    }, 250)
    return () => window.clearInterval(timer)
  }, [end, running, sound])
  function change(delta: number) {
    setRemaining(value => Math.max(0, value + delta))
    if (running && end !== null) setEnd(end + delta * 1000)
  }
  return <section aria-label="Rest timer" className="flex flex-wrap items-center gap-2 border-y border-neutral-200 py-2 text-sm">
    <strong>Rest {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</strong>
    <button className={button} onClick={() => { setEnd(Date.now() + remaining * 1000); setRunning(true) }}>{running ? 'Restart' : 'Start'}</button>
    <button className={button} disabled={!running} onClick={() => { setRemaining(Math.max(0, Math.ceil(((end ?? Date.now()) - Date.now()) / 1000))); setRunning(false) }}>Pause</button>
    <button className={button} disabled={running || remaining === 0} onClick={() => { setEnd(Date.now() + remaining * 1000); setRunning(true) }}>Resume</button>
    <button className={button} onClick={() => { setRemaining(seconds); setRunning(false); setEnd(null) }}>Reset</button>
    <button className={button} onClick={() => { setRemaining(0); setRunning(false); setEnd(null) }}>Skip</button>
    <button className={button} onClick={() => change(-15)}>-15s</button><button className={button} onClick={() => change(15)}>+15s</button>
  </section>
}

function SetEditor({ exercise, set, index, change, complete }: { exercise: SessionExercise; set: SetLog; index: number; change: (patch: Partial<SetLog>) => void; complete: () => void }) {
  return <div className="space-y-2 border-t border-neutral-100 py-3">
    <div className="flex items-center gap-3"><label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-6 accent-black" checked={set.completed} onChange={complete} />Set {index + 1}</label>
      <span className="text-xs text-neutral-600">{exercise.type === 'Weighted' ? `Target ${set.targetReps} reps · ${set.targetWeight ?? '—'} ${set.unit}` : exercise.type === 'Bodyweight' ? `Target ${set.targetReps} reps` : exercise.type === 'Timed' ? `Target ${set.targetDuration ?? '—'} sec` : `Target ${set.targetDistance ?? '—'} distance`}</span></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {['Weighted', 'Bodyweight'].includes(exercise.type) && <Field label="Reps"><input type="number" min={0} className={input} value={set.actualReps ?? ''} onChange={event => change({ actualReps: number(event.target.value) })} /></Field>}
      {exercise.type === 'Weighted' && <><Field label="Weight"><input type="number" min={0} step="any" className={input} value={set.actualWeight ?? ''} onChange={event => change({ actualWeight: number(event.target.value) })} /></Field>
        <Field label="Unit"><select className={input} value={set.unit} onChange={event => change({ unit: event.target.value as SetLog['unit'] })}>{units.map(unit => <option key={unit}>{unit}</option>)}</select></Field></>}
      {exercise.type === 'Timed' && <Field label="Seconds"><input type="number" min={0} step="any" className={input} value={set.actualDuration ?? ''} onChange={event => change({ actualDuration: number(event.target.value) })} /></Field>}
      {exercise.type === 'Distance' && <Field label="Distance"><input type="number" min={0} step="any" className={input} value={set.actualDistance ?? ''} onChange={event => change({ actualDistance: number(event.target.value) })} /></Field>}
      <Field label="RPE"><input type="number" min={1} max={10} step="any" className={input} value={set.rpe ?? ''} onChange={event => change({ rpe: number(event.target.value) })} /></Field>
    </div>
    <Field label="Set notes"><input className={input} value={set.notes} onChange={event => change({ notes: event.target.value })} /></Field>
  </div>
}

function ActiveSession({ session, exercises, onChange }: { session: Session; exercises: Exercise[]; onChange: () => void }) {
  const action = useAction()
  const prefs = useLiveQuery(() => workouts.preferences())
  const linkedBlocks = useLiveQuery(() => scheduler.range(dayRange(localDay(Date.parse(session.data.startedAt)))), [session.data.startedAt])
    ?.filter(block => block.data.workoutRoutineId === session.data.routineId && block.data.status !== 'Completed') ?? []
  const [timerSeconds, setTimerSeconds] = useState(prefs?.seconds ?? 90)
  const [timerTick, setTimerTick] = useState(0)
  const [confirmFinish, setConfirmFinish] = useState(false)
  const [selected, setSelected] = useState('')
  const [replace, setReplace] = useState('')
  const [editingNotes, setEditingNotes] = useState(session.data.notes)
  const [sessionDifficulty, setSessionDifficulty] = useState(session.data.difficulty ?? '')
  const activeCount = session.data.exercises.filter(exercise => !exercise.skipped).length
  const allSets = session.data.exercises.flatMap(exercise => exercise.skipped ? [] : exercise.sets)
  const done = allSets.filter(set => set.completed).length
  function update(change: Parameters<typeof workouts.updateSession>[1]) { void action.run(() => workouts.updateSession(session.id, change)) }
  function changeExercise(id: string, change: (exercise: SessionExercise) => SessionExercise) {
    update(data => editExercise(data, id, change))
  }
  function finish() {
    if (done < allSets.length && !confirmFinish) { setConfirmFinish(true); return }
    update(data => ({ ...data, finishedAt: data.finishedAt ?? new Date().toISOString() }))
    setConfirmFinish(false); onChange()
  }
  useEffect(() => { if (prefs) setTimerSeconds(prefs.seconds) }, [prefs])
  return <div className="space-y-4">
    <h2 className="text-xl font-semibold">{session.data.routineName}</h2>
    <p className="text-sm">Started {new Date(session.data.startedAt).toLocaleString()} · {done}/{allSets.length} sets · {activeCount} exercises</p>
    <progress aria-label="Workout progress" className="h-2 w-full max-w-xs accent-black" max={Math.max(1, allSets.length)} value={done} />
    <RestTimer seconds={timerSeconds} sound={prefs?.sound ?? false} autoStart={timerTick} />
    <details className="text-sm"><summary className="cursor-pointer">Rest settings</summary><div className="mt-2 flex flex-wrap items-end gap-2">
      <Field label="Default rest seconds"><input className={input} type="number" min={0} max={3600} value={timerSeconds} onChange={event => setTimerSeconds(Number(event.target.value))} /></Field>
      <label className="flex gap-1"><input type="checkbox" checked={prefs?.sound ?? false} onChange={event => void action.run(() => workouts.savePreferences(timerSeconds, event.target.checked, prefs?.auto ?? true))} />Sound</label>
      <label className="flex gap-1"><input type="checkbox" checked={prefs?.auto ?? true} onChange={event => void action.run(() => workouts.savePreferences(timerSeconds, prefs?.sound ?? false, event.target.checked))} />Auto-start after set</label>
      <button className={button} onClick={() => void action.run(() => workouts.savePreferences(timerSeconds, prefs?.sound ?? false, prefs?.auto ?? true))}>Save rest settings</button>
    </div></details>
    <div className="flex flex-wrap gap-2"><select aria-label="Session exercise to add" className={input + ' max-w-xs'} value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">Choose exercise</option>{exercises.map(exercise => <option value={exercise.id} key={exercise.id}>{exercise.title}</option>)}</select>
      <button className={button} disabled={!selected} onClick={() => {
        const exercise = exercises.find(item => item.id === selected)
        if (exercise) update(data => ({ ...data, exercises: [...data.exercises, sessionExercise(planFrom(exercise))] }))
      }}>Add to session</button></div>
    {session.data.exercises.map((exercise, index) => <ExerciseSession key={exercise.id} exercise={exercise} session={session} exercises={exercises}
      replace={replace} setReplace={setReplace} move={by => update(data => {
        const next = [...data.exercises]
        const destination = index + by
        if (destination >= 0 && destination < next.length) next.splice(destination, 0, ...next.splice(index, 1))
        return { ...data, exercises: next }
      })} remove={() => update(data => ({ ...data, exercises: data.exercises.filter(item => item.id !== exercise.id) }))}
      change={patch => changeExercise(exercise.id, item => ({ ...item, ...patch }))}
      changeSet={(setId, patch) => changeExercise(exercise.id, item => ({ ...item,
        sets: item.sets.map(set => set.id === setId ? { ...set, ...patch } : set) }))}
      complete={setId => {
        changeExercise(exercise.id, item => ({ ...item, sets: item.sets.map(set => set.id === setId ? { ...set, completed: !set.completed } : set) }))
        if (prefs?.auto && exercise.rest > 0 && !exercise.sets.find(set => set.id === setId)?.completed) {
          setTimerSeconds(exercise.rest); setTimerTick(value => value + 1)
        }
      }} />)}
    <Field label="Workout notes"><textarea className={input} rows={3} value={editingNotes} onChange={event => setEditingNotes(event.target.value)}
      onBlur={() => update(data => ({ ...data, notes: editingNotes }))} /></Field>
    <Field label="Session difficulty (1–10)"><input type="number" min={1} max={10} className={input} value={sessionDifficulty}
      onChange={event => setSessionDifficulty(event.target.value)} onBlur={() => update(data => ({ ...data, difficulty: sessionDifficulty === '' ? null : Number(sessionDifficulty) }))} /></Field>
    <div className="flex flex-wrap gap-2">
      {!session.data.finishedAt && <button className={button} disabled={action.busy} onClick={finish}>Finish workout</button>}
      {!session.data.finishedAt && <button className={button} disabled={action.busy} onClick={onChange}>Save and leave</button>}
      <button className={button} disabled={action.busy} onClick={() => void action.run(() => workouts.saveToRoutine(session.id))}>Save session layout to routine</button>
      <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(async () => { await library.setTrashed('record', session.id, true); onChange() })} label="Move session to Trash" />
    </div>
    {linkedBlocks.length > 0 && <div className="space-y-2 text-sm"><p>Scheduled blocks for this workout day</p>{linkedBlocks.map(block =>
      <button key={block.id} className={button} disabled={action.busy} onClick={() => void action.run(() => scheduler.saveBlock({ ...draftOf(block), status: 'Completed' }, block, null, 'occurrence', dayRange(localDay(block.data.start))))}>Mark scheduled block completed · {new Date(block.data.start).toLocaleTimeString()}</button>)}</div>}
    {confirmFinish && <Modal title="Finish incomplete workout?" close={() => setConfirmFinish(false)}><p className="mb-3">{allSets.length - done} sets are incomplete. They will stay incomplete.</p><button className={button} onClick={finish}>Finish workout</button></Modal>}
    <Feedback error={action.error} /><RecordFiles id={session.id} />
  </div>
}

function ExerciseSession({ exercise, session, exercises, replace, setReplace, move, remove, change, changeSet, complete }: {
  exercise: SessionExercise; session: Session; exercises: Exercise[]; replace: string; setReplace: (id: string) => void
  move: (by: number) => void; remove: () => void; change: (patch: Partial<SessionExercise>) => void
  changeSet: (id: string, patch: Partial<SetLog>) => void; complete: (id: string) => void
}) {
  const previous = useLiveQuery(() => workouts.previous(exercise.exerciseId, session.data.startedAt), [exercise.exerciseId, session.data.startedAt])
  const records = useLiveQuery(() => workouts.records(exercise.exerciseId), [exercise.exerciseId])
  const definition = exercises.find(item => item.id === exercise.exerciseId)
  const options = definition?.data.alternatives.map(id => exercises.find(item => item.id === id)).filter((item): item is Exercise => !!item) ?? []
  return <section className="space-y-3 border-t border-neutral-300 pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{exercise.name}{exercise.warmup ? ' · Warm-up' : ''}</h3>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-black" checked={exercise.skipped} onChange={event => change({ skipped: event.target.checked })} />Skip exercise</label></div>
    {previous && <p className="text-sm text-neutral-600">Previous {date(previous.session.data.startedAt)} · {previous.exercise.sets.filter(set => set.completed).length} sets · {previous.exercise.sets.filter(set => set.completed).map(set => `${set.actualReps ?? '—'} reps${set.actualWeight === null ? '' : ` at ${set.actualWeight} ${set.unit}`}`).join(', ')}</p>}
    {records && records.length > 0 && <p className="text-xs text-neutral-600">Best weight {['kg', 'lb'].map(unit => {
      const weight = Math.max(...records.filter(row => row.set.unit === unit && row.set.actualWeight !== null).map(row => row.set.actualWeight ?? 0), 0)
      return weight ? `${weight} ${unit}` : ''
    }).filter(Boolean).join(' · ') || '—'}</p>}
    <div className="flex flex-wrap gap-2">
      {previous && <button className={button} onClick={() => change({ sets: previous.exercise.sets.map(set => ({ ...set, id: crypto.randomUUID(), completed: false })) })}>Copy previous sets</button>}
      <button className={button} onClick={() => change({ sets: [...exercise.sets, { ...exercise.sets.at(-1)!, id: crypto.randomUUID(), completed: false, actualReps: null, actualWeight: null, actualDuration: null, actualDistance: null, notes: '', rpe: null }] })} disabled={!exercise.sets.length}>Add set</button>
      <button className={button} onClick={() => move(-1)}>Move up</button><button className={button} onClick={() => move(1)}>Move down</button><button className={button} onClick={remove}>Remove</button>
    </div>
    {options.length > 0 && <div className="flex flex-wrap gap-2"><select aria-label={'Alternative for ' + exercise.name} className={input + ' max-w-xs'} value={replace} onChange={event => setReplace(event.target.value)}>
      <option value="">Choose alternative</option>{options.map(option => <option key={option.id} value={option.id}>{option.title}</option>)}</select>
      <button className={button} disabled={!replace} onClick={() => { const alternative = options.find(option => option.id === replace); if (alternative) change({ exerciseId: alternative.id, name: alternative.title,
        type: alternative.data.type, primary: alternative.data.primary, equipment: alternative.data.equipment }); setReplace('') }}>Replace exercise</button></div>}
    <Field label="Exercise notes"><input className={input} value={exercise.notes} onChange={event => change({ notes: event.target.value })} /></Field>
    {!exercise.skipped && exercise.sets.map((set, index) => <SetEditor key={set.id} exercise={exercise} set={set} index={index}
      change={patch => changeSet(set.id, patch)} complete={() => complete(set.id)} />)}
  </section>
}

export function WorkoutTracker() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<typeof tabs[number]>(() => params.get('session') ? 'Active Workout' : 'Workout Routines')
  const [exerciseEditor, setExerciseEditor] = useState<Exercise | true>()
  const [routineEditor, setRoutineEditor] = useState<Routine | true>()
  const [confirm, setConfirm] = useState<{ id: string; title: string }>()
  const [query, setQuery] = useState('')
  const [routineFilter, setRoutineFilter] = useState('')
  const [exerciseFilter, setExerciseFilter] = useState('')
  const [muscleFilter, setMuscleFilter] = useState('')
  const [from, setFrom] = useState('')
  const [through, setThrough] = useState('')
  const [progressId, setProgressId] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const action = useAction()
  const exercises = useLiveQuery(() => workouts.exercises()) ?? []
  const routines = useLiveQuery(() => workouts.routines()) ?? []
  const sessions = useLiveQuery(() => workouts.sessions()) ?? []
  const id = params.get('session')
  const session = sessions.find(item => item.id === id)
  const active = sessions.filter(item => !item.data.finishedAt).sort((a, b) => b.data.startedAt.localeCompare(a.data.startedAt))
  const history = sessions.filter(item => !!item.data.finishedAt && [item.data.routineName, item.data.notes,
    ...item.data.exercises.flatMap(exercise => [exercise.name, exercise.primary, exercise.notes])].join(' ').toLowerCase().includes(query.toLowerCase()) &&
    (!routineFilter || item.data.routineId === routineFilter) && (!exerciseFilter || item.data.exercises.some(exercise => exercise.exerciseId === exerciseFilter)) &&
    (!muscleFilter || item.data.exercises.some(exercise => exercise.primary === muscleFilter)) &&
    (!from || item.data.startedAt.slice(0, 10) >= from) && (!through || item.data.startedAt.slice(0, 10) <= through))
    .sort((a, b) => b.data.startedAt.localeCompare(a.data.startedAt))
  const progress = useLiveQuery(() => progressId ? workouts.records(progressId) : Promise.resolve([]), [progressId]) ?? []
  const preferred = exercises.find(item => item.id === progressId)
  return <div className="space-y-4">
    <nav aria-label="Workout views" className="flex flex-wrap gap-2">{tabs.map(name => <button key={name} className={button + ' aria-pressed:bg-neutral-200'} aria-pressed={tab === name}
      onClick={() => { setTab(name); setParams({}) }}>{name}</button>)}<OpenTrashButton /></nav>
    <Feedback error={action.error} />
    {tab === 'Exercise Library' && <>
      <button className={button} onClick={() => setExerciseEditor(true)}>Add Exercise</button>
      <Field label="Search exercises"><input type="search" className={input} value={query} onChange={event => setQuery(event.target.value)} /></Field>
      <ul className="divide-y divide-neutral-200">{exercises.filter(item => [item.title, item.data.primary, item.data.equipment].join(' ').toLowerCase().includes(query.toLowerCase())).map(item => <li key={item.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-center gap-2"><strong>{item.title}</strong><span className="text-sm text-neutral-600">{[item.data.type, item.data.primary, item.data.equipment].filter(Boolean).join(' · ')}</span>
          <button className={button} onClick={() => setExerciseEditor(item)}>Edit</button><TrashButton className={button} onClick={() => setConfirm({ id: item.id, title: item.title })} label={`Trash ${item.title}`} /></div>
        {item.data.instructions && <p className="whitespace-pre-wrap text-sm">{item.data.instructions}</p>}
        {item.data.demoUrl && webUrl(item.data.demoUrl) && <a className="text-sm underline" href={webUrl(item.data.demoUrl)} target="_blank" rel="noreferrer">Demonstration</a>}
        <RecordFiles id={item.id} />
      </li>)}</ul>
    </>}
    {tab === 'Workout Routines' && <>
      <button className={button} onClick={() => setRoutineEditor(true)}>Create Routine</button>
      <label className="ml-3 text-sm"><input type="checkbox" checked={showArchived} onChange={event => setShowArchived(event.target.checked)} /> Show archived</label>
      <ul className="divide-y divide-neutral-200">{routines.filter(item => showArchived || !item.data.archived).map(item => <li key={item.id} className="space-y-2 py-3">
        <strong className="block">{item.title}{item.data.archived ? ' (archived)' : ''}</strong>
        <p className="text-sm text-neutral-600">{item.data.days.join(', ') || 'Any day'} · {item.data.plans.length} exercises</p>
        {item.data.description && <p className="whitespace-pre-wrap text-sm">{item.data.description}</p>}
        <div className="flex flex-wrap gap-2"><button className={button} onClick={() => void action.run(async () => { const started = await workouts.start(item.id); setParams({ session: started }); setTab('Active Workout') })}>Start Workout</button>
          <button className={button} onClick={() => setRoutineEditor(item)}>Edit</button>
          <button className={button} onClick={() => void action.run(() => workouts.duplicateRoutine(item.id))}>Duplicate</button>
          <button className={button} onClick={() => void action.run(() => workouts.archiveRoutine(item.id))}>{item.data.archived ? 'Unarchive' : 'Archive'}</button>
          <Link className={button} to={'/time-block-maker?workout=' + encodeURIComponent(item.id)}>Schedule</Link>
          <TrashButton className={button} onClick={() => setConfirm({ id: item.id, title: item.title })} label={`Trash ${item.title}`} /></div>
        <RecordFiles id={item.id} />
      </li>)}</ul>
    </>}
    {tab === 'Active Workout' && <>
      {active.length > 0 && <div className="flex flex-wrap gap-2">{active.map(item => <button key={item.id} className={button} onClick={() => setParams({ session: item.id })}>Resume {item.data.routineName} · {date(item.data.startedAt)}</button>)}</div>}
      {session && <ActiveSession key={session.id} session={session} exercises={exercises} onChange={() => setParams({})} />}
      {!session && !active.length && <p>No unfinished workouts. Start one from Workout Routines.</p>}
    </>}
    {tab === 'Workout History' && <>
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Search history"><input type="search" className={input} value={query} onChange={event => setQuery(event.target.value)} /></Field>
        <Field label="Routine"><select className={input} value={routineFilter} onChange={event => setRoutineFilter(event.target.value)}><option value="">All</option>{[...new Map(sessions.map(item => [item.data.routineId, item.data.routineName])).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field label="Exercise"><select className={input} value={exerciseFilter} onChange={event => setExerciseFilter(event.target.value)}><option value="">All</option>{[...new Map(sessions.flatMap(item => item.data.exercises.map(exercise => [exercise.exerciseId, exercise.name] as const))).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field label="Muscle group"><select className={input} value={muscleFilter} onChange={event => setMuscleFilter(event.target.value)}><option value="">All</option>{[...new Set(sessions.flatMap(item => item.data.exercises.map(exercise => exercise.primary)).filter(Boolean))].map(value => <option key={value}>{value}</option>)}</select></Field>
        <Field label="From"><input type="date" className={input} value={from} onChange={event => setFrom(event.target.value)} /></Field>
        <Field label="Through"><input type="date" className={input} value={through} onChange={event => setThrough(event.target.value)} /></Field>
      </div>
      <p className="text-sm">Completed workouts: {sessions.filter(item => !!item.data.finishedAt).length} · Workout days: {new Set(sessions.filter(item => !!item.data.finishedAt).map(item => item.data.startedAt.slice(0, 10))).size} · Last 7 days: {sessions.filter(item => !!item.data.finishedAt && Date.parse(item.data.startedAt) >= Date.now() - 7 * 86_400_000).length}</p>
      <ul className="divide-y divide-neutral-200">{history.map(item => <li key={item.id} className="space-y-2 py-3">
        <div className="flex flex-wrap gap-2"><strong>{item.data.routineName}</strong><span>{new Date(item.data.startedAt).toLocaleString()}</span><span>{Math.round((Date.parse(item.data.finishedAt!) - Date.parse(item.data.startedAt)) / 60000)} min</span>
          <button className={button} onClick={() => { setParams({ session: item.id }); setTab('Active Workout') }}>Edit workout</button></div>
        <p className="text-sm">{item.data.exercises.map(exercise => `${exercise.name}: ${exercise.sets.filter(set => set.completed).length} sets`).join(' · ')}</p>
        {item.data.exercises.map(exercise => <p key={exercise.id} className="text-xs text-neutral-600">{exercise.name} · {exercise.sets.filter(set => set.completed).map(set => `${set.actualReps ?? '—'} reps${set.actualWeight === null ? '' : ` × ${set.actualWeight} ${set.unit}`}`).join(', ')}</p>)}
        {item.data.notes && <p className="whitespace-pre-wrap text-sm">{item.data.notes}</p>}
      </li>)}</ul>
    </>}
    {tab === 'Exercise Progress' && <>
      <Field label="Exercise"><select className={input} value={progressId} onChange={event => setProgressId(event.target.value)}><option value="">Choose exercise</option>{exercises.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}</select></Field>
      {preferred && <Progress exercise={preferred} rows={progress} sessions={sessions} />}
    </>}
    {exerciseEditor && <ExerciseForm exercise={exerciseEditor === true ? undefined : exerciseEditor} close={() => setExerciseEditor(undefined)} />}
    {routineEditor && <RoutineForm routine={routineEditor === true ? undefined : routineEditor} exercises={exercises} close={() => setRoutineEditor(undefined)} />}
    {confirm && <Modal title="Move to Trash?" close={() => setConfirm(undefined)}><p className="mb-3">{confirm.title} can be restored from Trash. Saved workout history stays intact.</p>
      <TrashButton className={button} disabled={action.busy} onClick={() => void action.run(async () => { await library.setTrashed('record', confirm.id, true); setConfirm(undefined) })} label="Move to Trash" /></Modal>}
  </div>
}

function Progress({ exercise, rows, sessions }: { exercise: Exercise; rows: Awaited<ReturnType<typeof workouts.records>>; sessions: Session[] }) {
  const weighted = rows.filter(row => row.exercise.type === 'Weighted' && row.set.actualWeight !== null && row.set.actualReps !== null)
  const personalBests = units.map(unit => {
    const values = weighted.filter(row => row.set.unit === unit)
    const max = Math.max(0, ...values.map(row => row.set.actualWeight ?? 0))
    const atMax = Math.max(0, ...values.filter(row => row.set.actualWeight === max).map(row => row.set.actualReps ?? 0))
    const volume = values.reduce((total, row) => total + (row.set.actualWeight ?? 0) * (row.set.actualReps ?? 0), 0)
    return { unit, max, atMax, volume }
  })
  const total = sessions.filter(item => !!item.data.finishedAt && item.data.exercises.some(entry => entry.exerciseId === exercise.id && !entry.skipped)).length
  const bestReps = Math.max(0, ...rows.map(row => row.set.actualReps ?? 0))
  const bestDuration = Math.max(0, ...rows.map(row => row.set.actualDuration ?? 0))
  const bestDistance = Math.max(0, ...rows.map(row => row.set.actualDistance ?? 0))
  return <div className="space-y-3">
    <p className="text-sm">Completed workouts: {total} · Completed sets: {rows.length}
      {bestReps > 0 && ` · Best reps: ${bestReps}`}{bestDuration > 0 && ` · Longest duration: ${bestDuration} sec`}
      {bestDistance > 0 && ` · Longest distance: ${bestDistance}`}</p>
    {exercise.data.type === 'Weighted' && personalBests.map(best => <div key={best.unit} className="space-y-1">
      <p className="text-sm">{best.unit}: highest {best.max || '—'}, most reps at that weight {best.atMax || '—'}, volume {best.volume.toLocaleString()} {best.unit}·reps</p>
      <WeightChart label={`Weight progression in ${best.unit}`} rows={weighted.filter(row => row.set.unit === best.unit)} />
    </div>)}
    <ul className="divide-y divide-neutral-200">{rows.slice().reverse().map(({ session, set, exercise: snapshot }) => <li key={set.id} className="py-2 text-sm">{date(session.data.startedAt)} · {snapshot.name} · {set.actualReps ?? '—'} reps · {set.actualWeight ?? '—'} {set.unit}</li>)}</ul>
  </div>
}

function WeightChart({ label, rows }: { label: string; rows: Awaited<ReturnType<typeof workouts.records>> }) {
  const bySession = [...new Map(rows.map(row => [row.session.id, row.session.data.startedAt])).entries()]
    .map(([id, startedAt]) => ({ startedAt, weight: Math.max(...rows.filter(row => row.session.id === id).map(row => row.set.actualWeight ?? 0)) }))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  if (bySession.length < 2) return null
  const maximum = Math.max(1, ...bySession.map(row => row.weight))
  const points = bySession.map((row, index) => `${(index / (bySession.length - 1)) * 280 + 10},${90 - row.weight / maximum * 75}`).join(' ')
  return <svg role="img" aria-label={label} viewBox="0 0 300 100" className="h-24 w-full max-w-md border border-neutral-200">
    <polyline points={points} className="fill-none stroke-black" strokeWidth="2" />
  </svg>
}
