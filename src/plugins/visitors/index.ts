/**
 * People of the story who are not residents: Капа, Ося, Мира. They are about only while they are
 * needed. Whoever speaks in a scene and isn't there yet comes up to the player first
 * (`scenes:actors`), so nobody is a voice out of nowhere; afterwards they walk off and are gone once
 * out of sight. `visitors:people` lets other plugins put one somewhere, call one or have one lead
 * the player to a place, waiting when the player falls behind.
 *
 * Entities tagged `visitor` are not kept: they are cleared away when an island is loaded.
 */
import { definePlugin, registerStrings, ringSearch, z, type Cell, type Entity } from '@sdk'
import { MOST_TEMPO } from '@shared/idle'
import { coast, stroll, turnBy } from '@shared/stroll'

registerStrings('en', { Мира: 'Mira' })

export interface Visitors {
  /** The one who is about now, if any. */
  get(id: string): Entity | undefined
  /** Put one there (moved, if about already). `stay`: doesn't leave by themselves until let go. */
  put(id: string, at: { x: number; y: number; z: number; rotY: number }, opts?: { stay?: boolean }): Entity | undefined
  /** One comes up to the player; null: nobody by that name, or nowhere to come from. */
  come(id: string): Promise<Entity | null>
  /** Walk to a cell (or within `near` of it) with the player following; true when the way is found. */
  lead(id: string, to: Cell, near?: number): boolean
  /** How one looks, whether about or not (for a portrait). */
  look(id: string): Entity['model']
  /** Got where they were going (or aren't going anywhere). */
  there(id: string): boolean
  /**
   * Wanted where they are: told to stay, on their way somewhere, or a scene is playing. Not one who only walks off in
   * a place nobody plays now: that walk stands still, and would keep them from everyone till the player is back.
   */
  busy(id: string): boolean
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
  /** What they do more or less than others with nothing to do. */
  habits: z.object({ tempo: z.number().min(0).max(MOST_TEMPO).optional(), moves: z.record(z.string(), z.number().min(0)).optional() }).optional(),
})

