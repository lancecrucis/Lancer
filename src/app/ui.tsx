import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'

export const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-medium text-neutral-950 transition-colors hover:bg-neutral-100 active:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50'
export const primaryButton = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-neutral-950 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 active:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50'
export const input = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-950'

export function TrashButton({ label, className = button, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> & { label: string }) {
  return <button type="button" {...props} className={className} aria-label={label} title={label}><Trash2 size={16} aria-hidden="true" /></button>
}

export function Modal({ title, children, close, workspace = false }: { title: string; children: ReactNode; close: () => void; workspace?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const element = ref.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); close() }}
      className={(workspace ? 'w-[min(90rem,calc(100%-1rem))] sm:w-[min(90rem,calc(100%-2rem))]' : 'w-[min(32rem,calc(100%-2rem))]') + ' m-auto max-h-[90dvh] overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-4 text-neutral-950 shadow-xl backdrop:bg-black/35 sm:p-6'}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <button type="button" className={button} onClick={close}>Close</button>
      </div>
      {children}
    </dialog>
  )
}

