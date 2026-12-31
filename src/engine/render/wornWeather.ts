import type { Object3D, Vector2 } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { SceneUniforms } from './SceneUniforms'

/**
 * Snow and water on skinned characters, each with their own: they gather under the open sky, go when it stops, and
 * melt in a room. Nothing of it is saved. How they look: `wornShader.ts`; portraits and icons are nobody's here, and dry.
 */
export interface Worn {
  /** Each 0…1. */
  snow: number
  wet: number
}

/** Seconds for all of it to gather or go (`render.characters.wornPace`). */
export type WornPace = EngineConfig['render']['characters']['wornPace']

/** What there is over a character's head. */
export interface WornSky {
  /** How hard it snows and rains (0…1, rain may pass 1). */
  snowing: number
  raining: number
  /** Something solid is above them. */
  covered: boolean
  indoors: boolean
}

/** Fewer flakes than this do not lie: a weather that ends fades out without ever being quite over. */
const FLAKES = 0.03
/** Of the snow that melts in a room, so much stays as water. */
const MELTED = 0.6
/** Blocks from the feet to over the head: nothing lower is a roof. */
const HEAD = 1.9

/** `dt` seconds of that sky. */
export function stepWorn(w: Worn, dt: number, sky: Readonly<WornSky>, pace: WornPace): void {
  const open = !sky.indoors && !sky.covered
  const snowing = open ? Math.min(1, sky.snowing) : 0
  const raining = open ? sky.raining : 0
  if (snowing > FLAKES) w.snow = Math.min(1, w.snow + (dt * snowing) / pace.snowOn)
  else if (w.snow > 0) {
    const left = Math.max(0, w.snow - dt / (sky.indoors ? pace.indoors : pace.snowOff))
    if (sky.indoors) w.wet = Math.min(1, w.wet + (w.snow - left) * MELTED)
    w.snow = left
  }
  // (a drizzle does not soak anyone to the skin: each rain has its own full)
  const full = Math.min(1, raining)
  w.wet = w.wet < full ? Math.min(full, w.wet + (dt * raining) / pace.wetOn) : Math.max(full, w.wet - dt / pace.dry)
}

/** Everyone's, stepped by the EntityRenderer for who is on the island or in the room that is drawn. */
export class WornWeather {
  /** How much of it is drawn (`render.characters.worn`; 0: none). */
  share = 1
  pace: WornPace = { snowOn: 40, snowOff: 15, wetOn: 10, dry: 45, indoors: 6 }
  private readonly sky: WornSky = { snowing: 0, raining: 0, covered: false, indoors: false }
  /** By whose it is, an entity and not its view: that is made anew with other clothes. */
  private readonly each = new WeakMap<object, Worn & { covered: boolean }>()

  constructor(private readonly weather: Pick<SceneUniforms['weather'], 'uDryPlace' | 'uDryTop'>) {}

  /** The sky of this frame. */
  under(outdoors: boolean, snowing: number, raining: number): void {
    this.sky.indoors = !outdoors
    this.sky.snowing = snowing
    this.sky.raining = raining
  }

  /** The character of `e` (an entity, or an object of a room) standing at (x, y, z). `look`: this frame it is seen what is above them (not every one: it takes a column of blocks). */
  step(e: object, view: Object3D, x: number, y: number, z: number, dt: number, world: Pick<VoxelWorld, 'get' | 'height'>, look: boolean): void {
    const shown = view.userData.worn as Vector2 | undefined
    if (!shown) return
    const { sky } = this
    let w = this.each.get(e)
    const first = !w
    if (!w) this.each.set(e, (w = { snow: 0, wet: 0, covered: false }))
    if ((look || first) && !sky.indoors && (sky.snowing > 0 || sky.raining > 0)) w.covered = this.covered(world, x, y, z)
    sky.covered = w.covered
    stepWorn(w, dt, sky, this.pace)
    shown.set(w.snow * this.share, w.wet * this.share)
  }

  private covered(world: Pick<VoxelWorld, 'get' | 'height'>, x: number, y: number, z: number): boolean {
    const { x: x0, y: z0, z: x1, w: z1 } = this.weather.uDryPlace.value
    if (y < this.weather.uDryTop.value && x > x0 && x < x1 && z > z0 && z < z1) return true
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    for (let cy = Math.floor(y + HEAD); cy < world.height; cy++) if (world.get(cx, cy, cz)) return true
    return false
  }
}
