import type { Entity } from '../../types'
import type { GiBox } from './irradiance'

/** The boxes of the things that stand in the light's way (houses, rocks), in whole cells. */
export function blockerBoxes(blockers: Iterable<Entity>): GiBox[] {
  const out: GiBox[] = []
  for (const e of blockers) {
    const t = e.transform
    const b = e.blocker
    if (!t || !b) continue
    const w = b.w ?? 1
    const d = b.d ?? 1
    const y = Math.round(t.y)
    out.push({
      x0: Math.floor(t.x - w / 2 + 0.001),
      z0: Math.floor(t.z - d / 2 + 0.001),
      x1: Math.floor(t.x - w / 2 + 0.001) + w,
      z1: Math.floor(t.z - d / 2 + 0.001) + d,
      y0: y,
      y1: y + (b.h ?? 3),
    })
  }
  return out
}
