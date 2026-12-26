import type { Box } from '../../../src/plugins/museum/forms'
import { apart, type Settled, type Tenant } from '../../../src/plugins/museum/lanes'
import { swim, type Swimmer } from '../../../src/plugins/museum/swim'

/** The three tanks of the fish hall as they are, and who lives there: long, high, wide. */
export const HALL: Record<string, { box: Box; fish: Array<[number, number, number]> }> = {
  sea: {
    box: { x0: 21.03, y0: 9.6, z0: 57.03, x1: 35.97, y1: 11.73, z1: 58.97 },
    // prettier-ignore
    fish: [[0.8, 0.31, 0.2], [0.6, 0.36, 0.4], [0.6, 0.07, 0.38], [1, 1.35, 0.45], [0.6, 0.19, 0.12], [0.46, 0.22, 0.12], [0.6, 0.38, 0.47], [1.35, 0.48, 0.34], [0.6, 0.42, 0.68], [0.46, 0.15, 0.08], [0.8, 0.28, 0.21], [1.35, 0.55, 0.55], [1.05, 0.08, 0.66], [0.36, 0.19, 0.12], [0.6, 0.07, 0.19], [0.13, 0.36, 0.05], [0.6, 0.18, 0.36], [0.6, 0.09, 0.07], [0.8, 0.66, 0.17]],
  },
  pond: {
    box: { x0: 21.03, y0: 9.63, z0: 60.03, x1: 22.97, y1: 11.17, z1: 66.97 },
    // prettier-ignore
    fish: [[0.8, 0.34, 0.24], [0.36, 0.11, 0.1], [1.05, 0.26, 0.65], [0.46, 0.29, 0.13], [0.36, 0.21, 0.11], [1.05, 0.37, 0.28], [0.46, 0.08, 0.07], [1.05, 0.24, 0.24], [0.6, 0.25, 0.17], [0.8, 0.3, 0.24], [0.46, 0.19, 0.1]],
  },
  river: {
    box: { x0: 25.03, y0: 9.56, z0: 64.03, x1: 33.97, y1: 10.66, z1: 65.97 },
    // prettier-ignore
    fish: [[0.46, 0.23, 0.12], [0.8, 0.26, 0.21], [0.46, 0.21, 0.12], [1.05, 0.19, 0.15], [0.46, 0.19, 0.1], [0.6, 0.04, 0.03], [0.36, 0.16, 0.09], [1.35, 0.35, 0.26], [1.05, 0.26, 0.18], [1.05, 0.35, 0.27], [0.36, 0.16, 0.07], [0.8, 0.41, 0.19], [0.6, 0.2, 0.15], [0.8, 0.07, 0.1], [1.35, 0.27, 0.33], [0.36, 0.1, 0.08], [0.6, 0.22, 0.15], [0.6, 0.2, 0.16], [0.6, 0.26, 0.14], [0.8, 0.27, 0.18], [0.8, 0.2, 0.22], [0.36, 0.12, 0.09]],
  },
}
const GOLDEN = 0.618034

/** As the hall asks for them: each by its own cells, every other one round the other way. */
export const tenants = (tank: string, missing: (i: number) => boolean): Tenant[] => {
  const { box, fish } = HALL[tank]!
  const alongX = box.x1 - box.x0 > box.z1 - box.z0
  const [from, cells] = alongX ? [box.x0, Math.round(box.x1 - box.x0)] : [box.z0, Math.round(box.z1 - box.z0)]
  return fish.map(([long, high, wide], n) => {
    const u = from + (n % cells) + 0.5
    const v = (alongX ? box.z0 : box.x0) + 0.5 + (n < cells ? 0 : 1)
    return {
      size: { long, high, wide },
      still: missing(n),
      wish: {
        x: alongX ? u : v,
        z: alongX ? v : u,
        roam: 2,
        level: (n * GOLDEN + 0.35) % 1,
        pace: 0.3 * (0.8 + 0.4 * ((n * 0.37) % 1)) * (n % 2 ? 1 : -1),
        phase: (n * 2.4) % 6.28,
      },
    }
  })
}

/** How often two of them are in one another, or one of them out of its water. */
export function touches(all: readonly Tenant[], settled: readonly Settled[], box: Box): number {
  const sizes = all.map(({ size }, i) => ({ long: size.long * settled[i]!.share, high: size.high * settled[i]!.share, wide: size.wide * settled[i]!.share }))
  const fish: Swimmer[] = all.map(() => ({ at: 0, beat: 0, x: 0, y: 0, z: 0, yaw: 0, bend: 0 }))
  const spots = all.map(() => ({ x: 0, z: 0, c: 1, s: 0 }))
  let touched = 0
  // (ten minutes, and after an evening of it)
  for (const start of [0, 9000])
    for (let time = start; time < start + 600; time += 0.21) {
      fish.forEach((s, i) => {
        swim(s, settled[i]!.lane, sizes[i]!.long, 0.21, time)
        Object.assign(spots[i]!, { x: s.x, z: s.z, c: Math.cos(s.yaw), s: -Math.sin(s.yaw) })
      })
      for (let i = 0; i < fish.length; i++) {
        const [a, sa] = [fish[i]!, sizes[i]!]
        if (a.y < box.y0 || a.y + sa.high > box.y1) touched++
        for (let k = 0; k < i; k++) {
          const [b, sb] = [fish[k]!, sizes[k]!]
          if (a.y > b.y + sb.high || b.y > a.y + sa.high) continue
          if (apart(spots[i]!, spots[k]!, sa.long / 2, sb.long / 2) < (sa.wide + sb.wide) / 2) touched++
        }
      }
    }
  return touched
}
