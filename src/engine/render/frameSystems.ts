import type { Game } from '../Game'
import type { SystemDef } from '../loop/Scheduler'
import { sunHour } from './dayCycle'
import type { ReadBack } from './ReadBack'

/**
 * What the engine itself does in the `render` phase of every frame, round the systems of the plugins. A system that
 * throws is stopped for good, so the clock and the session (its autosave) are not in one with the drawing: whatever
 * happens to the picture, the day goes on and the island is saved.
 */
export function addFrameSystems(game: Game, readBack: ReadBack): void {
  const add = (id: string, priority: number, run: SystemDef['run']) => game.scheduler.add({ id, phase: 'render', priority, run }, 'engine')

  add('engine:pose', -1000, (ctx) => game.renderer.pose(ctx))
  add('engine:camera', 900, (ctx) => !game.devConsole.open && game.camera.update(ctx))
  add('engine:cull', 950, () => game.viewCulled.cull(game.renderer.inView, game.renderer.shownIn))
  add('engine:effects', 960, (ctx) => {
    game.particles.update(ctx.dt)
    game.audio.listener.x = game.renderer.iso.target.x
    game.audio.listener.z = game.renderer.iso.target.z
  })
  add('engine:clock', 970, (ctx) => game.time.tick(ctx.dt, game.loop.paused))
  let panelRefresh = 0
  add('engine:render', 1000, (ctx) => {
    // the clock lights the island; the title has its own hour (sunset)
    game.title.tick(ctx.dt)
    const titleHour = game.title.visible.value ? game.engineConfig.title.hour : -1
    if (game.engineConfig.time.drivesLight) {
      const light = game.engineConfig.light
      const { sunrise, sunset } = game.daylight ?? light
      light.time = titleHour >= 0 ? titleHour : sunHour(game.time.now().hour, sunrise, sunset)
    }
    readBack.settle()
    game.renderer.render(ctx)
    readBack.mark()
    if (!game.engineConfig.debug.showPanel) return
    // Values that change by themselves (time of day) — keep the panel in sync twice a second.
    if (game.engineConfig.light.timeSpeed > 0 && (panelRefresh += ctx.dt) > 0.5) {
      panelRefresh = 0
      game.panel.refresh()
    }
    game.panel.frame()
    game.panel.stats.tick = game.loop.tick
    game.panel.stats.entities = game.entities.world.entities.length
    game.panel.stats.systems = game.scheduler.list().length
  })
  // play time, a look for other windows, and the autosave
  add('engine:session', 1010, (ctx) => game.sessions.tick(ctx.dt, game.loop.paused))
}
