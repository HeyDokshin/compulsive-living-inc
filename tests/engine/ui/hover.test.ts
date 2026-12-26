import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { followMouse, hovering } from '../../../src/engine/ui/hover'

/** A mouse over things: `to` is a step of it, `into` one that brings it over a thing. */
function mouse(choose: () => void) {
  const thing = hovering(choose)
  let now = 1000
  const seen = (x: number, y: number, ms: number) => {
    now += ms
    vi.advanceTimersByTime(ms)
    return { clientX: x, clientY: y, timeStamp: now, pointerType: 'mouse', currentTarget: {} } as unknown as PointerEvent
  }
  return {
    thing,
    into(x: number, y: number, ms = 16) {
      const e = seen(x, y, ms)
      thing.onPointerEnter(e)
      heard.pointermove?.(e)
      thing.onPointerMove()
    },
    to(x: number, y: number, ms = 16) {
      heard.pointermove?.(seen(x, y, ms))
      thing.onPointerMove()
    },
    wheel: () => heard.wheel?.({ timeStamp: now }),
  }
}

let heard: Record<string, ((e: unknown) => void) | undefined> = {}
let stop = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  heard = {}
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => void (heard[type] = fn),
    removeEventListener: (type: string) => void delete heard[type],
  })
  stop = followMouse()
})
afterEach(() => {
  stop()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('what a mouse chooses', () => {
  it('is what it stops at, not what it crosses', () => {
    const chosen = vi.fn()
    const m = mouse(chosen)
    m.to(0, 0)
    m.into(0, 30)
    m.to(0, 60)
    m.to(0, 90)
    m.thing.onPointerLeave()
    vi.advanceTimersByTime(500)
    expect(chosen).not.toHaveBeenCalled()
    m.into(0, 120)
    vi.advanceTimersByTime(200)
    expect(chosen).toHaveBeenCalledTimes(1)
  })

  it('is chosen at once by a slow one', () => {
    const chosen = vi.fn()
    const m = mouse(chosen)
    m.to(0, 0)
    m.into(0, 1)
    expect(chosen).toHaveBeenCalledTimes(1)
  })

  it('is not what a window opens under it, until it moves or the wheel turns', () => {
    const chosen = vi.fn()
    const m = mouse(chosen)
    m.to(50, 50)
    m.thing.onPointerEnter({ clientX: 50, clientY: 50, timeStamp: 5000, pointerType: 'mouse', currentTarget: {} } as unknown as PointerEvent)
    vi.advanceTimersByTime(500)
    expect(chosen).not.toHaveBeenCalled()
    m.wheel()
    m.thing.onPointerEnter({ clientX: 50, clientY: 50, timeStamp: 1020, pointerType: 'mouse', currentTarget: {} } as unknown as PointerEvent)
    vi.advanceTimersByTime(200)
    expect(chosen).toHaveBeenCalledTimes(1)
  })
})
