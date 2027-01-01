/** A slider on its way: what it says is told at a bounded pace, and all of one go is one step to take back. */
import { useEffect, useRef } from '@sdk'
import type { Pending } from './desk'

/** Every go has a name of its own. */
let goes = 0

export interface Paced<T> {
  value: T
  /** It is told this often at most (ms). */
  pace: number
  /** Left alone for so long (ms) it is let go of: keys and a stick never say so. None: it is all one go until `rest`. */
  still?: number
  pending: Pending
  onTell: (value: T, go: string) => void
  /** Another value came from elsewhere: something pressed, a step taken back. */
  onElse: (value: T) => void
  /** Done with it, for whatever reason; it stood so. */
  onOver?: (last: T) => void
}

/** `move`: to this value; `rest`: let go of (the next move is another step to take back). */
export function usePaced<T extends string | number>(props: Paced<T>): { move: (to: T) => void; rest: () => void } {
  const live = useRef(props)
  live.current = props
  const { value, pending } = props
  const kept = useRef<ReturnType<typeof paced<T>> | null>(null)
  const it = (kept.current ??= paced(live, value))
  useEffect(() => it.meet(value), [value])
  useEffect(
    () => () => {
      it.flush()
      if (pending.current === it.flush) pending.current = null
      it.leave()
    },
    [],
  )
  return it
}

function paced<T extends string | number>(live: { readonly current: Paced<T> }, first: T) {
  let go = `go:${++goes}`
  /** What was told last, whether it came from here, and what is on its way. */
  let told = first
  let own = false
  let next: { value: T } | null = null
  let timer = 0
  let stillness = 0
  const stop = () => {
    window.clearTimeout(timer)
    timer = 0
  }
  const tell = () => {
    timer = 0
    if (!next) return
    told = next.value
    next = null
    own = true
    timer = window.setTimeout(tell, live.current.pace)
    live.current.onTell(told, go)
  }
  /** (whatever is done next to all of the character comes after what was on its way) */
  const flush = () => {
    stop()
    tell()
    stop()
  }
  const rest = () => {
    window.clearTimeout(stillness)
    flush()
    go = `go:${++goes}`
  }
  const leave = () => {
    window.clearTimeout(stillness)
    if (own) live.current.onOver?.(told)
    own = false
  }
  return {
    flush,
    leave,
    rest,
    meet(value: T) {
      if (value === told) return
      stop()
      if (own && next) told = next.value
      next = null
      leave()
      told = value
      live.current.onElse(value)
    },
    move(to: T) {
      const { pending, still } = live.current
      if (pending.current !== flush) {
        pending.current?.()
        pending.current = flush
      }
      next = { value: to }
      if (!timer) tell()
      if (!still) return
      window.clearTimeout(stillness)
      stillness = window.setTimeout(rest, still)
    },
  }
}
