/** A thing turned about in one's hands: by a finger, a mouse, the arrows, a stick. */
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ItemView } from '../render/ItemView'
import type { SheetAction } from './actions'
import type { Dir } from './focus'

/** Seen first: a little from the side and from above. */
const YAW = 0.6
const PITCH = 0.42
/** Never from under the floor, nor quite from over it. */
const LOWEST = -0.25
const HIGHEST = 1.35
/** Radians: a whole drag across the picture; one press of an arrow; a second of the stick; a second of turning by itself. */
const DRAG = 4.2
const STEP = Math.PI / 8
const STICK = 3.4
const IDLE = 0.35
/** How fast it goes where it is turned to, and how fast a thrown one stops (1/s). */
const FOLLOW = 14
const SLOWS = 3.5

/** Where a thing is turned to, and what turns it: `ui.Turntable turn={…}` and `ui.useActions([{ button: 'pad', label, ...turn.by }])`. */
export interface Turn {
  yaw: number
  pitch: number
  /** Turning by itself till it is touched. */
  idle: boolean
  /** Goes on by itself after a throw (radians a second). */
  spin: number
  readonly by: Pick<SheetAction, 'turn' | 'arrows' | 'look'>
}

const tilt = (turn: Turn, by: number) => (turn.pitch = Math.max(LOWEST, Math.min(HIGHEST, turn.pitch + by)))

export function useTurn(): Turn {
  const [turn] = useState<Turn>(() => {
    const it: Turn = {
      yaw: YAW,
      pitch: PITCH,
      idle: true,
      spin: 0,
      by: {
        arrows: true,
        turn: (dir: Dir) => {
          it.idle = false
          it.spin = 0
          if (dir === 'left' || dir === 'right') it.yaw += dir === 'left' ? -STEP : STEP
          else tilt(it, dir === 'up' ? STEP / 2 : -STEP / 2)
        },
        look: (x, y, dt) => {
          it.idle = false
          it.spin = 0
          it.yaw += x * STICK * dt
          tilt(it, -y * STICK * 0.5 * dt)
        },
      },
    }
    return it
  })
  return turn
}

/** `view`: how to see it from all sides (`api.ui.itemView`); while it comes, or if there is none, `children` — its picture. */
export function Turntable({ view, turn, label, children }: { view: () => Promise<ItemView | null>; turn: Turn; label: string; children: ComponentChildren }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [seen, setSeen] = useState<ItemView | null>(null)
  useEffect(() => {
    let mine: ItemView | null = null
    let gone = false
    void view()
      .catch(() => null)
      .then((v) => {
        if (gone) return v?.dispose()
        setSeen((mine = v))
      })
    return () => {
      gone = true
      mine?.dispose()
    }
  }, [])
  useEffect(() => {
    const c = canvas.current
    if (!seen || !c) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) turn.idle = false
    let { yaw, pitch } = turn
    let drawn = NaN
    let last = performance.now()
    let raf = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (turn.idle) turn.yaw += IDLE * dt
      turn.yaw += turn.spin * dt
      turn.spin *= Math.exp(-SLOWS * dt)
      const k = 1 - Math.exp(-FOLLOW * dt)
      yaw += (turn.yaw - yaw) * k
      pitch += (turn.pitch - pitch) * k
      const at = yaw * 7 + pitch
      if (Math.abs(at - drawn) < 1e-3) return
      drawn = at
      seen.draw(c, -yaw, pitch)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [seen])
  const drag = useRef<{ x: number; y: number; at: number } | null>(null)
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const across = (e.currentTarget as HTMLElement).clientHeight || 1
    const dx = ((e.clientX - d.x) / across) * DRAG
    const now = performance.now()
    turn.yaw += dx
    turn.spin = dx / Math.max(0.008, (now - d.at) / 1000)
    tilt(turn, ((e.clientY - d.y) / across) * DRAG * 0.5)
    drag.current = { x: e.clientX, y: e.clientY, at: now }
  }
  const drop = () => {
    // (held still before it was let go: no throw)
    if (drag.current && performance.now() - drag.current.at > 60) turn.spin = 0
    drag.current = null
  }
  return (
    <div
      class="cl-turn"
      role="img"
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        turn.idle = false
        turn.spin = 0
        drag.current = { x: e.clientX, y: e.clientY, at: performance.now() }
      }}
      onPointerMove={move}
      onPointerUp={drop}
      onPointerCancel={drop}
    >
      {seen ? <canvas ref={canvas} width={1} height={1} /> : children}
    </div>
  )
}
