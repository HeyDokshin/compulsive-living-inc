/**
 * The prints pressed into the snow (pure): the last so many of them in the order they were made. The oldest make way
 * for new ones, fading before they go; snow that falls fills all of them alike.
 */

/** What is kept of a print: x, z, yaw, length, width, side (-1 left, 1 right), depth, and the snow that had fallen when it was made. */
const KEPT = 8
/** What is drawn of one, two vectors of four: x, z, length, width; sin and cos of the yaw, side × how much is left of it, depth. */
export const DRAWN = 8

export class PrintRing {
  private readonly kept: Float32Array
  /** Prints made so far (those that are gone, too). */
  private made = 0
  /** Snow fallen so far: 1 fills a print level. */
  private fallen = 0

  /** `room`: how many are kept; `leaving`: how many of them, the oldest, are on their way out. */
  constructor(
    readonly room: number,
    private readonly leaving: number,
  ) {
    this.kept = new Float32Array(room * KEPT)
  }

  press(x: number, z: number, yaw: number, length: number, width: number, side: number, depth: number): void {
    const o = (this.made++ % this.room) * KEPT
    const k = this.kept
    k[o] = x
    k[o + 1] = z
    k[o + 2] = yaw
    k[o + 3] = length
    k[o + 4] = width
    k[o + 5] = side
    k[o + 6] = depth
    k[o + 7] = this.fallen
  }

  /** So much snow has fallen (1 fills a print). */
  fill(by: number): void {
    // (a print's own share is counted from when it was made: once all are full the count starts anew)
    if (this.made) this.fallen += by
  }

  /** Prints made in all: goes up with each. */
  get count(): number {
    return this.made
  }

  get snow(): number {
    return this.fallen
  }

  /** Are the oldest on their way out? */
  get crowded(): boolean {
    return this.made > this.room - this.leaving
  }

  /** How much is left of the print made `n`th (from 0), 0…1. */
  left(n: number): number {
    if (n < this.made - this.room) return 0
    const full = 1 - (this.fallen - this.kept[(n % this.room) * KEPT + 7]!)
    return Math.max(0, Math.min(1, full, (n - (this.made - this.room)) / this.leaving))
  }

  /**
   * Write the prints made from the `from`th on that reach the square round (x, z), `half` to each side, into `out`
   * (`DRAWN` numbers each), the older first. Returns how many; forgets all once none is left at all.
   */
  write(out: Float32Array, from: number, x: number, z: number, half: number): number {
    const k = this.kept
    let n = 0
    let any = false
    for (let i = Math.max(from, this.made - this.room, 0); i < this.made; i++) {
      const left = this.left(i)
      if (left <= 0) continue
      any = true
      const o = (i % this.room) * KEPT
      const reach = half + k[o + 3]!
      if (Math.abs(k[o]! - x) > reach || Math.abs(k[o + 1]! - z) > reach) continue
      const d = n++ * DRAWN
      out[d] = k[o]!
      out[d + 1] = k[o + 1]!
      out[d + 2] = k[o + 3]!
      out[d + 3] = k[o + 4]!
      out[d + 4] = Math.sin(k[o + 2]!)
      out[d + 5] = Math.cos(k[o + 2]!)
      out[d + 6] = k[o + 5]! * left
      out[d + 7] = k[o + 6]!
    }
    if (from === 0 && !any) this.clear()
    return n
  }

  clear(): void {
    this.made = this.fallen = 0
  }
}

/** The square of ground the prints are drawn of: its corner and its side (blocks). */
export interface PrintWindow {
  x: number
  z: number
  span: number
}

/** Its side goes in steps of so many blocks, up to so many times the smallest. */
const STEP = 2
const MOST = 4
/** It follows the camera once that is so many blocks off its middle: each time all of it is drawn anew. */
const SLACK = 1
/** Towards its sides the prints fade over so many blocks (as `ground/snow.ts` does). */
const FADE = 0.5

/**
 * The window for a camera over (x, z) that sees `reach` blocks round it: just as big as holds it, so close up the
 * prints are drawn finer; moved by whole blocks. True if it changed.
 */
export function placeWindow(w: PrintWindow, x: number, z: number, reach: number, least: number): boolean {
  let span = Math.min(least * MOST, Math.max(least, Math.ceil((2 * (reach + SLACK + FADE)) / STEP) * STEP))
  // (a step too big will do: the camera breathing does not make it jump between two sizes)
  if (w.span === span + STEP) span = w.span
  const cx = x - span / 2
  const cz = z - span / 2
  if (span === w.span && Math.abs(cx - w.x) <= SLACK && Math.abs(cz - w.z) <= SLACK) return false
  w.span = span
  w.x = Math.round(cx)
  w.z = Math.round(cz)
  return true
}
