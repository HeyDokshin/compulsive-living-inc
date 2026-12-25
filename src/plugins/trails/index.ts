/**
 * Trails: bare earth worn into the lawn. A new island gets a network of footpaths between the doors
 * of its buildings and the ends of its bridges; after that, the ground wears wherever people keep
 * walking (the player and the neighbours) and grass slowly grows back over what nobody walks any more.
 * The engine draws the wear on the lawn (`render.ground.layer('trails:wear', …)`); the meadow thins out on it.
 *
 * Saved: the wear and the laid trails, as runs (`wear.ts`).
 */
import { definePlugin, z, type Entity, type PluginApi } from '@sdk'
import { decodeRuns, encodeRuns } from '@shared/runs'
import { createWear, layTrails, regrow, stamp, trailNetwork, type Anchor, type Ground, type WearGrid } from './wear'

export interface TrailsWear {
  /** Wear at a column, 0 (lawn) … 1 (bare earth). */
  at(x: number, z: number): number
}

declare module '@sdk' {
  interface Services {
    'trails:wear': TrailsWear
  }
  interface GameEvents {
    /** Some ground turned bare or grew over (at most every few seconds). */
    'trails:changed': Record<string, never>
  }
}

const LAYER = 'trails:wear'

export const Config = z.object({
  /** How wide the laid trails are (blocks, across the middle), and how much cheaper an existing trail is to follow (0…1). */
  width: z.number().min(0.3).max(3).default(1.5).meta({ step: 0.05 }),
  reuse: z.number().min(0.1).max(1).default(0.45).meta({ step: 0.05 }),
  /** How much the trails avoid climbing a terrace (extra cost per step) and sand, and how much they wander. */
  climb: z.number().min(0).max(20).default(4).meta({ step: 0.5 }),
  sand: z.number().min(0).max(5).default(0.6).meta({ step: 0.1 }),
  wander: z.number().min(0).max(2).default(0.8).meta({ step: 0.05 }),
  /** How wide the wander's bends are (smaller = longer bends; per block). */
  wanderScale: z.number().min(0.02).max(2).default(0.33).meta({ label: 'wander scale', step: 0.01 }),
  /** Buildings: blockers at least this many cells big have a door that trails lead to. */
  building: z.number().int().min(2).max(64).default(6).meta({ step: 1 }),
  /** A step's wear (0…255 at its middle) and its reach (blocks). */
  step: z.number().min(0).max(255).default(5).meta({ step: 1 }),
  stepRadius: z.number().min(0.3).max(2).default(0.7).meta({ label: 'step radius', step: 0.05 }),
  /**
   * Work wears the ground too — felling, shaking, digging, the daily look into the mailbox: a deed's wear where its
   * doer stands (0…255), its reach (blocks), and how worn deeds alone can make the ground (so it grows over in days).
   */
  work: z.number().min(0).max(255).default(26).meta({ step: 1 }),
  workRadius: z.number().min(0.3).max(3).default(1.1).meta({ label: 'work radius', step: 0.05 }),
  workMost: z.number().min(0).max(255).default(176).meta({ label: 'work most', step: 1 }),
  /** What grass wins back every day (0…255) where nobody walks. */
  regrow: z.number().min(0).max(255).default(10).meta({ step: 1 }),
  /** Ground that wears (a tag) and what it turns into (a block). */
  on: z.string().default('#core:flora_soil'),
  bare: z.string().default('core:dirt'),
  /** The bare ground's colour (empty: the block's). */
  color: z.string().default('#ead6b0').meta({ color: true }),
  /** How much thinner the snow lies on a trail: it shows through (0 = not at all). */
  snowThin: z.number().min(0).max(1).default(0.88).meta({ label: 'thins snow', step: 0.05 }),
  /** Bridges and piers: their deck blocks, a tag (trails lead to both ends). */
  deck: z.string().default('#core:deck'),
})
type Config = z.infer<typeof Config>

/** Wear at which ground counts as bare (the meadow clears it). */
const BARE = 128

interface Saved {
  sizeX: number
  sizeZ: number
  wear: string
  base: string
}

