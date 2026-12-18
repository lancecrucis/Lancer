import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'

export const button = 'inline-flex items-center justify-center gap-2 rounded border border-neutral-300 bg-white px-3 py-2 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50'
export const input = 'w-full rounded border border-neutral-400 bg-white px-3 py-2 text-sm'

export function TrashButton({ label, className = button, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> & { label: string }) {
  return <button type="button" {...props} className={className} aria-label={label} title={label}><Trash2 size={16} aria-hidden="true" /></button>
}

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const element = ref.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); close() }}
      className="m-auto max-h-[85dvh] w-[min(32rem,calc(100%-2rem))] rounded-lg border border-neutral-300 bg-white p-5 text-black backdrop:bg-black/30">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <button type="button" className={button} onClick={close}>Close</button>
      </div>
      {children}
    </dialog>
  )
}

