/** The way over the land: A* over columns by their heights (pure). Plugins search through `api.walk`. */
import { NO_GROUND } from '../siteRules'
import type { Cell } from '../path'

export interface SearchOptions {
  /** The height one stands at in a column, or `NO_GROUND` (asked once per column). */
  stand(x: number, z: number): number
  /** How high one steps up, and how deep down. */
  step: number
  drop: number
  /** Another way from a column to the one beside it, too high or low to step (a ladder). */
  link?(ax: number, az: number, bx: number, bz: number): boolean
  /** The height at the start, where one may stand in a cell nobody could walk into. */
  from?: number
  /** Goal test (e.g. "next to the clicked cell"). */
  isGoal(x: number, z: number): boolean
  /** Estimate towards the goal (octile distance to the clicked cell). */
  target: Cell
  maxNodes?: number
  /** No way there: the way to the reachable column nearest to it instead. */
  nearest?: boolean
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1]
const DZ = [0, 0, 1, -1, 1, -1, 1, -1]
const DIAGONAL = Math.SQRT2 - 1

/** A square window of columns round the start, reused by every search: marked with the search's number. */
const SIDE = 512
const HALF = SIDE / 2
let seen = new Uint32Array(0)
let done = new Uint8Array(0)
let height = new Int16Array(0)
let cost = new Float32Array(0)
let back = new Int32Array(0)
let search = 0

function ensureScratch(): void {
  if (seen.length > 0) return
  const n = SIDE * SIDE
  seen = new Uint32Array(n)
  done = new Uint8Array(n)
  height = new Int16Array(n)
  cost = new Float32Array(n)
  back = new Int32Array(n)
}
/** The open columns: a binary heap by estimate. */
const heap: number[] = []
const heapF: number[] = []

function push(i: number, f: number): void {
  let n = heap.length
  heap.push(i)
  heapF.push(f)
  while (n > 0) {
    const p = (n - 1) >> 1
    if (heapF[p]! <= f) break
    heap[n] = heap[p]!
    heapF[n] = heapF[p]!
    n = p
  }
  heap[n] = i
  heapF[n] = f
}

function pop(): number {
  const top = heap[0]!
  const i = heap.pop()!
  const f = heapF.pop()!
  const n = heap.length
  if (!n) return top
  let k = 0
  for (;;) {
    let c = k * 2 + 1
    if (c >= n) break
    if (c + 1 < n && heapF[c + 1]! < heapF[c]!) c++
    if (heapF[c]! >= f) break
    heap[k] = heap[c]!
    heapF[k] = heapF[c]!
    k = c
  }
  heap[k] = i
  heapF[k] = f
  return top
}

/** Path from `start` (excluded) to the first goal cell (included), or null. Diagonals only past free corners. */
export function searchPath(start: Cell, o: SearchOptions): Cell[] | null {
  if (o.isGoal(start.x, start.z)) return []
  ensureScratch()
  search++
  heap.length = heapF.length = 0
  const ox = start.x - HALF
  const oz = start.z - HALF
  const far = (x: number, z: number) => {
    const dx = Math.abs(x - o.target.x)
    const dz = Math.abs(z - o.target.z)
    return Math.max(dx, dz) + DIAGONAL * Math.min(dx, dz)
  }
  /** A column's height, asked the first time the search comes to it. */
  const at = (i: number): number => {
    if (seen[i] !== search) {
      seen[i] = search
      done[i] = 0
      cost[i] = Infinity
      height[i] = o.stand(ox + (i % SIDE), oz + ((i / SIDE) | 0))
    }
    return height[i]!
  }
  const steps = (a: number, b: number) => b !== NO_GROUND && (a === NO_GROUND || (b - a <= o.step && a - b <= o.drop))
  const first = HALF + HALF * SIDE
  if (at(first) === NO_GROUND && o.from !== undefined) height[first] = Math.round(o.from)
  cost[first] = 0
  back[first] = -1
  push(first, far(start.x, start.z))
  let best = first
  let bestFar = Infinity
  let end = -1
  let left = o.maxNodes ?? 20000
  while (heap.length && left > 0) {
    const i = pop()
    if (done[i]) continue
    done[i] = 1
    left--
    const cx = i % SIDE
    const cz = (i / SIDE) | 0
    const x = ox + cx
    const z = oz + cz
    if (o.isGoal(x, z)) {
      end = i
      break
    }
    const f = far(x, z)
    if (f < bestFar) ((bestFar = f), (best = i))
    if (cx < 2 || cz < 2 || cx > SIDE - 3 || cz > SIDE - 3) continue
    const h = height[i]!
    for (let k = 0; k < 8; k++) {
      const n = i + DX[k]! + DZ[k]! * SIDE
      const y = at(n)
      if (done[n] || y === NO_GROUND) continue
      let c = 1
      if (k >= 4) {
        if (!steps(h, y)) continue
        const p = at(i + DX[k]!)
        const q = at(i + DZ[k]! * SIDE)
        if (!steps(h, p) || !steps(h, q) || !steps(p, y) || !steps(q, y)) continue
        c = Math.SQRT2
      } else if (!steps(h, y) && !o.link?.(x, z, x + DX[k]!, z + DZ[k]!)) continue
      const g = cost[i]! + c
      if (g >= cost[n]!) continue
      cost[n] = g
      back[n] = i
      push(n, g + far(x + DX[k]!, z + DZ[k]!))
    }
  }
  if (end < 0) {
    if (!o.nearest || best === first) return null
    end = best
  }
  const path: Cell[] = []
  for (let i = end; i !== first; i = back[i]!) path.push({ x: ox + (i % SIDE), z: oz + ((i / SIDE) | 0) })
  return path.reverse()
}