export default definePlugin({
  id: 'trails',
  version: '0.1.0',
  description: 'Тропинки: протоптанная земля между дверями, растёт там, где ходят',
  dependsOn: ['terrain'],

  setup(api) {
    const cfg = api.config.define(Config)
    let grid: WearGrid | null = null
    let loaded: Saved | null = null
    /** Lay the trails on the next frame (after everything has spawned). */
    let layPending = false
    let uploadDirty = false
    let changed = false
    let sinceUpload = 0
    let sinceTold = 0

    /** The wear as a layer of the ground: bare earth on the lawn, thin snow, no grass; steps change it a little at a time. */
    const show = () => {
      if (!grid) return
      api.render.ground.layer(LAYER, {
        map: { sizeX: grid.sizeX, sizeZ: grid.sizeZ, data: grid.data },
        paint: { block: cfg.bare, on: cfg.on, color: cfg.color || undefined },
        snow: { thin: cfg.snowThin },
        bare: true,
        gradual: true,
      })
    }

    api.services.provide('trails:wear', {
      at: (x, z) => {
        if (!grid) return 0
        const cx = Math.floor(x)
        const cz = Math.floor(z)
        if (cx < 0 || cz < 0 || cx >= grid.sizeX || cz >= grid.sizeZ) return 0
        return grid.data[cx + cz * grid.sizeX]! / 255
      },
    })

    /** Lay the island's trails afresh (keeping what was worn by walking). It reads the island: never called in a room. */
    const lay = () => {
      layPending = false
      const { sizeX, sizeZ } = api.placement
      const old = grid && grid.sizeX === sizeX && grid.sizeZ === sizeZ ? grid : null
      const g = createWear(sizeX, sizeZ)
      if (old) for (let i = 0; i < g.data.length; i++) g.data[i] = Math.max(0, old.data[i]! - old.base[i]!)
      const ground = readGround(api, cfg)
      layTrails(g, trailNetwork(ground, anchors(api, cfg, ground), cfg.reuse), cfg.width, api.world.seed)
      grid = g
      show()
      changed = true
    }

    // --- walking wears the ground ----------------------------------------------------------------
    const lastCell = new WeakMap<Entity, number>()
    const walkers = api.entities.query('biped', 'transform')
    api.systems.add({
      id: 'wear',
      outdoors: true,
      phase: 'update',
      run: (ctx) => {
        if (layPending) lay()
        const g = grid
        if (!g) return
        for (const e of walkers) {
          const t = e.transform
          const cx = Math.floor(t.x)
          const cz = Math.floor(t.z)
          if (cx < 0 || cz < 0 || cx >= g.sizeX || cz >= g.sizeZ) continue
          const cell = cx + cz * g.sizeX
          if (lastCell.get(e) === cell) continue
          const first = !lastCell.has(e)
          lastCell.set(e, cell)
          if (first) continue
          if (stamp(g, t.x, t.z, cfg.step, cfg.stepRadius, BARE) > 0) changed = true
          uploadDirty = true
        }
        sinceUpload += ctx.dt
        sinceTold += ctx.dt
        if (uploadDirty && sinceUpload > 0.5) {
          uploadDirty = false
          sinceUpload = 0
          api.render.ground.layerChanged(LAYER)
        }
        if (changed && sinceTold > 3) {
          changed = false
          sinceTold = 0
          api.events.emit('trails:changed', {})
        }
      },
    })

    // --- and so does work: where somebody keeps doing things, the grass gives way ------------------------
    api.events.on('interaction:performed', ({ ctx }) => {
      const t = ctx.actor.transform
      if (!grid || !t || cfg.work <= 0 || api.interiors.current) return
      if (stamp(grid, t.x, t.z, cfg.work, cfg.workRadius, BARE, grid.data, cfg.workMost) > 0) changed = true
      uploadDirty = true
    })

    api.events.on('time:day', () => {
      if (!grid || cfg.regrow <= 0) return
      if (regrow(grid, cfg.regrow, BARE) > 0) changed = true
      uploadDirty = true
    })

    // --- islands and saves ----------------------------------------------------------------------
    api.save.register<Saved>({
      version: 1,
      save: () =>
        grid ? { sizeX: grid.sizeX, sizeZ: grid.sizeZ, wear: encodeRuns(grid.data), base: encodeRuns(grid.base) } : { sizeX: 0, sizeZ: 0, wear: '', base: '' },
      load: (d) => void (loaded = d),
    })
    let live = false
    api.events.on('session:started', () => {
      live = true
      const d = loaded
      loaded = null
      // the island's size, not the played world's: the save may have been made in a room
      const { sizeX, sizeZ } = api.placement
      const n = sizeX * sizeZ
      const data = d && d.sizeX === sizeX && d.sizeZ === sizeZ ? decodeRuns(d.wear, n) : null
      const base = data && d ? decodeRuns(d.base, n) : null
      if (data && base) {
        grid = { sizeX, sizeZ, data, base }
        show()
        changed = true
      } else layPending = true
    })
    api.events.on('world:generated', () => {
      if (!live) return
      grid = null
      layPending = true
    })
    api.config.onChange(() => {
      if (grid) layPending = true
    })
    // a new building gets its trail
    api.entities.query('blocker', 'transform').onAdded((e) => {
      if (live && grid && footprint(e) >= cfg.building) layPending = true
    })

    api.commands.register({
      name: 'trails',
      description: 'Тропинки: trails — сколько земли протоптано · trails lay — проложить заново · trails clear — зарастить всё',
      usage: '[lay|clear]',
      run: ([what]) => {
        if (what === 'lay') {
          if (api.interiors.current) return 'not from inside a room'
          grid = null
          lay()
        } else if (what === 'clear' && grid) {
          grid.data.fill(0)
          grid.base.fill(0)
          api.render.ground.layerChanged(LAYER)
          changed = true
        }
        if (!grid) return 'no trails yet'
        let bare = 0
        for (const v of grid.data) if (v >= BARE) bare++
        return `bare ground: ${bare} cells of ${grid.data.length}`
      },
    })
  },
})

