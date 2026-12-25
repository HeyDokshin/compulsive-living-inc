/** Parts of pieces that move (`moves` of a piece): a lantern sways in the wind, a fire licks, a clock's hands go with the game's time. */
import { z, type Entity, type PluginApi } from '@sdk'

export const MovesSchema = z.record(z.string(), z.object({ as: z.enum(['sway', 'fire', 'hour', 'minute']), shows: z.number().min(0).max(24).default(0) }))
/** By the part's name in the model. `shows`: what time the hands are drawn at (hours). */
export type Moves = z.infer<typeof MovesSchema>

export const MovingConfig = z
  .object({
    /** A thing that moves is drawn by itself: only so many do, the nearest within `reach` blocks, looked for every `every` s. Clocks always go. */
    most: z.number().int().min(0).max(40).default(6).meta({ label: 'moving things', step: 1 }),
    reach: z.number().min(0).max(60).default(11).meta({ step: 1 }),
    every: z.number().min(0.05).max(5).default(0.5).meta({ step: 0.05 }),
    /** How far what hangs leans in a light breeze (radians), and how many times a second it swings. */
    sway: z.number().min(0).max(1).default(0.13).meta({ step: 0.01 }),
    swayBeats: z.number().min(0.1).max(5).default(0.62).meta({ step: 0.01 }),
    /** The same for a fire's tongues. */
    lick: z.number().min(0).max(1).default(0.1).meta({ step: 0.01 }),
    lickBeats: z.number().min(0.1).max(8).default(1.7).meta({ step: 0.05 }),
    /** Seconds it takes to begin and to come to rest. */
    ease: z.number().min(0.05).max(5).default(0.8).meta({ step: 0.05 }),
  })
  .prefault({})
export type MovingConfig = z.infer<typeof MovingConfig>

const TURN = Math.PI * 2
/** Harder than this nothing leans, whatever the storm (radians). */
const MOST_LEAN = 0.6

export interface Turned {
  x: number
  y: number
  z: number
}

/** The angle of a hand drawn at `shows`, at this hour (radians round z, clockwise seen from the front). */
export const handAngle = (as: 'hour' | 'minute', hour: number, shows: number): number => (-(hour - shows) * TURN) / (as === 'hour' ? 12 : 1)

/** What hangs, leaning downwind (`windX`, `windZ`: where the wind blows to) by `lean`, in the frame of a thing turned by `rotY`. */
export function hang(out: Turned, lean: number, rotY: number, windX: number, windZ: number): Turned {
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  out.x = -lean * (windX * s + windZ * c)
  out.y = 0
  out.z = lean * (windX * c - windZ * s)
  return out
}

export function setupMoving(api: PluginApi, cfg: MovingConfig, piece: (id: string) => { moves?: Moves } | undefined): void {
  /** How much each one moves (0…1), and whether it is still to. */
  const moving = new Map<Entity, { k: number; on: boolean }>()
  const decor = api.entities.query('decor', 'transform')
  const near: Entity[] = []
  const far: number[] = []
  const at: Turned = { x: 0, y: 0, z: 0 }
  let time = 0
  let wait = 0
  /** The place looked round last: in another one all is found anew at once, so a clock is right as one comes in. */
  let place: string | null = null
  const clock = (moves: Moves) => {
    for (const part in moves) if (moves[part]!.as === 'hour' || moves[part]!.as === 'minute') return true
    return false
  }
  const look = () => {
    near.length = far.length = 0
    const { x, z } = api.render.camera.target
    const room = api.interiors.current
    for (const e of decor) {
      const moves = piece(e.decor.piece)?.moves
      if (!moves || api.interiors.roomAt(e.transform.x, e.transform.z) !== room) continue
      const always = clock(moves)
      const d = always ? -1 : Math.hypot(e.transform.x - x, e.transform.z - z)
      if (d > cfg.reach) continue
      let i = near.length
      while (i > 0 && far[i - 1]! > d) i--
      near.splice(i, 0, e)
      far.splice(i, 0, d)
    }
    for (const m of moving.values()) m.on = false
    let left = cfg.most
    for (let i = 0; i < near.length && (far[i]! < 0 || left > 0); i++) {
      if (far[i]! >= 0) left--
      const m = moving.get(near[i]!)
      if (m) m.on = true
      else moving.set(near[i]!, { k: 0, on: true })
    }
  }
  api.systems.add({
    id: 'moving',
    phase: 'render',
    run: ({ dt }) => {
      time += dt
      if ((wait -= dt) <= 0 || place !== api.interiors.current) {
        wait = cfg.every
        place = api.interiors.current
        look()
      }
      const { weather, views } = api.render
      for (const [e, m] of moving) {
        const moves = e.decor && e.transform && api.entities.has(e) ? piece(e.decor.piece)?.moves : undefined
        m.k = Math.min(1, Math.max(0, m.k + (m.on ? dt : -dt) / cfg.ease))
        if (!moves || (!m.on && m.k === 0)) {
          moving.delete(e)
          if (moves) views.turn(e, null)
          continue
        }
        const { x, z, rotY } = e.transform!
        // (no two in step)
        const own = x * 1.7 + z * 2.3
        for (const part in moves) {
          const { as, shows } = moves[part]!
          if (as === 'sway') {
            const wind = api.interiors.current === null ? weather.gust(x, z) : 0
            const lean = Math.min(MOST_LEAN, cfg.sway * wind) * (0.35 + 0.65 * Math.sin(TURN * cfg.swayBeats * time + own))
            hang(at, lean * m.k, rotY, weather.direction[0], weather.direction[1])
          } else if (as === 'fire') {
            const t = TURN * cfg.lickBeats * time + own
            at.x = cfg.lick * m.k * (0.6 * Math.sin(t) + 0.4 * Math.sin(t * 2.3))
            at.y = 2 * cfg.lick * m.k * Math.sin(t * 0.37)
            at.z = cfg.lick * m.k * (0.6 * Math.sin(t * 1.3 + 2) + 0.4 * Math.sin(t * 2.9))
          } else {
            at.x = at.y = 0
            at.z = handAngle(as, api.time.hour, shows)
          }
          views.turn(e, part, at.x, at.y, at.z)
        }
      }
    },
  })
}
