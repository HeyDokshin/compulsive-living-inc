/** What stands between a shot's camera and the two it is of: the clearest side is filmed from. */
import type { Entity, PluginApi } from '@sdk'
import { angleDiff, cheatTo, type Lens, type Shot, type ShotInput } from './shot'

/** A face is about so wide to each side (blocks), so far before the middle of the head, and the mouth is so far under the eyes. */
const ACROSS = 0.22
const AHEAD = 0.28
const MOUTH = 0.1
/** Once the body has turned to the camera, the head turns back to the other by up to so much (radians: `faces`, `headTurn`). */
const HEAD = Math.PI / 12
/** A counter is so high (blocks) where the room does not tell. */
const COUNTER = 1
/** Where it tells, so much is to be seen between a mouth and the edge before it (blocks). */
const SPACE = 0.07
/** The way to the camera is walked in such steps (blocks), from in front of the face; so far out things still loom in the picture. */
const STEP = 0.0625
const FROM = 0.1
const REACH = 7
/** What hides a face over this long a way (blocks) counts for one. */
const WHOLE = 1 / 6
/** What stands beyond the cut is not in the picture, but the camera looks out of it: it counts for so little… */
const BEYOND = 0.12
/** …and something that goes from before the two (a tree, a passer-by) for so much of what stays. */
const THINS = 0.5

/** In a room, what is solid so high over the feet (blocks) is one of its walls: before the camera it goes low (`rooms:kit`),
 * so it hides no face, but its stump is in the picture: it counts for so much of a whole one. */
const WALL = 2.5
const STUMP = 0.08
/** What may lie on a counter is up to so high (blocks), and takes about this much of it. */
const LIES = 0.47
const THINGS = 0.1
/** Someone else is about so far round their middle, and so tall (blocks). */
const AROUND = 0.45
const TALL = 1.6
const RAD = Math.PI / 180

/** How high (blocks over the floor) what stands at the point (x, z) reaches, goods and all, for a room that knows. */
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

/** How the two turn to the camera, and how high their eyes are (`config` of the cutscene). */
export interface Cheats {
  readonly facing: number
  readonly cheat: number
  readonly eyeHeight: number
}