function footprint(e: Entity): number {
  return (e.blocker?.w ?? 1) * (e.blocker?.d ?? 1)
}

/** The island as the trail finder sees it: where one can walk, what it costs, where one can step. */
function readGround(api: PluginApi, cfg: Config): Ground {
  const w = api.world
  const { sizeX, sizeZ } = w
  const n = sizeX * sizeZ
  const land = new Int16Array(n)
  const cost = new Float32Array(n)
  const blocks = api.registry('blocks')
  const liquid = new Set(blocks.resolve('#core:liquid').map((b) => b.id))
  const soil = new Set(blocks.resolve(cfg.on).map((b) => b.id))
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      const y = w.surfaceY(x, z)
      land[i] = y
      const top = y > 0 ? w.getBlock(x, y - 1, z) : ''
      if (y <= 0 || liquid.has(top) || liquid.has(w.getBlock(x, y, z)) || w.blockerAt(x, z)) {
        cost[i] = Infinity
        continue
      }
      // trails wander a little (a smooth bump field), keep off sand where they can
      const f = cfg.wanderScale
      const wob = Math.sin(x * f * 1.12 + w.seed) * Math.cos(z * f * 0.88 - w.seed * 0.5) * 0.5 + 0.5
      cost[i] = 1 + wob * cfg.wander + (soil.has(top) ? 0 : cfg.sand)
    }
  return {
    sizeX,
    sizeZ,
    cost: (i) => cost[i]!,
    step: (a, b) => Math.abs(land[a]! - land[b]!) <= 1,
    // up or down a terrace: trails take the long way round where it is not too long
    stepCost: (a, b) => (land[a] !== land[b] ? cfg.climb : 0),
  }
}

/** Where trails run between: in front of each building's door, and at each end of each bridge. */
function anchors(api: PluginApi, cfg: Config, g: Ground): Anchor[] {
  const out: Anchor[] = []
  const { sizeX, sizeZ } = g
  const free = (x: number, z: number) => x >= 0 && z >= 0 && x < sizeX && z < sizeZ && Number.isFinite(g.cost(x + z * sizeX))
  for (const e of api.entities.query('blocker', 'transform')) {
    if (footprint(e) < cfg.building) continue
    const t = e.transform
    const w = e.blocker.w ?? 1
    const d = e.blocker.d ?? 1
    const x0 = Math.floor(t.x - w / 2 + 0.001)
    const z0 = Math.floor(t.z - d / 2 + 0.001)
    // the door faces the building's front (+z turned by its rotation): the row of cells before it
    const fx = Math.sin(t.rotY ?? 0)
    const fz = Math.cos(t.rotY ?? 0)
    const front: number[] = []
    const ring: number[] = []
    for (let z = z0 - 1; z <= z0 + d; z++)
      for (let x = x0 - 1; x <= x0 + w; x++) {
        const inside = x >= x0 && x < x0 + w && z >= z0 && z < z0 + d
        if (inside || !free(x, z)) continue
        const corner = (x < x0 || x >= x0 + w) && (z < z0 || z >= z0 + d)
        if (corner) continue
        ring.push(x + z * sizeX)
        const ox = x < x0 ? -1 : x >= x0 + w ? 1 : 0
        const oz = z < z0 ? -1 : z >= z0 + d ? 1 : 0
        if (ox * fx + oz * fz > 0.7) front.push(x + z * sizeX)
      }
    // the middle of the front row: where the door is
    const pick = front.length ? front : ring
    if (!pick.length) continue
    const mid = pick.length >> 1
    out.push(pick.slice(Math.max(0, mid - 1), mid + 1))
  }
  // bridges: planks over water; each end is where it meets walkable land
  const w = api.world
  const seen = new Uint8Array(sizeX * sizeZ)
  const isDeck = (x: number, z: number) => {
    const y = w.surfaceY(x, z)
    return y > 0 && api.registry('blocks').isTagged(w.getBlock(x, y - 1, z), cfg.deck)
  }
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      if (seen[i] || !isDeck(x, z)) continue
      const ends: number[] = []
      const stack = [i]
      seen[i] = 1
      while (stack.length) {
        const c = stack.pop()!
        const cx = c % sizeX
        const cz = Math.floor(c / sizeX)
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = cx + dx
          const nz = cz + dz
          if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
          const j = nx + nz * sizeX
          if (seen[j]) continue
          if (isDeck(nx, nz)) {
            seen[j] = 1
            stack.push(j)
          } else if (free(nx, nz)) ends.push(j)
        }
      }
      if (ends.length) out.push(ends)
    }
  return out
}
