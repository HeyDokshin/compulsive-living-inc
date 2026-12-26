/** The rescue service of the full map: a player who is stuck or lost is brought home. */
import type { Entity, PluginApi } from '@sdk'
import { HOME, type Room } from './ids'

interface Place {
  x: number
  y: number
  z: number
  rotY: number
}

/** Before the front of a house `size` cells wide, facing it: where one comes out of it. */
export const doorstep = (home: { x: number; y: number; z: number }, size: number): Place => ({
  x: home.x,
  y: home.y,
  z: home.z + size / 2 + 0.5,
  rotY: Math.PI,
})

/** `room`: the room of the house the player is in (null: elsewhere); `entrance`: just inside its door. */
export function setupRescue(api: PluginApi, d: { size: number; room(): Room | null; entrance(): Place; home(): Entity | undefined }): void {
  api.findRegistry('minimap:rescue')?.register({
    id: 'house:rescue',
    when: () => !!d.home(),
    run: (actor) => {
      const at = d.home()?.transform
      if (!at || api.interiors.changing) return
      // stuck in their own house: out of its door
      if (d.room()) api.interiors.exit(actor)
      else api.interiors.enter(HOME, actor, d.entrance(), doorstep(at, d.size))
    },
  })
}
