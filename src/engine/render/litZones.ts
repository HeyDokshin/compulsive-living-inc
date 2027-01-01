/**
 * Windows of their own: by default every window and lamp is as lit as the hour asks (`uGlow`), but a
 * house may be dimmed (nobody in, everybody asleep). The dimmed ones are kept as a short list of
 * places — where the house stands, how far it reaches, how lit it is (0…1 of the hour's light) — which
 * the glow shader reads by the origin of what it draws, and the lamps on the house follow.
 * No more than `LIT_ZONES` at a time: the rest stay lit.
 */
export const LIT_ZONES = 12
/** A house's own light reaches this far past its walls (blocks): the lamp by the door, the shutters. */
export const LIT_MARGIN = 0.75

/** What stands somewhere (an entity). */
interface Stands {
  transform?: { x: number; z: number }
}

interface Lit {
  /** How lit now, how lit it is to be (null: forget it once lit again), how far from its middle it reaches (blocks). */
  k: number
  to: number | null
  r: number
}

/** How lit the windows are at (x, z): the share of the hour's light (1 where nothing is dimmed). */
export function litAt(data: ArrayLike<number>, count: number, x: number, z: number): number {
  let k = 1
  for (let i = 0; i < count; i++) {
    const o = i * 4
    const dx = x - data[o]!
    const dz = z - data[o + 1]!
    const r = data[o + 2]!
    if (dx * dx + dz * dz < r * r) k = Math.min(k, data[o + 3]!)
  }
  return k
}

export class LitZones {
  /** x, z, reach, light — per dimmed house. */
  readonly data = new Float32Array(LIT_ZONES * 4)
  count = 0
  private readonly all = new Map<Stands, Lit>()

  /** Dim what stands there to `k` (0…1) or light it again (1, or null when it is gone); `reach`: blocks from its middle. */
  set(e: Stands, k: number | null, reach: number): void {
    const was = this.all.get(e)
    if (was) {
      was.to = k
      was.r = reach
    } else if (k !== null && k < 1) this.all.set(e, { k: 1, to: k, r: reach })
  }

  /** How lit it is now (1 unless dimmed). */
  of(e: Stands): number {
    return this.all.get(e)?.k ?? 1
  }

  /** A frame on: lights go up and down over `seconds`; the list is filled for the shader. */
  update(dt: number, seconds: number): void {
    const step = dt / Math.max(1e-3, seconds)
    let n = 0
    for (const [e, l] of this.all) {
      const t = e.transform
      if (l.to === null || !t) {
        this.all.delete(e)
        continue
      }
      l.k = l.k < l.to ? Math.min(l.to, l.k + step) : Math.max(l.to, l.k - step)
      if (l.k >= 1 && l.to >= 1) {
        this.all.delete(e)
        continue
      }
      if (n >= LIT_ZONES) continue
      const o = n++ * 4
      this.data[o] = t.x
      this.data[o + 1] = t.z
      this.data[o + 2] = l.r
      this.data[o + 3] = l.k
    }
    this.count = n
  }
}

/** The same for a shader: `litAt(xz)` of the origin of what is drawn (as nodes: nodes/litZones.ts). */
export const LIT_GLSL = /* glsl */ `
uniform vec4 uLitZone[${LIT_ZONES}];
uniform int uLitZones;
float litAt(vec2 xz) {
  float k = 1.0;
  for (int i = 0; i < ${LIT_ZONES}; i++) {
    if (i >= uLitZones) break;
    vec2 d = xz - uLitZone[i].xy;
    if (dot(d, d) < uLitZone[i].z * uLitZone[i].z) k = min(k, uLitZone[i].w);
  }
  return k;
}
`
