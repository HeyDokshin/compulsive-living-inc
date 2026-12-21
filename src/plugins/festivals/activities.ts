/**
 * The festival's activities that put things into the world; what they look like and are called is
 * the step's data (`params`, see `SetOutLook` and `DriftLook`). Set out (`light`): things stand at
 * places around the island — the pier's end, the plaza, the doors of buildings, and wherever else
 * there is room — and the player does each one by hand (lights a lantern, plants a tub, rakes a
 * pile of leaves). Adrift (`catch`): little things drift around the player and are caught with a
 * net (snow lights, fireflies). Both are out only while the story has them open; nothing of them
 * is saved but the steps' progress (a reload finds as many lanterns lit as were lit).
 */
import { t, z, type Entity, type PluginApi } from '@sdk'
import { DriftLook, SetOutLook } from './defs'
import { lanternSpots, perVoxel, snowSpot, type Cell } from './lights'

declare module '@sdk' {
  interface Components {
    /** A thing a festival has set out (a lantern to be lit, a tub to be planted…). */
    festLantern?: { lit: boolean }
    /** A thing adrift at a festival, to be caught with a net (the number of its place among them). */
    snowLight?: { n: number }
  }
}

export interface ActivitiesConfig {
  lights: { count: number; apart: number; scale: number; sparkle: number }
  snow: { count: number; radius: number; height: [number, number]; respawn: number; reach: number; drift: number; bob: number; scale: number }
}
/** What the activities ask of the story. */
export interface ActivityStory {
  /** The open activity that counts `kind`: its step, what its things look like, how many it wants and how many are done (null: not now). */
  open(kind: 'light' | 'catch'): { id: string; params: Record<string, unknown>; count: number; done: number } | null
  track(kind: 'light' | 'catch'): void
}

/** Seconds between looks at whether an activity has opened or closed. */
const CHECK = 1
const GROUND = ['#core:ground']
const TURN = Math.PI * 2

interface Lantern extends Cell {
  y: number
  lit: boolean
  entity: Entity | null
}
interface Snow {
  entity: Entity | null
  /** Seconds until one appears in this place. */
  wait: number
  /** Where it is drifting to, and its height above the ground. */
  tx: number
  tz: number
  h: number
  phase: number
}

