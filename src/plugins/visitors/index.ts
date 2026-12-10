/**
 * People of the story who are not residents: Капа, Ося, Мира. They are about only while they are
 * needed. Whoever speaks in a scene and isn't there yet comes up to the player first
 * (`scenes:actors`), so nobody is a voice out of nowhere; afterwards they walk off and are gone once
 * out of sight. `visitors:people` lets other plugins put one somewhere, call one or have one lead
 * the player to a place, waiting when the player falls behind.
 *
 * Entities tagged `visitor` are not kept: they are cleared away when an island is loaded.
 */
import { definePlugin, findPath, ringSearch, z, type Cell, type Entity } from '@sdk'

export interface Visitors {
  /** The one who is about now, if any. */
  get(id: string): Entity | undefined
  /** Put one there (moved, if about already). `stay`: doesn't leave by themselves until let go. */
  put(id: string, at: { x: number; y: number; z: number; rotY: number }, opts?: { stay?: boolean }): Entity | undefined
  /** One comes up to the player; null: nobody by that name, or nowhere to come from. */
  come(id: string): Promise<Entity | null>
  /** Walk to a cell (or within `near` of it) with the player following; true when the way is found. */
  lead(id: string, to: Cell, near?: number): boolean
  /** Got where they were going (or aren't going anywhere). */
  there(id: string): boolean
  /** They may go about their business again: gone when the player is away and doesn't see. */
  release(id: string): void
  /** Gone at once. */
  dismiss(id: string): void
}

declare module '@sdk' {
  interface Components {
    /** Someone of the story about on the island for a while. */
    visitor?: { id: string }
  }
  interface Services {
    'visitors:people': Visitors
  }
}

const PersonSchema = z.object({
  name: z.string(),
  /** A skinned body, or a voxel rig with this head and these colours. */
  skin: z.string().optional(),
  ref: z.string().default('core:chibi'),
  head: z.string().optional(),
  colors: z.record(z.string(), z.string()).default({}),
})

const Config = z.object({
  /** Pace when leading the player, and when coming up to them (blocks/s). */
  leadSpeed: z.number().min(0.3).max(8).default(2.9).meta({ label: 'lead speed', step: 0.1 }),
  comeSpeed: z.number().min(0.3).max(8).default(3.6).meta({ label: 'come speed', step: 0.1 }),
  /** Walking pace of the rig (biped speed 1 = this many blocks/s). */
  bipedPace: z.number().min(0.3).max(8).default(2.6).meta({ label: 'biped pace', step: 0.1 }),
  /** They come from this far (cells), and stop this far from the player (blocks). */
  from: z.number().int().min(2).max(30).default(6).meta({ step: 1 }),
  to: z.number().int().min(3).max(40).default(11).meta({ step: 1 }),
  stop: z.number().min(0.8).max(4).default(1.5).meta({ step: 0.05 }),
  /** Coming takes no longer than this (s): then they are simply there. */
  hurry: z.number().min(1).max(30).default(7).meta({ label: 'come within (s)', step: 0.5 }),
  /** Leading: waits when the player is this far behind (blocks), goes on when they are this near. */
  waitAt: z.number().min(2).max(30).default(7).meta({ label: 'wait at (blocks)', step: 0.5 }),
  goOnAt: z.number().min(1).max(20).default(4).meta({ label: 'go on at (blocks)', step: 0.5 }),
  /** Seconds between calls to a player who stands far behind. */
  callEvery: z.number().min(1).max(60).default(5).meta({ label: 'call every (s)', step: 0.5 }),
  /** Gone once this far from the player (blocks) and out of sight. */
  leaveDistance: z.number().min(4).max(60).default(14).meta({ label: 'leave distance', step: 1 }),
  turnSpeed: z.number().min(1).max(30).default(9).meta({ label: 'turn speed', step: 0.5 }),
  pathNodes: z.number().int().min(100).max(20000).default(6000).meta({ step: 100 }),
  people: z.record(z.string(), PersonSchema).default({
    kapa: {
      name: 'Капа',
      skin: 'onboarding:kapa',
      ref: 'core:chibi',
      head: 'onboarding:head_capybara',
      colors: { s: '#a8784e', S: '#bf8f63', t: '#9fd18a', p: '#c8875a', o: '#6e4630' },
    },
    osya: { name: 'Ося', ref: 'core:chibi', head: 'onboarding:head_otter', colors: { s: '#7a5238', S: '#e8d6bf', t: '#fffaf0', p: '#2f3e5c', o: '#3a2a22' } },
    mira: { name: 'Мира', ref: 'museum:curator', colors: {} },
  }),
})