/** How much hides the two faces from a shot (0: nothing): one counts as much as the other. */
export function clearView(api: PluginApi, cheats: Cheats, lens: Lens, tops: () => Tops | undefined = () => undefined) {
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
    const yaw = s.yaw * RAD
    const pitch = s.pitch * RAD
    // where the camera looks from, and how far off it is
    const vx = Math.sin(yaw) * Math.cos(pitch)
    const vz = Math.cos(yaw) * Math.cos(pitch)
    const vy = Math.sin(pitch)
    const off = lens.half / s.zoom / lens.spread
    const indoors = !!api.interiors.current
    const known = tops()
    let score = 0
    for (let ray = 0; ray < 6; ray++) {
      const f = ray < 3 ? a : b
      const other = ray < 3 ? b : a
      const side = ((ray % 3) - 1) * ACROSS
      // (the mouth is in the middle)
      const chin = side ? 0 : MOUTH
      const to = Math.atan2(other.x - f.x, other.z - f.z)
      const body = cheatTo(to, yaw, cheats.facing * RAD, cheats.cheat * RAD)
      const face = body + Math.max(-HEAD, Math.min(HEAD, angleDiff(to / RAD, body / RAD) * RAD))
      const fx = f.x + Math.cos(face) * side + Math.sin(face) * AHEAD
      const fy = f.y + cheats.eyeHeight - chin
      const fz = f.z - Math.sin(face) * side + Math.cos(face) * AHEAD
      let ux = s.x + vx * off - fx
      let uy = s.y + vy * off - fy
      let uz = s.z + vz * off - fz
      const way = Math.hypot(ux, uy, uz)
      ux /= way
      uy /= way
      uz /= way
      // (where the cut is on the way from there)
      const cut = (s.clip - ((fx - s.x) * vx + (fy - s.y) * vy + (fz - s.z) * vz)) / (ux * vx + uy * vy + uz * vz)
      for (let d = FROM; d < REACH; d += STEP) {
        const px = fx + ux * d
        const pz = fz + uz * d
        const x = Math.floor(px)
        const y = fy + uy * d
        const z = Math.floor(pz)
        const wall = indoors && api.world.isSolid(x, Math.floor(f.y + WALL), z)
        // (so far over the counter here, if there is one: it stands on the floor, whoever sits behind it)
        const counter = api.world.isSolid(x, Math.floor(f.y), z)
        const told = counter ? known?.(px, pz) : undefined
        const over = counter ? y - Math.floor(f.y) - (told === undefined ? COUNTER : told + SPACE) : REACH
        const solid = wall || over < 0 || api.world.isSolid(x, Math.floor(y), z)
        // (the lower it goes, the more what may lie there is in the way)
        const low = !solid && told === undefined && over < LIES ? ((LIES - over) / LIES) ** 2 * THINGS : 0
        if (!solid && !low && !stands(x, y, z) && !someone(px, y, pz, a, b)) continue
        score += (wall ? STUMP : solid ? 1 : low || THINS) * (d < cut ? 1 : BEYOND) * (1 - d / REACH) * (STEP / WHOLE)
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

/** How far (in turns of 45°) the two at `a` and `b` are seen from behind more than they should be, once both have turned to a camera at `yaw`. */
export function turnedAway(yaw: number, a: Face, b: Face, facing: number, most: number): number {
  const to = Math.atan2(b.x - a.x, b.z - a.z) / RAD
  const over = (way: number) => Math.max(0, Math.abs(angleDiff(yaw, way)) - most - facing) / 45
  return over(to) + over(to + 180)
}

/** What stands on the counters is looked over in columns so wide (blocks), so far round the two. */
const COLUMN = 0.25
const ROUND = 5
/** The cut keeps so far from what is drawn (a top goes a little past its cell). */
const SPARE = 0.03

/**
 * The cut goes through no counter in the picture: it is moved out past the ones it would slice open, with what stands on them.
 * `floor`: what they stand on.
 */
export function keepWhole(s: Shot, lens: Lens, aspect: number, floor: number, tops: Tops): void {
  const yaw = s.yaw * RAD
  const pitch = s.pitch * RAD
  const sx = Math.sin(yaw)
  const sz = Math.cos(yaw)
  const up = Math.sin(pitch)
  const flat = Math.cos(pitch)
  const half = ((Math.abs(sx) + Math.abs(sz)) * COLUMN) / 2 + SPARE
  const tall = lens.half / s.zoom
  const far = tall / lens.spread
  const low = floor - s.y
  /** The cut goes through this column, and where it does is in the picture. */
  const past = (x: number, z: number, top: number): number => {
    const toward = (x - s.x) * sx + (z - s.z) * sz
    const end = (toward + half) * flat + (low + top) * up
    if ((toward - half) * flat + low * up >= s.clip || end <= s.clip) return s.clip
    const size = tall * (1 - s.clip / far)
    const high = (low + top) * flat - Math.max(toward - half, (s.clip - (low + top) * up) / flat) * up
    const aside = Math.abs((x - s.x) * sz - (z - s.z) * sx) - half
    return high < -size || aside > size * aspect ? s.clip : end
  }
  // (one left whole may bring the cut into the next)
  for (let was = -1; was !== s.clip;) {
    was = s.clip
    for (let cx = Math.floor(s.x) - ROUND; cx <= s.x + ROUND; cx++)
      for (let cz = Math.floor(s.z) - ROUND; cz <= s.z + ROUND; cz++) {
        if ((cx + 0.5 - s.x) * sx + (cz + 0.5 - s.z) * sz < 0 || tops(cx + 0.5, cz + 0.5) === undefined) continue
        for (let x = cx + COLUMN / 2; x < cx + 1; x += COLUMN) for (let z = cz + COLUMN / 2; z < cz + 1; z += COLUMN) s.clip = past(x, z, tops(x, z) ?? 0)
      }
  }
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
