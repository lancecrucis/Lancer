import { createDraftStore } from '../../data/drafts'
import { captures, type NoteFields } from './service'

const store = createDraftStore<NoteFields>((id, patch) => captures.save(id, patch))

export const queueNote = store.queue
export const saveNote = store.save
export const discardDraft = store.discard
export const useDrafts = store.useDrafts
export const guardUnsavedNotes = store.guardUnload

