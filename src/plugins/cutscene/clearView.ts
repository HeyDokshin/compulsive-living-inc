/** What stands between a shot's camera and the two it is of: the clearest side is filmed from. */
import type { Entity, PluginApi } from '@sdk'
import { angleDiff, type Shot, type ShotInput } from './shot'

/** Seen from here, a head is about so wide to each side (blocks), its face is so far before the middle of it, and the mouth is so far under the eyes. */
const ACROSS = 0.38
const AHEAD = 0.28
const MOUTH = 0.17
/** A counter is so high (blocks) where the room does not tell. */
const COUNTER = 1.08
/** The way to the camera is walked in such steps (blocks), from in front of the face; so far out things still loom in the picture. */
const STEP = 0.125
const FROM = 0.375
const REACH = 7
/** What hides a face over this long a way (blocks) counts for one. */
const WHOLE = 0.25
/** What stands beyond the cut is not in the picture, but the camera looks out of it: it counts for so little… */
const BEYOND = 0.12
/** …and something that goes from before the two (a tree, a passer-by) for so much of what stays. */
const THINS = 0.5

/** In a room, what is solid so high over the feet (blocks) is one of its walls: before the camera it goes low (`rooms:kit`),
 * so it hides no face, but its stump is in the picture: it counts for so much of a whole one. */
const WALL = 2.5
const STUMP = 0.08
/** What lies on a counter is up to so high (blocks), and takes about this much of it. */
const LIES = 0.47
const THINGS = 0.29
/** Someone else is about so far round their middle, and so tall (blocks). */
const AROUND = 0.45
const TALL = 1.6

/** How high (blocks over the floor) the counter at (x, z) is, with the goods that stand all along it, for a room that knows. */
export type Tops = (x: number, z: number) => number | undefined

type Face = { readonly x: number; readonly y: number; readonly z: number }

/** Something standing at (x, z) reaches height y — a tree's crown spreads over the cells around it too. */
export function standing(api: PluginApi): (x: number, y: number, z: number) => boolean {
  const tall = (b: Entity | undefined, y: number, ground: number) => !!b && !b.villager && !b.player && y < ground + (b.blocker?.h ?? 3)
  return (x: number, y: number, z: number): boolean => {
    const { world } = api
    const ground = world.surfaceY(x, z)
    if (tall(world.blockerAt(x, z), y, ground)) return true
    if (y < ground + 1.2) return false
    return (
      tall(world.blockerAt(x + 1, z), y, ground) ||
      tall(world.blockerAt(x - 1, z), y, ground) ||
      tall(world.blockerAt(x, z + 1), y, ground) ||
      tall(world.blockerAt(x, z - 1), y, ground)
    )
  }
}

/** How much hides the two faces from a shot (0: nothing): `a` counts twice, it is who talks to the player. */
export function clearView(api: PluginApi, eyes: () => number, tops: () => Tops | undefined = () => undefined) {
  const people = api.entities.query('biped', 'transform')
  const stands = standing(api)
  /** Someone other than the two is there. */
  const someone = (x: number, y: number, z: number, a: Face, b: Face): boolean => {
    for (const { transform: t } of people) {
      if (y < t.y || y > t.y + TALL || Math.hypot(t.x - x, t.z - z) > AROUND) continue
      if (Math.hypot(t.x - a.x, t.z - a.z) > AROUND && Math.hypot(t.x - b.x, t.z - b.z) > AROUND) return true
    }
    return false
  }
  return (s: Shot, a: Face, b: Face): number => {
    const yaw = (s.yaw * Math.PI) / 180
    const pitch = (s.pitch * Math.PI) / 180
    const ux = Math.sin(yaw) * Math.cos(pitch)
    const uz = Math.cos(yaw) * Math.cos(pitch)
    const uy = Math.sin(pitch)
    const indoors = !!api.interiors.current
    const known = tops()
    let score = 0
    for (let ray = 0; ray < 6; ray++) {
      const f = ray < 3 ? a : b
      const side = ((ray % 3) - 1) * ACROSS
      // (the mouth is in the middle)
      const chin = side ? 0 : MOUTH
      const fx = f.x + Math.cos(yaw) * side
      const fz = f.z - Math.sin(yaw) * side
      // (where the cut is on the way from this face)
      const cut = s.clip - ((f.x - s.x) * Math.sin(yaw) + (f.z - s.z) * Math.cos(yaw))
      for (let d = FROM; d < REACH; d += STEP) {
        const x = Math.floor(fx + ux * d)
        const y = f.y + eyes() + uy * (d - AHEAD)
        const z = Math.floor(fz + uz * d)
        const wall = indoors && api.world.isSolid(x, Math.floor(f.y + WALL), z)
        // (so far over the counter here, if there is one: it stands on the floor, whoever sits behind it)
        const over = api.world.isSolid(x, Math.floor(f.y), z) ? y - Math.floor(f.y) - (known?.(x, z) ?? COUNTER) : REACH
        const solid = wall || over < chin || api.world.isSolid(x, Math.floor(y), z)
        // (the lower it goes, the more what lies there is in the way)
        const low = !solid && over < LIES ? ((LIES - over) / LIES) ** 2 * THINGS : 0
        if (!solid && !low && !stands(x, y, z) && !someone(fx + ux * d, y, fz + uz * d, a, b)) continue
        score += (wall ? STUMP : solid ? 1 : low || THINS) * (d < cut ? 1 : BEYOND) * (1 - d / REACH) * (ray < 3 ? 2 : 1) * (STEP / WHOLE)
      }
    }
    return score
  }
}

/** Where the camera may go for a clearer view (degrees), and what keeps it where it is. */
export interface Ways {
  /** Round the two, from square on. */
  readonly sides: readonly number[]
  /** So much must be in the way before it goes to the far side or this far round (45°)… */
  readonly aside: number
  /** …or up (10°). */
  readonly steeper: number
}

/** One who stays behind a desk is not filmed from behind: every degree counts that a shot is further than `most` round from where they look. */
export const fromBehind = (yaw: number, front: number, most: number): number => Math.max(0, Math.abs(angleDiff(yaw, front)) - most)

/**
 * Of the two sides, the turns from each and the `rises` (degrees more from above, over what stands on every side), set
 * `input` to the clearest; straight from the near side when all are as clear.
 */
export function clearest(
  input: ShotInput,
  { sides, aside, steeper }: Ways,
  rises: readonly number[],
  shot: (i: ShotInput) => Shot,
  hidden: (s: Shot) => number,
): void {
  let least = Infinity
  let [flip, turn, up] = [false, 0, 0]
  for (const rise of rises)
    for (const far of [false, true])
      for (const degrees of sides) {
        input.flip = far
        input.turn = degrees
        input.rise = rise
        const cost = hidden(shot(input)) + (Math.abs(degrees) / 45 + Number(far)) * aside + (rise / 10) * steeper
        if (cost < least) [least, flip, turn, up] = [cost, far, degrees, rise]
      }
  input.flip = flip
  input.turn = turn
  input.rise = up
}

/** The side `clearest` took is kept while they step up: told by where it is, or a nearly even choice would go over to the other. */
export function keepSide(input: ShotInput, shot: (i: ShotInput) => Shot): void {
  input.viewYaw = shot(input).yaw - input.turn
  input.flip = false
}
