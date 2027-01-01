/** Who keeps a room, a thing of the room itself: a character that the room places. */
import type { PluginApi } from '../engine/plugins/PluginApi'
import type { Habits } from './idle'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
type Moves = NonNullable<ReturnType<PluginApi['render']['models']['skinned']>>

export interface Keeper {
  obj: Obj
  /** What it plays now (another when the graphics change: ask every frame), for what else its room asks of it. */
  readonly moves: Moves
  /**
   * Walks as far as it was moved since last time, nods now and then while talking and finds something to do while not,
   * unless it is `busy` with something of its own. Glad when a talk begins: whoever has a tail wags it. What everyone does
   * is everyone's (`characters:pose`), and the engine draws it as it draws who is no thing of a room (`views.place`).
   */
  update(dt: number, talking: boolean, busy?: boolean): void
  remove(): void
}

export interface KeeperLook {
  /** The character's model. */
  ref: string
  /** Walking pace (blocks/s) the walk is made for. */
  pace: number
  /** Seconds between nods while talking. */
  nodEvery: number
  /** What they do more or less than others with nothing to do. */
  habits?: Habits
}

/** Moved further than this in a frame (blocks), the keeper was put there. */
const PUT = 0.6
/** The round shadow under it, as under everybody: how dark, and how wide if its model does not say (blocks). */
const SHADE = 0.3
const WIDE = 0.34

export function makeKeeper(api: PluginApi, look: KeeperLook): Keeper {
  const obj = api.render.models.character(look.ref)
  const now = () => api.render.models.skinned(obj)!
  const leave = api.render.views.place(obj, { radius: api.render.models.breadth({ shape: 'skinned', ref: look.ref })?.side ?? WIDE, opacity: SHADE })
  const pose = api.services.find('characters:pose')
  pose?.habits(obj, look.habits ?? null)
  let x = NaN
  let z = NaN
  let pace = 0
  let nodIn = 0
  /** The player was in a talk with it last time. */
  let met = false
  return {
    obj,
    get moves() {
      return now()
    },
    update(dt, talking, busy = false) {
      const far = Math.hypot(obj.position.x - x, obj.position.z - z)
      x = obj.position.x
      z = obj.position.z
      const speed = dt > 0 && far < PUT ? far / dt : 0
      pace += (speed - pace) * Math.min(1, dt * 12)
      const moves = now()
      const going = pace > 0.05
      moves.gait(going ? pace / look.pace : 0, going ? pace : undefined)
      pose?.placed(obj, moves, !going && !talking && !busy, dt)
      // (`talking` may stop with every line; the talk goes on)
      const meets = api.services.find('cutscene:talk')?.with(obj) ?? talking
      if (meets && !met) moves.glad(1)
      met = meets
      if (!talking) nodIn = 0
      else if ((nodIn -= dt) <= 0) {
        nodIn = look.nodEvery * (0.7 + Math.random() * 0.6)
        moves.once('nod')
      }
    },
    remove: leave,
  }
}
