/**
 * Lamps that shine this frame, and which of them get a real light. Plugins tell the renderer about
 * every lamp that is on (`api.render.lamp`), frame by frame; the quality level says how many real
 * point lights there are (`render.lamps.lights`), and they go to the lamps that matter most where the
 * camera looks: bright ones, near. The rest keep only their glow.
 *
 * Pure (no three.js), no allocation per frame: slots are reused and grow only when more lamps shine
 * than ever before. Tested in Vitest.
 */

/** Numbers per lamp: x, y, z, r, g, b, intensity, reach. */
export const LAMP_STRIDE = 8

export class LampList {
  data = new Float32Array(16 * LAMP_STRIDE)
  count = 0

  /** Forget last frame's lamps. */
  clear(): void {
    this.count = 0
  }

  add(x: number, y: number, z: number, r: number, g: number, b: number, intensity: number, reach: number): void {
    if (intensity <= 0 || reach <= 0) return
    if ((this.count + 1) * LAMP_STRIDE > this.data.length) {
      const grown = new Float32Array(this.data.length * 2)
      grown.set(this.data)
      this.data = grown
    }
    const o = this.count * LAMP_STRIDE
    const d = this.data
    d[o] = x
    d[o + 1] = y
    d[o + 2] = z
    d[o + 3] = r
    d[o + 4] = g
    d[o + 5] = b
    d[o + 6] = intensity
    d[o + 7] = reach
    this.count++
  }

  /** How much a lamp matters seen from (cx, cy, cz): brighter and nearer first; one far beyond its reach hardly. */
  score(i: number, cx: number, cy: number, cz: number): number {
    const d = this.data
    const o = i * LAMP_STRIDE
    const dx = d[o]! - cx
    const dy = d[o + 1]! - cy
    const dz = d[o + 2]! - cz
    const reach = d[o + 7]!
    return (d[o + 6]! * reach * reach) / (reach * reach + dx * dx + dy * dy + dz * dz)
  }

  /**
   * The `n` lamps that matter most from (cx, cy, cz), best first, into `out` (indices); returns how
   * many there are (≤ n). Ties keep the order lamps were added in.
   */
  choose(cx: number, cy: number, cz: number, n: number, out: Int32Array, scores: Float32Array): number {
    let k = 0
    const max = Math.min(n, out.length, scores.length)
    for (let i = 0; i < this.count; i++) {
      const s = this.score(i, cx, cy, cz)
      // insertion into the short sorted list
      let at = k
      while (at > 0 && scores[at - 1]! < s) at--
      if (at >= max) continue
      for (let j = Math.min(k, max - 1); j > at; j--) {
        out[j] = out[j - 1]!
        scores[j] = scores[j - 1]!
      }
      out[at] = i
      scores[at] = s
      if (k < max) k++
    }
    return k
  }
}