export const Config = z.object({
  /** Pace when leading the player, and when coming up to them (blocks/s). */
  leadSpeed: z.number().min(0.3).max(8).default(2.9).meta({ label: 'lead speed', step: 0.1 }),
  comeSpeed: z.number().min(0.3).max(8).default(3.6).meta({ label: 'come speed', step: 0.1 }),
  /** Walking pace of the rig (biped speed 1 = this many blocks/s). */
  bipedPace: z.number().min(0.3).max(8).default(2.6).meta({ label: 'biped pace', step: 0.1 }),
  /** They come from this far (cells), and stop this far from the player (blocks). */
  from: z.number().int().min(2).max(30).default(6).meta({ step: 1 }),
  to: z.number().int().min(3).max(40).default(11).meta({ step: 1 }),
  stop: z.number().min(0.8).max(4).default(1.5).meta({ step: 0.05 }),
  /** The player turns to one who comes from this near (blocks). */
  noticed: z.number().min(0).max(20).default(5).meta({ label: 'noticed within', step: 0.5 }),
  /** Coming takes no longer than this (s): then they are simply there. */
  hurry: z.number().min(1).max(30).default(7).meta({ label: 'come within (s)', step: 0.5 }),
  /** Leading: waits when the player is this far behind (blocks), goes on when they are this near. */
  waitAt: z.number().min(2).max(30).default(7).meta({ label: 'wait at (blocks)', step: 0.5 }),
  goOnAt: z.number().min(1).max(20).default(4).meta({ label: 'go on at (blocks)', step: 0.5 }),
  /** Seconds between calls to a player who stands far behind. */
  callEvery: z.number().min(1).max(60).default(5).meta({ label: 'call every (s)', step: 0.5 }),
  /** Told what they came for, they stand a little longer (s) and go, at this pace (blocks/s). */
  lingers: z.number().min(0).max(60).default(3.5).meta({ label: 'lingers (s)', step: 0.5 }),
  goSpeed: z.number().min(0.3).max(8).default(2.3).meta({ label: 'go speed', step: 0.1 }),
  /** Gone once this far from the player (blocks) and out of sight. */
  leaveDistance: z.number().min(4).max(60).default(14).meta({ label: 'leave distance', step: 1 }),
  /** How quickly they get going and stop (blocks/s²), how wide they take a corner and slow down to arrive (blocks). */
  gather: z.number().min(0.5).max(60).default(9).meta({ label: 'gets going', step: 0.5 }),
  corner: z.number().min(0.05).max(0.45).default(0.32).meta({ step: 0.01 }),
  arrive: z.number().min(0.1).max(3).default(0.8).meta({ step: 0.05 }),
  turnSpeed: z.number().min(1).max(30).default(9).meta({ label: 'turn speed', step: 0.5 }),
  pathNodes: z.number().int().min(100).max(20000).default(6000).meta({ step: 100 }),
  people: z.record(z.string(), PersonSchema).default({
    kapa: {
      name: 'Капа',
      skin: 'onboarding:kapa',
      ref: 'core:chibi',
      head: 'onboarding:head_capybara',
      colors: { s: '#a8784e', S: '#bf8f63', t: '#9fd18a', p: '#c8875a', o: '#6e4630' },
      // nothing hurries her: she looks at the sky and yawns, and does not reach up to where the tangerine sits
      habits: { tempo: 0.7, moves: { skyward: 1.8, yawn: 2, rock: 0.5, brush: 0.6, scratch: 0 } },
    },
    osya: {
      name: 'Ося',
      skin: 'onboarding:osya',
      ref: 'core:chibi',
      head: 'onboarding:head_otter',
      colors: { s: '#7a5238', S: '#e8d6bf', t: '#fffaf0', p: '#2f3e5c', o: '#3a2a22' },
      // one who rows: reads the weather, eases the shoulders and stands as on a boat
      habits: { moves: { skyward: 2, roll: 2, rock: 1.8, yawn: 0.5, brush: 0.4, scratch: 0.4 } },
    },
    mira: {
      name: 'Мира',
      skin: 'museum:mira',
      ref: 'core:chibi',
      head: 'villagers:head_bear',
      colors: { s: '#8a5a3a', S: '#d9b48c', t: '#3f6b57', p: '#4a3a30', o: '#3a2a22' },
      // big and unhurried: she looks about her hall, and dusts herself off as she does her finds
      habits: { tempo: 0.8, moves: { peer: 1.6, brush: 1.8, rock: 0.5, scratch: 0 } },
    },
  }),
})

/** How often it is looked who may go (s). */
const LOOK = 0.5

/** Where a visitor is going. */
interface Walk {
  path: Cell[]
  /** How fast they go now. */
  v: number
  speed: number
  /** Waits for the player to keep up. */
  lead: boolean
  waiting: boolean
  /** Comes up to the player, who turns to them. */
  meets: boolean
  /** Only goes off: nobody needs them any more. */
  off: boolean
  callIn: number
  done: () => void
}

