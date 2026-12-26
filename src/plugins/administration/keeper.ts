/**
 * Капа at her desk. She is one of the people of the story (`visitors:people`): put into her armchair while the player is
 * in the room, gone from it when they leave, so there is never a second one. Whoever else needs her — a scene, a
 * lesson that keeps her outside — has her; then the armchair is empty, and she is back in it as soon as she is free.
 */
import type { Entity, PluginApi } from '@sdk'
import type { HallConfig } from './config'
import type { Spot } from './layout'

export const KAPA = 'kapa'

export interface Keeper {
  /** Капа in her armchair, or null while she is wanted elsewhere. */
  readonly sitting: Entity | null
  /** Someone came in: she will look up and wave. */
  greet(): void
  /** Each frame while the room is shown. */
  update(dt: number, seat: Spot, floor: number, visitor: Readonly<{ x: number; y: number; z: number }>): void
  /** The room is left. */
  leave(): void
}

/** The short way round (radians, −π…π). */
const around = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** How far she turns to someone there: their way, but no further than her chair goes (radians). */
export const turnTo = (seat: Spot, to: { x: number; z: number }, most: number): number =>
  seat.rotY + Math.max(-most, Math.min(most, around(Math.atan2(to.x - seat.x, to.z - seat.z) - seat.rotY)))

export function keepSeat(api: PluginApi, cfg: HallConfig): Keeper {
  const people = () => api.services.find('visitors:people') ?? null
  const pose = () => api.services.find('characters:pose') ?? null
  let mine: Entity | null = null
  let yaw = 0
  /** Seconds since someone came in (∞: long ago), and those she still gives to whoever moved near her. */
  let since = Infinity
  let heed = 0
  let doing = ''
  let lastX = 0
  let lastZ = 0
  const act = (e: Entity, what: 'seated' | 'seatedWaveL' | 'writing') => {
    if (doing !== what) pose()?.set(e, (doing = what))
  }
  const sit = (seat: Spot, floor: number): Entity | null => {
    const v = people()
    if (!v) return null
    const about = v.get(KAPA)
    if (about && about === mine) return mine
    mine = null
    if (v.busy(KAPA)) return null
    // (about on the island with nothing to do: she is here before you)
    mine = v.put(KAPA, { x: seat.x, y: floor + cfg.seat - cfg.hips, z: seat.z, rotY: seat.rotY }) ?? null
    doing = ''
    yaw = seat.rotY
    return mine
  }
  return {
    get sitting() {
      return mine && people()?.get(KAPA) === mine ? mine : null
    },
    greet() {
      since = 0
      heed = 0
    },
    update(dt, seat, floor, visitor) {
      const e = sit(seat, floor)
      if (!e?.transform) return
      const talk = api.services.find('cutscene:talk')
      const talking = !!talk?.active
      if (!api.interiors.changing) since += dt
      const moved = Math.abs(visitor.x - lastX) + Math.abs(visitor.z - lastZ) > 1e-3
      lastX = visitor.x
      lastZ = visitor.z
      const near = Math.hypot(visitor.x - seat.x, visitor.z - seat.z) < cfg.near
      heed = talking || (near && moved) ? cfg.attention : Math.max(0, heed - dt)
      const waving = since >= cfg.notice && since < cfg.notice + cfg.wave && !talking
      const looking = talking || waving || heed > 0
      act(e, waving ? 'seatedWaveL' : looking ? 'seated' : 'writing')
      pose()?.gaze(e, looking ? visitor : null)
      // (a talk turns people about whole: she stays in her chair, which goes so far)
      const most = (cfg.turn * Math.PI) / 180
      let want = looking ? turnTo(seat, visitor, most) : seat.rotY
      if (talking && talk) want = seat.rotY + Math.max(-most, Math.min(most, around(talk.cheat(want) - seat.rotY)))
      yaw += around(want - yaw) * (1 - Math.exp(-cfg.turnSpeed * dt))
      e.transform.rotY = yaw
      e.transform.x = seat.x
      e.transform.z = seat.z
      e.transform.y = floor + cfg.seat - cfg.hips
    },
    leave() {
      if (mine && people()?.get(KAPA) === mine) people()!.dismiss(KAPA)
      mine = null
      since = Infinity
    },
  }
}
