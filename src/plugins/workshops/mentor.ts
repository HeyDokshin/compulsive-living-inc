/**
 * Who teaches in a workshop, and the tool they work at. At the tool both hands are on it and go with it; someone near is
 * looked at, and the work goes on. In a talk they let go of it, step back and turn to whom they talk to. Where they stand
 * and when they walk is the room's (`rooms.ts`).
 */
import type { PluginApi } from '@sdk'
import { makeKeeper } from '@shared/keeper'
import { contact, craftPose, CRAFTS, freshCraft, freshPose, freshSpot, LOOM, POT, stepCraft, withyAt } from './craft'
import type { Settings } from './index'
import type { Trade } from './progress'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
type Point = Readonly<{ x: number; y: number; z: number }>

/** What a mentor does now. */
export interface Doing {
  /** Talks to the player. */
  talking: boolean
  /** The player, when near (or talked to). */
  near: Point | null
  /** Stands at the tool, with nothing else to do. */
  working: boolean
  /** Which way they face when they neither talk nor work (radians). */
  facing: number
}
export interface Mentor {
  readonly obj: Obj
  /** It stands where the mentor does at work, `CRAFTS[…].at` further on, and is turned the way they face there. */
  readonly tool: Obj
  /** Ready to step along the aisle (−1: away from the tool, 1: towards it): the hands are off it, and but for a step back from it they face where they go. */
  ready(dir: number): boolean
  update(dt: number, now: Doing): void
  /** Out of the room, both of them. */
  remove(): void
}

/** Facing the tool to within this (radians), the hands go to it (turned further away they would reach behind the back); facing where one goes, one sets off. */
const FACES = 0.25
/** The eyes are so high over the floor (blocks): what one glances at is measured from the feet up. */
const EYES = 1.2

const around = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export function setMentor(api: PluginApi, trade: Trade, floor: number, cfg: Settings): Mentor {
  const { craft: pace, keeper } = cfg
  const who = makeKeeper(api, { ref: trade.mentor, skin: trade.mentor, rigScale: 1, pace: keeper.pace, nodEvery: keeper.nods, habits: trade.habits })
  const { obj } = who
  const tool = api.render.models.rig(trade.tool)
  obj.position.y = tool.position.y = floor
  const kind = trade.craft
  const craft = freshCraft()
  const pose = freshPose()
  const left = freshSpot()
  const right = freshSpot()
  /** Seconds since the hands began to leave the tool: until they are off it one stands as one stood. */
  let off = Infinity
  /** The face is turned to whoever is near. */
  let looks = false
  const work = { x: 0, y: floor + CRAFTS[kind].workAt - EYES, z: 0 }

  /** Where that hand is to be, from the mentor's own frame at the tool into the room. */
  const place = (side: 1 | -1, spot: typeof left) => {
    contact(kind, pose, side, spot)
    const { x, z, dx, dz } = spot
    const cos = Math.cos(tool.rotation.y)
    const sin = Math.sin(tool.rotation.y)
    const ahead = z - CRAFTS[kind].at
    spot.x = tool.position.x + x * cos + ahead * sin
    spot.y += floor
    spot.z = tool.position.z - x * sin + ahead * cos
    spot.dx = dx * cos + dz * sin
    spot.dz = -dx * sin + dz * cos
  }
  const moveTool = () => {
    const part = tool.getObjectByName('work')
    if (!part) return
    // the tool's parts are placed in its own voxels
    const voxel = 1 / (part.parent?.scale.x ?? 1)
    if (kind === 'throw') {
      part.scale.y = (POT.low + (POT.high - POT.low) * pose.work) / POT.drawn
      part.rotation.y = pose.spin
    } else if (kind === 'weave') {
      part.position.x = pose.slide * LOOM.reach * voxel
      const beam = tool.getObjectByName('beam')
      if (beam) beam.position.z = (LOOM.beam - pose.work * LOOM.beat) * voxel
    } else part.rotation.z = withyAt(pose.work)
  }
  const faces = (yaw: number) => Math.abs(around(yaw - obj.rotation.y)) < FACES
  /** Far enough from the tool to turn about without an arm in it. */
  const clear = () => tool.position.x - obj.position.x > CRAFTS[kind].at + keeper.stepBack - 0.01

  /** The eyes and the head to who is near, also from the side; in a talk they are its scene's to turn. */
  const face = (at: boolean) => {
    const told = !!api.services.find('cutscene:talk')?.with(obj)
    const to = at && !told
    if (to === looks) return
    looks = to
    if (!told) api.services.find('faces:control')?.look(obj, to ? (api.entities.player() ?? null) : null)
  }

  return {
    obj,
    tool,
    ready: (dir) => off >= pace.letGo && (faces((dir * Math.PI) / 2) || (dir < 0 && !clear())),
    update(dt, { talking, near, working, facing }) {
      let want = working ? tool.rotation.y : facing
      if (talking && near) {
        want = Math.atan2(near.x - obj.position.x, near.z - obj.position.z)
        want = api.services.find('cutscene:talk')?.cheat(want) ?? want
      }
      if (working || (off >= pace.letGo && clear())) obj.rotation.y += around(want - obj.rotation.y) * (1 - Math.exp(-dt * keeper.turn))
      const on = working && !talking && faces(tool.rotation.y)
      off = on ? 0 : off + dt
      stepCraft(craft, dt, !on, pace)
      craftPose(kind, craft, pose)
      moveTool()
      const { moves } = who
      if (moves) {
        if (on) {
          place(1, left)
          place(-1, right)
          work.x = tool.position.x
          work.z = tool.position.z
        }
        moves.hands(on ? left : null, on ? right : null)
        api.services.find('characters:pose')?.gaze(obj, near ?? (on ? work : undefined))
      }
      face(!!near && !talking)
      who.update(dt, talking, on)
    },
    remove() {
      who.remove()
      tool.removeFromParent()
    },
  }
}