/** Where a visitor is going. */
interface Walk {
  path: Cell[]
  speed: number
  /** Waits for the player to keep up. */
  lead: boolean
  waiting: boolean
  callIn: number
  done: () => void
}

export default definePlugin({
  id: 'visitors',
  version: '0.1.0',
  description: 'Герои истории: сами приходят на сценку, провожают игрока и уходят',
  dependsOn: ['player'],
  optionalDependsOn: ['scenes', 'emotes'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.components.define('visitor', z.object({ id: z.string() }))
    const about = new Map<string, Entity>()
    const staying = new Set<string>()
    const walks = new Map<string, Walk>()
    const players = api.entities.world.with('player', 'transform')
    const player = () => {
      for (const e of players) return e
      return undefined
    }
    const blocks = api.registry('blocks')
    const liquid = (x: number, y: number, zz: number) => blocks.isTagged(api.world.getBlock(x, y, zz), '#core:liquid')

    const get = (id: string): Entity | undefined => {
      const e = about.get(id)
      if (e && api.entities.world.has(e)) return e
      about.delete(id)
      return undefined
    }
    const stopWalk = (id: string) => {
      const w = walks.get(id)
      if (!w) return
      walks.delete(id)
      const e = get(id)
      if (e?.biped) e.biped.speed = 0
      w.done()
    }
    const dismiss = (id: string) => {
      stopWalk(id)
      staying.delete(id)
      const e = get(id)
      about.delete(id)
      if (e) api.entities.despawn(e)
    }
    const put: Visitors['put'] = (id, at, opts) => {
      const p = cfg.people[id]
      if (!p) return undefined
      dismiss(id)
      const e = api.entities.spawn({
        name: p.name,
        transform: { ...at },
        model: {
          shape: 'rig',
          ref: p.ref,
          palette: p.colors,
          ...(p.head ? { parts: { head: p.head } } : {}),
          ...(p.skin ? { skin: p.skin } : {}),
          size: [1, 1, 1],
          color: '#fff',
          anchor: 'bottom',
        },
        biped: { speed: 0 },
        blobShadow: { radius: 0.34, opacity: 0.3 },
        visitor: { id },
      })
      about.set(id, e)
      if (opts?.stay) staying.add(id)
      return e
    }

    // --- the ground they walk on -------------------------------------------------------------------
    const standY = (x: number, zz: number): number | null => {
      if (x < 1 || zz < 1 || x >= api.world.sizeX - 1 || zz >= api.world.sizeZ - 1) return null
      if (!api.interiors.current && api.interiors.roomAt(x + 0.5, zz + 0.5)) return null
      const y = api.world.surfaceY(x, zz)
      if (y <= 0 || liquid(x, y - 1, zz) || liquid(x, y, zz) || api.world.blockerAt(x, zz)) return null
      if (api.world.isSolid(x, y, zz) || api.world.isSolid(x, y + 1, zz)) return null
      return api.hooks.run('movement:blocked', false, { x, y, z: zz }) ? null : y
    }
    const canStep = (a: Cell, b: Cell) => {
      const ya = standY(a.x, a.z) ?? api.world.surfaceY(a.x, a.z)
      const yb = standY(b.x, b.z)
      return yb !== null && Math.abs(yb - ya) <= 1
    }
    const cellOf = (t: { x: number; z: number }): Cell => ({ x: Math.floor(t.x), z: Math.floor(t.z) })
    const walk = (id: string, to: Cell, opts: { speed: number; lead: boolean; near: number }): Promise<void> | null => {
      const e = get(id)
      if (!e?.transform) return null
      stopWalk(id)
      const isGoal = (c: Cell) => Math.hypot(c.x - to.x, c.z - to.z) <= opts.near
      const path = findPath(cellOf(e.transform), { canStep, isGoal, target: to, maxNodes: cfg.pathNodes })
      if (!path) return null
      return new Promise((done) => {
        walks.set(id, { path, speed: opts.speed, lead: opts.lead, waiting: false, callIn: cfg.callEvery, done })
      })
    }

    /** A cell they come from: a walk away, out of the picture if there is one. */
    const ndc = new api.render.three.Vector3()
    const seen = (x: number, y: number, zz: number) => {
      ndc.set(x, y + 0.6, zz).project(api.render.camera.camera)
      return Math.abs(ndc.x) < 1.1 && Math.abs(ndc.y) < 1.15
    }
    const comeFrom = (p: Cell): Cell | null => {
      // every cell within a walk of the player, nearest first
      const far = new Map<string, number>([[`${p.x},${p.z}`, 0]])
      const queue: Cell[] = [p]
      let inSight: Cell | null = null
      for (let i = 0; i < queue.length; i++) {
        const c = queue[i]!
        const d = far.get(`${c.x},${c.z}`)!
        if (d >= cfg.from) {
          if (!seen(c.x + 0.5, api.world.surfaceY(c.x, c.z), c.z + 0.5)) return c
          inSight = c
        }
        if (d >= cfg.to) continue
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const n = { x: c.x + dx, z: c.z + dz }
          const key = `${n.x},${n.z}`
          if (far.has(key) || !canStep(c, n)) continue
          far.set(key, d + 1)
          queue.push(n)
        }
      }
      return inSight ?? (queue.length > 1 ? queue.at(-1)! : null)
    }
    const face = (e: Entity, at: { x: number; z: number }) => Math.atan2(at.x - e.transform!.x, at.z - e.transform!.z)

    const come = async (id: string): Promise<Entity | null> => {
      const p = player()?.transform
      if (!p || !cfg.people[id]) return null
      const here = get(id)
      const cell = cellOf(p)
      if (here?.transform && Math.hypot(here.transform.x - p.x, here.transform.z - p.z) <= cfg.stop + 0.5) return here
      const go = () => walk(id, cell, { speed: cfg.comeSpeed, lead: false, near: cfg.stop })
      let coming = here && Math.hypot(here.transform!.x - p.x, here.transform!.z - p.z) < cfg.to * 2 ? go() : null
      if (!coming) {
        const from = comeFrom(cell)
        if (!from) return null
        const y = api.world.surfaceY(from.x, from.z)
        put(id, { x: from.x + 0.5, y, z: from.z + 0.5, rotY: 0 }, { stay: staying.has(id) })
        if (seen(from.x + 0.5, y, from.z + 0.5)) api.fx.burst('core:sparkle', { x: from.x + 0.5, y: y + 0.6, z: from.z + 0.5 }, { amount: 0.6 })
        coming = go()
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([coming, new Promise<void>((late) => (timer = setTimeout(late, cfg.hurry * 1000)))])
      clearTimeout(timer)
      stopWalk(id)
      const e = get(id)
      const now = player()?.transform
      if (!e?.transform || !now) return null
      if (Math.hypot(e.transform.x - now.x, e.transform.z - now.z) > cfg.stop * 2.5) {
        // late: simply there
        const c = cellOf(now)
        const at = ringSearch(c.x, c.z, 1, 3, (x, zz) => standY(x, zz) === api.world.surfaceY(c.x, c.z))
        if (at) Object.assign(e.transform, { x: at.x + 0.5, y: api.world.surfaceY(at.x, at.z), z: at.z + 0.5 })
      }
      e.transform.rotY = face(e, now)
      return e
    }

    api.services.provide('visitors:people', {
      get,
      put,
      come,
      lead: (id, to, near = 0.5) => walk(id, to, { speed: cfg.leadSpeed, lead: true, near }) !== null,
      there: (id) => !walks.has(id),
      release: (id) => void staying.delete(id),
      dismiss,
    })

    // --- walking -----------------------------------------------------------------------------------
    const emotes = () => (api.services.has('emotes:show') ? api.services.get('emotes:show') : null)
    const turn = (e: Entity, want: number, dt: number) => {
      const t = e.transform!
      const d = Math.atan2(Math.sin(want - t.rotY), Math.cos(want - t.rotY))
      t.rotY += d * Math.min(1, dt * cfg.turnSpeed)
    }
    api.systems.add({
      id: 'walk',
      phase: 'update',
      run: ({ dt }) => {
        if (!walks.size) return
        const p = player()?.transform
        for (const [id, w] of walks) {
          const e = get(id)
          const t = e?.transform
          if (!e || !t) {
            stopWalk(id)
            continue
          }
          if (w.lead && p) {
            const behind = Math.hypot(p.x - t.x, p.z - t.z)
            w.waiting = behind > (w.waiting ? cfg.goOnAt : cfg.waitAt)
            if (w.waiting) {
              if (e.biped) e.biped.speed = 0
              turn(e, face(e, p), dt)
              if ((w.callIn -= dt) <= 0) {
                w.callIn = cfg.callEvery
                if (e.biped) e.biped.action = { name: 'wave', t: 0 }
                emotes()?.show(e, 'emotes:hello')
              }
              continue
            }
            w.callIn = Math.min(w.callIn, 1)
          }
          const next = w.path[0]
          if (!next) {
            stopWalk(id)
            continue
          }
          const dx = next.x + 0.5 - t.x
          const dz = next.z + 0.5 - t.z
          const dist = Math.hypot(dx, dz)
          const step = w.speed * dt
          if (dist <= step) {
            t.x = next.x + 0.5
            t.z = next.z + 0.5
            w.path.shift()
          } else {
            t.x += (dx / dist) * step
            t.z += (dz / dist) * step
            turn(e, Math.atan2(dx, dz), dt)
          }
          t.y += (api.world.surfaceY(Math.floor(t.x), Math.floor(t.z)) - t.y) * Math.min(1, dt * 12)
          if (e.biped) e.biped.speed = w.speed / cfg.bipedPace
        }
      },
    })

    // --- leaving -----------------------------------------------------------------------------------
    const busy = () => api.services.has('scenes:play') && api.services.get('scenes:play').current.value !== null
    let look = 0
    api.systems.add({
      id: 'leave',
      phase: 'render',
      run: ({ dt }) => {
        if ((look -= dt) > 0) return
        look = 0.5
        if (!about.size || busy() || api.interiors.current !== null) return
        const p = player()?.transform
        if (!p) return
        for (const id of about.keys()) {
          const t = get(id)?.transform
          if (!t || staying.has(id) || walks.has(id)) continue
          if (Math.hypot(t.x - p.x, t.z - p.z) >= cfg.leaveDistance && !seen(t.x, t.y, t.z)) dismiss(id)
        }
      },
    })

    const clear = () => {
      for (const id of [...about.keys()]) dismiss(id)
      for (const e of [...api.entities.world.with('visitor')]) api.entities.despawn(e)
    }
    api.events.on('session:started', clear)
    api.onDispose(() => {
      for (const id of [...walks.keys()]) stopWalk(id)
    })

    // whoever a scene has a part for and nobody to play it
    if (api.services.has('scenes:play')) {
      const reg = api.registry('scenes:actors')
      for (const id of Object.keys(cfg.people)) reg.register({ id: `visitors:${id}`, role: id, come: () => come(id) })
    }
  },
})
