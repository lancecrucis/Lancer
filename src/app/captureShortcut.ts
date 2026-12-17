export const captureShortcutKey = 'quickCaptureShortcut'

export const captureShortcuts = [
  { id: 'alt-shift-c', key: 'c', label: 'Alt + Shift + C' },
  { id: 'alt-shift-i', key: 'i', label: 'Alt + Shift + I' },
  { id: 'off', key: '', label: 'Off' },
] as const

export function captureShortcut(id?: string) {
  return captureShortcuts.find(option => option.id === id) ?? captureShortcuts[0]
}