export function activities(api: PluginApi, cfg: ActivitiesConfig, story: ActivityStory): void {
  api.components.define('festLantern', z.object({ lit: z.boolean() }))
  api.components.define('snowLight', z.object({ n: z.number() }))
  const players = api.entities.world.with('player', 'transform')
  const player = () => {
    for (const e of players) return e
    return undefined
  }
  const chime = (notes: number[]) =>
    notes.forEach((m, i) => api.audio.note({ wave: 'sine', freq: 440 * 2 ** ((m - 69) / 12), duration: 0.22, gain: 0.08, at: i * 0.07, bus: 'sfx' }))

  const models = api.registry('models')
  /** A thing's size as set out (written per voxel of a 1/16 model), whatever grid its model is drawn on. */
  const sized = (model: string, size: number) => perVoxel(size, models.get(model)?.scale)

  // --- lanterns -----------------------------------------------------------------------------------------
  const lanterns: Lantern[] = []
  /** The step whose things are out, and what they look like. */
  let setOut: string | null = null
  let look: SetOutLook | null = null
  /** Free ground near the places an island has, then all over it: more than are needed, to choose from. */
  const candidates = (): Cell[] => {
    const out: Cell[] = []
    const near = (x: number, z: number) => {
      const c = api.placement.find({ x, z }, { ground: GROUND }, 0, Math.ceil(cfg.lights.apart / 2))
      if (c) out.push({ x: c.x, z: c.z })
    }
    const pier = api.services.has('onboarding:pier') ? api.services.get('onboarding:pier')() : null
    if (pier) near(pier.end.x, pier.end.z)
    const guest = api.services.get('events:now').guest()?.transform
    if (guest) near(guest.x, guest.z)
    // by the doors: the cell in front of anything two cells wide or more
    for (const e of api.entities.world.with('blocker', 'transform')) {
      const { w = 1, d = 1 } = e.blocker
      if (w >= 2 && d >= 2) near(e.transform.x, e.transform.z + d / 2 + 1)
    }
    const step = Math.max(2, Math.round(cfg.lights.apart))
    for (let x = step >> 1; x < api.world.sizeX; x += step) for (let z = step >> 1; z < api.world.sizeZ; z += step) near(x, z)
    return out
  }
  const spawnLantern = (l: Lantern) => {
    if (!look) return
    l.entity = api.entities.spawn({
      name: t(look.name),
      transform: { x: l.x + 0.5, y: l.y, z: l.z + 0.5, rotY: 0 },
      model: {
        shape: 'voxel',
        ref: l.lit ? (look.done ?? look.model) : look.model,
        size: [1, 1, 1],
        color: '#fff0d0',
        anchor: 'bottom',
        scale: sized(l.lit ? (look.done ?? look.model) : look.model, look.scale ?? cfg.lights.scale),
        ...(!l.lit && look.dim ? { palette: look.dim } : {}),
      },
      blobShadow: { radius: 0.3, opacity: 0.2 },
      festLantern: { lit: l.lit },
    })
  }
  const setLanterns = (want: number, done: number) => {
    const found = candidates()
    const n = Math.max(want, cfg.lights.count)
    // an island too small for them that far apart has them closer
    let spots: Cell[] = []
    for (let apart = cfg.lights.apart; apart >= 1; apart /= 2) {
      spots = lanternSpots(found, n, apart, api.world.seed | 0)
      if (spots.length >= n) break
    }
    for (let i = 0; i < spots.length; i++) {
      const c = spots[i]!
      const l: Lantern = { x: c.x, z: c.z, y: api.world.surfaceY(c.x, c.z), lit: i < done, entity: null }
      lanterns.push(l)
      spawnLantern(l)
    }
  }
  /** As many are alight as the story counts: the ones lit by hand, then the next in order. */
  const relight = (done: number) => {
    let lit = 0
    for (const l of lanterns) if (l.lit) lit++
    for (const l of lanterns) {
      if (lit >= done) return
      if (l.lit) continue
      l.lit = true
      lit++
      api.entities.despawn(l.entity!)
      spawnLantern(l)
    }
  }
  const clearLanterns = () => {
    for (const e of [...api.entities.world.with('festLantern', 'transform')]) api.entities.despawn(e)
    lanterns.length = 0
  }
  api.registry('interactions').register({
    id: 'festivals:light',
    entity: 'festLantern',
    priority: 60,
    anim: 'pickup',
    label: () => (look ? t(look.label) : ''),
    when: (ctx) => ctx.target?.festLantern?.lit === false,
    run: (ctx) => {
      const l = lanterns.find((x) => x.entity === ctx.target)
      if (!ctx.actor.player || !l || l.lit) return false
      l.lit = true
      api.entities.despawn(l.entity!)
      spawnLantern(l)
      api.fx.burst('core:sparkle', { x: l.x + 0.5, y: l.y + 0.8, z: l.z + 0.5 })
      chime([76, 81, 88])
      story.track('light')
    },
  })

  // --- snow lights ----------------------------------------------------------------------------------------
  const snow: Snow[] = []
  let adrift: string | null = null
  let drift: DriftLook | null = null
  const spot = { x: 0, y: 0, z: 0 }
  const aim = (s: Snow, cx: number, cz: number) => {
    snowSpot(spot, cx, cz, cfg.snow.radius, cfg.snow.height, Math.random)
    s.tx = spot.x
    s.tz = spot.z
    s.h = spot.y
  }
  const clearSnow = () => {
    for (const e of [...api.entities.world.with('snowLight', 'transform')]) api.entities.despawn(e)
    snow.length = 0
  }
  /** The snow light a net swung here would catch. */
  const inReach = (ctx: { actor: Entity; x: number; z: number }): Snow | null => {
    const at = ctx.actor.transform
    if (!at) return null
    let best: Snow | null = null
    let bestD = cfg.snow.reach
    for (const s of snow) {
      const p = s.entity?.transform
      if (!p) continue
      const d = Math.min(Math.hypot(p.x - at.x, p.z - at.z), Math.hypot(p.x - ctx.x - 0.5, p.z - ctx.z - 0.5))
      if (d < bestD) ((best = s), (bestD = d))
    }
    return best
  }
  api.registry('interactions').register({
    id: 'festivals:catch',
    tool: '#core:nets',
    priority: 45,
    label: () => (drift ? t(drift.label) : ''),
    sound: 'core:swing',
    when: (ctx) => !!inReach(ctx),
    run: (ctx) => {
      const s = inReach(ctx)
      const p = s?.entity?.transform
      if (!ctx.actor.player || !s || !p) return false
      api.fx.burst('core:sparkle', { x: p.x, y: p.y, z: p.z })
      api.entities.despawn(s.entity!)
      s.entity = null
      s.wait = cfg.snow.respawn
      chime([84, 91])
      story.track('catch')
    },
  })

  // what a save brought is gone: they are set out anew from the story
  api.events.on('session:started', () => {
    clearLanterns()
    clearSnow()
    setOut = adrift = null
  })

  let check = 0
  let glint = 0
  let catching = false
  api.systems.add({
    id: 'activities',
    phase: 'update',
    outdoors: true,
    run: ({ dt, time }) => {
      if ((check -= dt) <= 0) {
        check = CHECK
        const light = story.open('light')
        if (light && light.id !== setOut) {
          // another festival's things, or the first look this session
          clearLanterns()
          setOut = light.id
          look = SetOutLook.parse(light.params)
          setLanterns(light.count, light.done)
        } else if (!light && setOut) {
          clearLanterns()
          setOut = null
        } else if (light) relight(light.done)
        const net = story.open('catch')
        if (net && net.id !== adrift) {
          clearSnow()
          drift = DriftLook.parse(net.params)
        }
        adrift = net ? net.id : null
        catching = !!net
        if (!catching && snow.length) clearSnow()
        while (snow.length < (catching ? cfg.snow.count : 0))
          snow.push({ entity: null, wait: snow.length * (cfg.snow.respawn / cfg.snow.count), tx: 0, tz: 0, h: 0, phase: Math.random() })
      }
      // lit lanterns twinkle now and then
      if (lanterns.length && look?.twinkle !== false && (glint -= dt) <= 0) {
        glint = cfg.lights.sparkle
        for (const l of lanterns) {
          if (!l.lit) continue
          spot.x = l.x + 0.5
          spot.y = l.y + 0.8
          spot.z = l.z + 0.5
          api.fx.burst('core:glint', spot)
        }
      }
      if (!catching) return
      const me = player()?.transform
      if (!me) return
      for (let i = 0; i < snow.length; i++) {
        const s = snow[i]!
        const p = s.entity?.transform
        if (!p) {
          if ((s.wait -= dt) > 0) continue
          // it appears at one place around the player and sets off for another
          aim(s, me.x, me.z)
          const x = s.tx
          const z = s.tz
          aim(s, me.x, me.z)
          if (!drift) continue
          s.entity = api.entities.spawn({
            name: t(drift.name),
            transform: { x, y: api.world.surfaceY(Math.floor(x), Math.floor(z)) + s.h, z, rotY: 0 },
            model: {
              shape: 'voxel',
              ref: drift.model,
              size: [1, 1, 1],
              color: '#e8f6ff',
              anchor: 'bottom',
              scale: sized(drift.model, drift.scale ?? cfg.snow.scale),
              ...(drift.palette ? { palette: drift.palette } : {}),
            },
            snowLight: { n: i },
          })
          continue
        }
        // left far behind: it comes round to where the player is now
        if (Math.hypot(p.x - me.x, p.z - me.z) > cfg.snow.radius * 2) {
          aim(s, me.x, me.z)
          p.x = s.tx
          p.z = s.tz
        }
        const dx = s.tx - p.x
        const dz = s.tz - p.z
        const left = Math.hypot(dx, dz)
        const go = cfg.snow.drift * dt
        if (left <= go) aim(s, me.x, me.z)
        else {
          p.x += (dx / left) * go
          p.z += (dz / left) * go
        }
        const [low, high] = cfg.snow.height
        const bob = 0.5 + 0.5 * Math.sin((time * cfg.snow.bob + s.phase) * TURN)
        p.y = api.world.surfaceY(Math.floor(p.x), Math.floor(p.z)) + low + (high - low) * bob
        p.rotY = (time * cfg.snow.bob + s.phase) * TURN
      }
    },
  })
}
