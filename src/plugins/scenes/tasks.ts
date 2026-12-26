/** The tasks any scene may give (`scenes:tasks`): walk a little, come up to someone, run, turn the view. */
import type { z } from '@sdk'
import type { Config } from './config'
import type { SceneTaskEntry, Target, TaskContext } from './types'

type Settings = Pick<z.infer<typeof Config>, 'walkDistance' | 'nearDistance' | 'gaitSeconds' | 'turnDegrees' | 'zoomChange'>

const moved = (ctx: TaskContext) => {
  const p = ctx.player.player
  return !!p && Math.hypot(p.vx, p.vz) > 0.3
}

export const commonTasks = (cfg: Settings, posOf: (t: Target) => { x: number; z: number } | null): SceneTaskEntry[] => [
  {
    id: 'scenes:walk',
    start: ({ player: p, mem }) => ((mem.x = p.transform!.x), (mem.z = p.transform!.z)),
    check: ({ player: p, mem }) => Math.hypot(p.transform!.x - mem.x!, p.transform!.z - mem.z!) >= cfg.walkDistance,
  },
  {
    id: 'scenes:near',
    check: ({ player: p, who }) => {
      const at = who && posOf(who)
      return !!at && Math.hypot(p.transform!.x - at.x, p.transform!.z - at.z) <= cfg.nearDistance
    },
  },
  {
    id: 'scenes:run',
    check: (ctx) => (ctx.mem.t = ctx.player.player?.gait === 'run' && moved(ctx) ? (ctx.mem.t ?? 0) + ctx.dt : 0) >= cfg.gaitSeconds,
  },
  {
    id: 'scenes:sneak',
    check: (ctx) => (ctx.mem.t = ctx.player.player?.gait === 'sneak' && moved(ctx) ? (ctx.mem.t ?? 0) + ctx.dt : 0) >= cfg.gaitSeconds,
  },
  {
    id: 'scenes:turn',
    start: ({ api: a, mem }) => void (mem.q = a.render.camera.targetYaw),
    check: ({ api: a, mem }) => Math.abs(((((a.render.camera.targetYaw - mem.q!) % 360) + 540) % 360) - 180) >= cfg.turnDegrees,
  },
  {
    id: 'scenes:zoom',
    start: ({ api: a, mem }) => void (mem.z = a.engineConfig.camera.zoom),
    check: ({ api: a, mem }) => {
      const r = a.engineConfig.camera.zoom / mem.z!
      return r >= cfg.zoomChange || r <= 1 / cfg.zoomChange
    },
  },
]
