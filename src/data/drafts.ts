import { useSyncExternalStore } from 'react'
import { errorMessage } from './db'

export function createDraftStore<Fields>(persist: (id: string, patch: Partial<Fields>) => Promise<unknown>) {
  type Draft = { patch: Partial<Fields>; error?: string; saving?: boolean }
  let drafts = new Map<string, Draft>()
  const listeners = new Set<() => void>()
  const timers = new Map<string, number>()
  const writes = new Map<string, Promise<boolean>>()

  function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  function publish(id: string, draft?: Draft) {
    drafts = new Map(drafts)
    if (draft) drafts.set(id, draft)
    else drafts.delete(id)
    listeners.forEach(listener => listener())
  }

  function clearTimer(id: string) {
    window.clearTimeout(timers.get(id))
    timers.delete(id)
  }

  async function save(id: string): Promise<boolean> {
    clearTimer(id)
    const inFlight = writes.get(id)
    if (inFlight && !await inFlight) return false
    if (writes.has(id)) return save(id)
    const pending = drafts.get(id)
    if (!pending) return true
    publish(id, { patch: pending.patch, saving: true })
    const write = Promise.resolve().then(() => persist(id, pending.patch)).then(() => {
      if (drafts.get(id)?.patch === pending.patch) publish(id)
      return true
    }).catch(error => {
      const latest = drafts.get(id)
      if (latest) publish(id, { patch: latest.patch, error: errorMessage(error) })
      return false
    }).finally(() => { writes.delete(id) })
    writes.set(id, write)
    if (!await write) return false
    return drafts.has(id) ? save(id) : true
  }

  return {
    save,
    queue(id: string, patch: Partial<Fields>) {
      publish(id, { patch: { ...drafts.get(id)?.patch, ...patch } })
      clearTimer(id)
      timers.set(id, window.setTimeout(() => { void save(id) }, 450))
    },
    discard(id: string) {
      if (writes.has(id)) return
      clearTimer(id)
      publish(id)
    },
    useDrafts() { return useSyncExternalStore(subscribe, () => drafts) },
    guardUnload(event: BeforeUnloadEvent) {
      if (!drafts.size) return
      event.preventDefault()
      event.returnValue = true
    },
  }
}

