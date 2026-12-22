import type { Hooks } from '../events/Hooks'
import type { GameHooks } from '../types'
import type { Cell } from './path'
import { NO_GROUND } from './siteRules'
import { searchPath } from './land/search'
import { Walking, type Box, type WalkGround, type WalkRules } from './land/walk'
import type { WorldService } from './WorldService'

export interface PathSpec {
  /** How high one steps up and how deep down (blocks; 1 by default). */
  step?: number
  drop?: number
  /** The cell to come to… */
  to: Cell
  /** …or any that will do (`to` then says which way to look first). */
  goal?: (x: number, z: number) => boolean
  /** Over ladders and the like too (`movement:link`). */
  links?: boolean
  /** Turn cells down besides. */
  avoid?: (x: number, z: number) => boolean
  /** Where no way leads: the way to the reachable cell nearest to `to`. */
  nearest?: boolean
  /** Cells looked at before giving up. */
  maxNodes?: number
}

/** The ground of the world being played, for whoever walks on it. */
export class WalkService implements WalkGround {
  private readonly at = { x: 0, y: 0, z: 0 }
  private readonly simple: Walking

  constructor(
    private world: WorldService,
    private hooks: Hooks<GameHooks>,
    private blockers: { partAt(x: number, y: number, z: number): Readonly<Box> | null },
  ) {
    this.simple = new Walking(this, { radius: 0.3, step: 1, drop: 1 })
  }

  top(x: number, z: number): number {
    const y = this.world.surfaceY(x, z)
    return y <= 0 || this.world.isLiquid(x, y, z) || this.world.isLiquid(x, y - 1, z) ? NO_GROUND : y
  }

  thing(x: number, z: number, y: number): number {
    const c = this.at
    c.x = x
    c.z = z
    c.y = y
    if (!this.hooks.run('movement:blocked', false, c)) {
      c.y = y + 1
      if (!this.hooks.run('movement:blocked', false, c)) return -1
    }
    c.y = y
    return this.hooks.run('movement:round', 0, c)
  }

  part(x: number, z: number, y: number): Readonly<Box> | null {
    return this.blockers.partAt(x, y, z)
  }

  /** A walker of these measures. */
  walker(rules: WalkRules): Walking {
    return new Walking(this, rules)
  }

  /** The height one stands at in a cell; `null` in water, or where something stands. */
  stand(x: number, z: number): number | null {
    const y = this.simple.stand(x, z)
    return y === NO_GROUND ? null : y
  }

  floorAt(x: number, z: number): number {
    const y = this.simple.floorAt(x, z)
    return y === NO_GROUND ? this.world.surfaceY(x, z) : y
  }

  /** Surface near the animated foot, including the rounded edge the body walk already uses. */
  footFloor(x: number, z: number, base: number, reach: number): number | undefined {
    const y = this.simple.floorAt(x, z)
    return y !== NO_GROUND && Math.abs(y - base) <= reach ? y : undefined
  }

  /** The way from a cell (left out) to the first that will do; null — none. */
  path(from: Cell, spec: PathSpec): Cell[] | null {
    const { to, goal, avoid } = spec
    const link = { ax: 0, az: 0, bx: 0, bz: 0 }
    return searchPath(from, {
      step: spec.step ?? 1,
      drop: spec.drop ?? 1,
      stand: avoid ? (x, z) => (avoid(x, z) ? NO_GROUND : this.simple.stand(x, z)) : (x, z) => this.simple.stand(x, z),
      link: spec.links
        ? (ax, az, bx, bz) => {
            link.ax = ax
            link.az = az
            link.bx = bx
            link.bz = bz
            return this.hooks.run('movement:link', false, link)
          }
        : undefined,
      from: this.world.surfaceY(from.x, from.z),
      isGoal: goal ?? ((x, z) => x === to.x && z === to.z),
      target: to,
      nearest: spec.nearest,
      maxNodes: spec.maxNodes,
    })
  }
}
