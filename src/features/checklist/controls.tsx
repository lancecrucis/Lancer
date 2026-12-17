import { cloneElement, useId, useState, type ReactElement } from 'react'
import { button, input } from '../../app/ui'
import { errorMessage } from '../../data/db'
import { ArrowDown, ArrowUp } from 'lucide-react'

export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (cause) {
      setError(errorMessage(cause))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId()
  return <div className="space-y-1 text-sm">
    <label htmlFor={id} className="block font-medium">{label}</label>
    {cloneElement(children, { id })}
  </div>
}

export function QuickAdd({ label, add, busy, text = 'Add' }: {
  label: string; add: (title: string) => Promise<boolean>; busy: boolean; text?: string
}) {
  const [value, setValue] = useState('')
  return (
    <form className="flex items-end gap-2" onSubmit={event => {
      event.preventDefault()
      if (!value.trim() || busy) return
      void add(value).then(saved => { if (saved) setValue('') })
    }}>
      <div className="min-w-0 flex-1">
        <Field label={label}>
          <input className={input} value={value} readOnly={busy} onChange={event => setValue(event.target.value)} required />
        </Field>
      </div>
      <button className={button} disabled={busy || !value.trim()}>{text}</button>
    </form>
  )
}

export function OrderButtons({ index, count, name, move, busy }: {
  index: number; count: number; name: string; move: (index: number) => void; busy: boolean
}) {
  return <div className="flex gap-1">
    <button type="button" className={button} aria-label={'Move ' + name + ' up'}
      disabled={busy || index === 0} onClick={() => move(index - 1)}><ArrowUp size={14} /></button>
    <button type="button" className={button} aria-label={'Move ' + name + ' down'}
      disabled={busy || index === count - 1} onClick={() => move(index + 1)}><ArrowDown size={14} /></button>
  </div>
}

export function Feedback({ error }: { error: string }) {
  return error ? <p role="alert" className="my-2 border-l-2 border-black pl-2 text-sm">{error}</p> : null
}




