import { useEffect, useEffectEvent } from 'react'

export const shortcuts = [
  { label: 'Hold Q', action: 'Radial navigation' },
  { label: 'Ctrl + K', action: 'Global Search', key: 'k', ctrl: true, id: 'global-search' },
  { label: 'Alt + N', action: 'Quick Notes', key: 'n', alt: true, id: 'quick-notes' },
  { label: 'Alt + T', action: 'Checklist', key: 't', alt: true, id: 'checklist' },
  { label: 'Alt + 1', action: 'Dashboard', key: '1', alt: true, id: 'dashboard' },
  { label: 'Alt + 2', action: 'Calendar', key: '2', alt: true, id: 'calendar' },
  { label: 'Ctrl + S', action: 'Save the current Quick Note' },
  { label: 'Escape', action: 'Close menus and dialogs' },
] as const

function isEditing(event: KeyboardEvent) {
  return event.composedPath().some(element => element instanceof HTMLElement &&
    (element.isContentEditable || element.matches('input, textarea, select, [role="textbox"]')))
}

interface Actions {
  navigate: (id: string) => void
  start: () => boolean
  release: () => void
  cancel: () => void
  saveNote: () => boolean
  capture: (key: string) => boolean
}

export function useShortcuts(actions: Actions) {
  const start = useEffectEvent(actions.start)
  const release = useEffectEvent(actions.release)
  const cancel = useEffectEvent(actions.cancel)
  const navigate = useEffectEvent(actions.navigate)
  const save = useEffectEvent(actions.saveNote)
  const capture = useEffectEvent(actions.capture)

  useEffect(() => {
    let holding = false
    function reset() {
      holding = false
      cancel()
    }
    function onDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return
      if (event.key === 'Escape') {
        reset()
        return
      }
      if (event.metaKey) return
      const key = event.key.toLowerCase()
      if (key === 's' && event.ctrlKey && !event.altKey && !event.shiftKey && save()) {
        event.preventDefault()
        return
      }
      if (event.repeat) return
      if (event.altKey && event.shiftKey && !event.ctrlKey && capture(key)) {
        event.preventDefault()
        return
      }
      if (event.shiftKey || isEditing(event)) return
      if (key === 'q' && !event.ctrlKey && !event.altKey && start()) {
        event.preventDefault()
        holding = true
        return
      }
      const shortcut = shortcuts.find(item => 'key' in item && item.key === key &&
        event.ctrlKey === ('ctrl' in item) && event.altKey === ('alt' in item))
      if (shortcut && 'id' in shortcut) {
        event.preventDefault()
        navigate(shortcut.id)
      }
    }
    function onUp(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'q' || !holding) return
      holding = false
      release()
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', reset)
    }
  }, [])
}