export default definePlugin({
  id: 'visitors',
  version: '0.1.0',
  description: 'Герои истории: сами приходят на сценку, провожают игрока и уходят',
  dependsOn: ['player'],
  optionalDependsOn: ['characters', 'scenes', 'emotes'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.components.define('visitor', z.object({ id: z.string() }))
    const about = new Map<string, Entity>()
    const staying = new Set<string>()
    const walks = new Map<string, Walk>()
    /** Those who came up to the player and have not gone off yet: how long they still stand there (s). */
    const guests = new Map<string, number>()
    const player = () => api.entities.player()
    const inScene = () => !!api.services.find('scenes:play')?.current.value

    const get = (id: string): Entity | undefined => {
      const e = about.get(id)
      if (e && api.entities.has(e)) return e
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
      guests.delete(id)
      const e = get(id)
      about.delete(id)
      if (e) api.entities.despawn(e)
    }
    const lookOf: Visitors['look'] = (id) => {
      const p = cfg.people[id]
      if (!p) return undefined
      return {
        shape: 'rig',
        ref: p.ref,
        palette: p.colors,
        ...(p.head ? { parts: { head: p.head } } : {}),
        ...(p.skin ? { skin: p.skin } : {}),
        size: [1, 1, 1],
        color: '#fff',
        anchor: 'bottom',
      }
    }
    const put: Visitors['put'] = (id, at, opts) => {
      const p = cfg.people[id]
      if (!p) return undefined
      dismiss(id)
      const model = lookOf(id)!
      const e = api.entities.spawn({
        name: p.name,
        transform: { ...at },
        model,
        biped: { speed: 0 },
        blobShadow: { radius: api.render.models.breadth(model)?.side ?? 0.34, opacity: 0.3 },
        visitor: { id },
      })
      api.services.find('characters:pose')?.habits(e, p.habits ?? null)
      about.set(id, e)
      if (opts?.stay) staying.add(id)
      return e
    }

    // --- the ground they walk on -------------------------------------------------------------------
    /** Not out at the rim of the world, nor into a room from outside. */
    const off = (x: number, zz: number) =>
      x < 1 || zz < 1 || x >= api.world.sizeX - 1 || zz >= api.world.sizeZ - 1 || (!api.interiors.current && !!api.interiors.roomAt(x + 0.5, zz + 0.5))
    const standY = (x: number, zz: number): number | null => (off(x, zz) ? null : api.walk.stand(x, zz))
    const canStep = (a: Cell, b: Cell) => {
      const yb = standY(b.x, b.z)
      return yb !== null && Math.abs(yb - api.world.surfaceY(a.x, a.z)) <= 1
    }
    const cellOf = (t: { x: number; z: number }): Cell => ({ x: Math.floor(t.x), z: Math.floor(t.z) })
    const walk = (id: string, to: Cell, opts: { speed: number; near: number; lead?: boolean; meets?: boolean; off?: boolean }): Promise<void> | null => {
      const e = get(id)
      if (!e?.transform) return null
      stopWalk(id)
      const goal = (x: number, zz: number) => Math.hypot(x - to.x, zz - to.z) <= opts.near
      const path = api.walk.path(cellOf(e.transform), { to, goal, avoid: off, maxNodes: cfg.pathNodes })
      if (!path) return null
      return new Promise((done) => {
        walks.set(id, { path, v: 0, speed: opts.speed, lead: !!opts.lead, waiting: false, meets: !!opts.meets, off: !!opts.off, callIn: cfg.callEvery, done })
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
      if (here?.transform && Math.hypot(here.transform.x - p.x, here.transform.z - p.z) <= cfg.stop + 0.5) {
        guests.set(id, cfg.lingers)
        return here
      }
      const go = () => walk(id, cell, { speed: cfg.comeSpeed, meets: true, near: cfg.stop })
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
      guests.set(id, cfg.lingers)
      return e
    }

    /** The place they are in is the one being played: only there one walks. */
    const played = (t: { x: number; z: number }) => api.interiors.roomAt(t.x, t.z) === api.interiors.current
    const walksOffUnseen = (id: string) => {
      const t = get(id)?.transform
      return !!walks.get(id)?.off && !!t && !played(t)
    }
    api.services.provide('visitors:people', {
      get,
      look: lookOf,
      put,
      come,
      lead: (id, to, near = 0.5) => walk(id, to, { speed: cfg.leadSpeed, lead: true, near }) !== null,
      there: (id) => !walks.has(id),
      busy: (id) => staying.has(id) || inScene() || (walks.has(id) && !walksOffUnseen(id)),
      release: (id) => void staying.delete(id),
      dismiss,
    })

    // --- walking -----------------------------------------------------------------------------------
    const emotes = () => api.services.find('emotes:show') ?? null
    const pace = { speed: 0, gather: 0, turn: 0, corner: 0, arrive: 0 }
    api.systems.add({
      id: 'walk',
      phase: 'update',
      run: ({ dt }) => {
        if (!walks.size) return
        const p = player()?.transform
        pace.gather = cfg.gather
        pace.turn = cfg.turnSpeed
        pace.corner = cfg.corner
        pace.arrive = cfg.arrive
        for (const [id, w] of walks) {
          pace.speed = w.speed
          const e = get(id)
          const t = e?.transform
          if (!e || !t) {
            stopWalk(id)
            continue
          }
          if (!played(t)) continue
          if (w.lead && p) {
            const behind = Math.hypot(p.x - t.x, p.z - t.z)
            w.waiting = behind > (w.waiting ? cfg.goOnAt : cfg.waitAt)
            if (w.waiting) {
              if (w.v > 0) w.v = coast(t, w.v, pace, dt)
              else t.rotY = turnBy(t.rotY, face(e, p), cfg.turnSpeed * dt)
              if (e.biped) e.biped.speed = w.v / cfg.bipedPace
              if ((w.callIn -= dt) <= 0) {
                w.callIn = cfg.callEvery
                if (e.biped) e.biped.action = { name: 'wave', t: 0 }
                emotes()?.show(e, 'emotes:hello')
              }
              continue
            }
            w.callIn = Math.min(w.callIn, 1)
          }
          if (!w.path.length) {
            stopWalk(id)
            continue
          }
          if (w.meets && p && inScene() && Math.hypot(p.x - t.x, p.z - t.z) < cfg.noticed) {
            p.rotY = turnBy(p.rotY, Math.atan2(t.x - p.x, t.z - p.z), cfg.turnSpeed * dt)
          }
          w.v = stroll(t, w.path, w.v, pace, dt)
          t.y += (api.walk.floorAt(t.x, t.z) - t.y) * Math.min(1, dt * 12)
          if (e.biped) e.biped.speed = w.v / cfg.bipedPace
        }
      },
    })

    // --- leaving -----------------------------------------------------------------------------------
    /** Off by themselves, out of the picture if there is such a way. */
    const goOff = (id: string, p: { x: number; z: number }) => {
      const to = comeFrom(cellOf(p))
      if (to) void walk(id, to, { speed: cfg.goSpeed, near: 0.5, off: true })
    }
    let look = 0
    api.systems.add({
      id: 'leave',
      phase: 'frame',
      run: ({ dt }) => {
        if ((look -= dt) > 0) return
        look = LOOK
        if (!about.size || inScene() || api.interiors.current !== null) return
        const p = player()?.transform
        if (!p) return
        for (const id of about.keys()) {
          const t = get(id)?.transform
          if (!t || staying.has(id)) continue
          const off = Math.hypot(t.x - p.x, t.z - p.z)
          const left = guests.get(id)
          if (left === undefined ? off >= cfg.leaveDistance && !walks.has(id) && !seen(t.x, t.y, t.z) : left < 0 && off >= cfg.from && !seen(t.x, t.y, t.z)) {
            dismiss(id)
          } else if (left !== undefined && left >= 0 && !walks.has(id)) {
            guests.set(id, left - LOOK)
            if (left < LOOK) goOff(id, p)
          }
        }
      },
    })

    const clear = () => {
      for (const id of [...about.keys()]) dismiss(id)
      for (const e of [...api.entities.query('visitor')]) api.entities.despawn(e)
    }
    api.events.on('session:started', clear)
    api.onDispose(() => {
      for (const id of [...walks.keys()]) stopWalk(id)
    })

    // whoever a scene has a part for and nobody to play it
    const reg = api.findRegistry('scenes:actors')
    if (reg) {
      for (const id of Object.keys(cfg.people)) reg.register({ id: `visitors:${id}`, role: id, come: () => come(id) })
    }
  },
})
