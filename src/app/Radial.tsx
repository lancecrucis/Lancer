import { useEffect, useRef, useState } from 'react'
import { categories, pathFor } from './registry'
import { Modal } from './ui'

type Point = { x: number; y: number }
type Wheel = { center: Point; radius: number; active: number | null }
const step = (Math.PI * 2) / categories.length
const offset = -Math.PI / 2

export function useRadial() {
  const cursor = useRef<Point | null>(null)
  const wheelRef = useRef<Wheel | null>(null)
  const [wheel, setWheel] = useState<Wheel | null>(null)
  const [category, setCategory] = useState<number | null>(null)

  function update(value: Wheel | null) {
    wheelRef.current = value
    setWheel(value)
  }
  useEffect(() => {
    function track(event: PointerEvent) {
      cursor.current = { x: event.clientX, y: event.clientY }
      const current = wheelRef.current
      if (!current) return
      const x = event.clientX - current.center.x
      const y = event.clientY - current.center.y
      const angle = Math.atan2(y, x) - offset + step / 2
      const active = Math.hypot(x, y) < current.radius * 0.28 ? null :
        Math.floor((angle + Math.PI * 2) / step) % categories.length
      if (active !== current.active) update({ ...current, active })
    }
    function resized() {
      update(null)
    }
    window.addEventListener('pointermove', track)
    window.addEventListener('resize', resized)
    return () => {
      window.removeEventListener('pointermove', track)
      window.removeEventListener('resize', resized)
    }
  }, [])

  return {
    wheel,
    category,
    start() {
      if (wheelRef.current || category !== null) return false
      const width = window.innerWidth
      const height = window.innerHeight
      const radius = Math.min(186, width / 2 - 8, height / 2 - 8)
      if (radius < 40) return false
      const fit = (value: number, size: number) => Math.max(radius + 4, Math.min(size - radius - 4, value))
      const point = cursor.current ?? { x: width / 2, y: height / 2 }
      update({ center: { x: fit(point.x, width), y: fit(point.y, height) }, radius, active: null })
      return true
    },
    release() {
      setCategory(wheelRef.current?.active ?? null)
      update(null)
    },
    cancel() {
      update(null)
      setCategory(null)
    },
  }
}

function polar(angle: number, radius: number) {
  return [Math.cos(angle) * radius, Math.sin(angle) * radius]
}

export function RadialWheel({ wheel }: { wheel: Wheel }) {
  const { center, radius, active } = wheel
  const inner = radius * 0.28
  return (
    <svg className="fixed inset-0 z-30 h-full w-full bg-black/15" role="img" aria-label="Radial navigation">
      <g transform={`translate(${center.x} ${center.y})`}>
        {categories.map(({ name, icon: Icon }, index) => {
          const angle = index * step + offset
          const from = angle - step / 2
          const to = angle + step / 2
          const [x, y] = polar(angle, radius * 0.71)
          const path = `M ${polar(from, radius)} A ${radius},${radius} 0 0 1 ${polar(to, radius)}
            L ${polar(to, inner)} A ${inner},${inner} 0 0 0 ${polar(from, inner)} Z`
          return (
            <g key={name} data-active={active === index}>
              <path d={path} className={active === index ? 'fill-neutral-900 stroke-neutral-300' : 'fill-white stroke-neutral-300'} />
              <g className={active === index ? 'text-white' : 'text-black'}>
                <Icon x={x - 9} y={y - 17} size={18} />
                <text x={x} y={y + 12} textAnchor="middle" className="fill-current text-[10px] font-medium">
                  <tspan x={x}>{name.split(" and ")[0]}</tspan>{name.includes(" and ") && <tspan x={x} dy={11}>and {name.split(" and ")[1]}</tspan>}
                </text>
              </g>
            </g>
          )
        })}
        <circle r={inner} className="fill-white stroke-neutral-300" />
        <text textAnchor="middle" y={4} className="fill-black text-xs">Release Q</text>
      </g>
    </svg>
  )
}

export function RadialFeatures({ index, close, navigate }: {
  index: number; close: () => void; navigate: (path: string) => void
}) {
  const category = categories[index]
  return (
    <Modal title={category.name} close={close}>
      <ul className="space-y-1">
        {category.modules.map(module => (
          <li key={module.id}>
            <button className="w-full rounded px-3 py-2 text-left hover:bg-neutral-100" onClick={() => navigate(pathFor(module.id))}>
              {module.name}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}


