/** Where the lighthouse stands: the cape it is put on, the plot it takes there, how near one is to its walls. */
import { z, type Entity, type PluginApi } from '@sdk'
import type { Cell } from './defs'

/** Settings of the lighthouse's place. */
export const Site = z
  .object({
    /** The plot it stands on (cells square), the biggest of these its cape has room for: the ruin with its annex
     * and the stones about it is 7.7 × 7.1 blocks, the restored tower 4.1 × 4.4 (its door is 120 % of the player:
     * docs/20-visual-rules.md, «Масштаб»; the ruin is as high as the tower, and is not entered). */
    plots: z
      .object({
        ruin: z.array(z.number().int().min(1).max(12)).min(1).default([8, 5, 3]),
        tower: z.array(z.number().int().min(1).max(12)).min(1).default([5, 3]),
      })
      .prefault({}),
    /** How high it is to what flies over it (blocks), and its round shade (per cell of its plot's side). */
    height: z.number().int().min(2).max(14).default(9).meta({ step: 1 }),
    shade: z.number().min(0.1).max(1.5).default(0.6).meta({ step: 0.05 }),
  })
  .prefault({})

/** A square plot of `n` cells whose middle cell is (x, z). */
export const plotAt = (x: number, z: number, n: number) => ({
  x: x - Math.floor(n / 2),
  z: z - Math.floor(n / 2),
  w: n,
  d: n,
  front: 1,
  ground: ['#core:ground'],
})

/** So near the middle of the island (cells) one is in the village. */
const INLAND = 14
/** Cells of shore behind the lighthouse one may not get to. */
const SPARE = 5

export function lighthouseSite(
  api: PluginApi,
  plots: { ruin: readonly number[]; tower: readonly number[] },
  on: {
    /** The island's capes, best first. */
    capes: () => Iterable<{ x: number; z: number }>
    /** The tower stands again (it takes less room than the ruin). */
    restored: () => boolean
    towers: Iterable<Entity & { transform: NonNullable<Entity['transform']> }>
  },
) {
  type Plot = ReturnType<typeof plotAt>
  const within = (plot: Plot) => (x: number, z: number) => x >= plot.x && x < plot.x + plot.w && z >= plot.z && z < plot.z + plot.d
  const doorOf = (plot: Plot) => ({ x: plot.x + Math.floor(plot.w / 2), z: plot.z + plot.d })
  /** A cape can be so narrow that the walls would stand right across it: its door must still be walked to. */
  const doorOpen = (plot: Plot) => {
    const [cx, cz] = [api.placement.sizeX / 2, api.placement.sizeZ / 2]
    return (
      api.walk.path(doorOf(plot), {
        to: { x: Math.floor(cx), z: Math.floor(cz) },
        goal: (x, z) => Math.hypot(x - cx, z - cz) < INLAND,
        avoid: within(plot),
        links: true,
      }) !== null
    )
  }
  /** …and so must the point of the cape behind it, all but a few cells of it: signs and shells are there. */
  const pointOpen = (plot: Plot) => {
    const to = doorOf(plot)
    let before: number | null = null
    // round the walls: every stretch of ground beside them leads to the door
    for (let k = 0; k < 4 * (plot.w + 1); k++) {
      const [side, n] = [Math.floor(k / (plot.w + 1)), k % (plot.w + 1)]
      const [far, x0, z0] = [plot.w, plot.x - 1, plot.z - 1]
      const x = [x0 + n, x0 + far + 1, x0 + far + 1 - n, x0][side]!
      const z = [z0, z0 + n, z0 + far + 1, z0 + far + 1 - n][side]!
      const y = api.walk.stand(x, z)
      const starts = y !== null && (before === null || Math.abs(y - before) > 1)
      before = y
      if (!starts) continue
      let seen = 0
      const goal = (a: number, b: number) => (seen++, a === to.x && b === to.z)
      if (!api.walk.path({ x, z }, { to, goal, avoid: within(plot), links: true }) && seen > SPARE && (x !== to.x || z !== to.z)) return false
    }
    return true
  }
  const siteLighthouse = (): Cell | null => {
    // the best cape with room for the whole ruin; on an island without one, the best with room for less of it
    for (const open of [(plot: Plot) => pointOpen(plot) && doorOpen(plot), doorOpen])
      for (const n of plots.ruin) {
        const cell = api.placement.relax<Cell>((fits) => {
          for (const p of on.capes()) {
            const plot = plotAt(p.x, p.z, n)
            const y = fits(plot.x, plot.z, plot)
            if (y !== null && open(plot)) return { x: p.x, y, z: p.z }
          }
          return null
        })
        if (cell) return cell
      }
    return null
  }
  /**
   * The biggest of the plots its model wants that the ground round the site is free for (the smallest, if none is).
   * `stood`: the size it has had till now, which needs no asking: whoever stands at its walls is not in its way.
   */
  const plotOf = (c: Cell, stood?: number) => {
    const sizes = on.restored() ? plots.tower : plots.ruin
    // size first: a big plot with a rule let go (the sea is near on a cape) before a smaller one
    for (const size of sizes) {
      const plot = plotAt(c.x, c.z, size)
      if (size === stood) return plot
      if (api.placement.relax((fits) => fits(plot.x, plot.z, plot)) !== null) return plot
    }
    return plotAt(c.x, c.z, Math.min(...sizes))
  }
  /** How far a point is from the lighthouse's walls (blocks; Infinity with no lighthouse). */
  const fromWalls = (x: number, z: number): number => {
    let best = Infinity
    for (const e of on.towers) {
      const dx = Math.max(0, Math.abs(x - e.transform.x) - (e.blocker?.w ?? 1) / 2)
      const dz = Math.max(0, Math.abs(z - e.transform.z) - (e.blocker?.d ?? 1) / 2)
      best = Math.min(best, Math.hypot(dx, dz))
    }
    return best
  }
  return { siteLighthouse, plotOf, fromWalls }
}
