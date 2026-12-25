/**
 * The whole game on a real island under Node, every plugin with it, for tests that play it by its keys: the
 * engine's own camera looks at it, and the pointer picks the block the middle of the picture shows.
 */
import { Object3D, Vector3 } from 'three'
import type { GamePlugin } from '../../src/engine/Game'
import { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { orQuiet } from '../../src/engine/headless/quiet'
import { IsoCamera } from '../../src/engine/render/IsoCamera'
import { raycastVoxels } from '../../src/engine/world/pick'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

export async function realIsland(seed = 5) {
  const game = new HeadlessGame()
  const iso = new IsoCamera(game.engineConfig.camera)
  const way = new Vector3()
  /** How many times the world was asked what is under the pointer. */
  const picks = { count: 0 }
  const pick = () => {
    picks.count++
    return raycastVoxels(iso.camera.position, iso.camera.getWorldDirection(way), (x, y, z) => game.world.isSolid(x, y, z), 60)
  }
  Object.assign(game, { renderer: orQuiet({ iso, pick, pickThing: () => null }) })
  await game.boot({ plugins, contentFiles, configFiles, island: { seed } })
  const player = game.entities.world.entities.find((e) => e.player)!
  const t = player.transform!
  player.view = Object.assign(new Object3D(), { visible: true })
  player.view.position.set(t.x, t.y, t.z)
  return {
    game,
    iso,
    pick,
    picks,
    player,
    /** The camera looks at the player (or so many cells beside), the mouse in the middle of the picture. */
    look(view: 'top' | 'eye' = 'top', dx = 0, dz = 0): void {
      player.view!.position.set(t.x, t.y, t.z)
      iso.resize(1280, 720)
      iso.target.set(t.x + dx, t.y + game.engineConfig.camera.focusHeight, t.z + dz)
      iso.setView(view)
      for (let i = 0; i < 200; i++) iso.update(1 / 30)
      Object.assign(game.input.pointer, { x: 640, y: 360, inside: true, movedAt: performance.now() })
    },
    /** The key of an action goes down, for so many ticks, and up. */
    press(action: string, ticks = 0): void {
      game.input.hold(action, true)
      if (ticks) game.tick(ticks)
      game.input.hold(action, false)
    },
    /** Into a room, where the player stands now. */
    enter(id: string): void {
      game.interiors.enter(id, { x: t.x, y: t.y, z: t.z, rotY: 0 })
      game.transit.openSpace(id)
      game.events.emit('interior:changed', { id })
    },
  }
}
