/**
 * Living nature: fruit and oak trees (shake for fruit, chop for wood, plant fruit or saplings — they
 * grow over days, a fruit a day up to three), sticks, rocks to hit for stone and iron, daily dig spots
 * with fossils. Trees change color with the seasons. Everything advances on `time:day`, including days
 * missed while away. Trees on an expedition's islet are the same entities at the islet's coordinates.
 */
import {
  definePlugin,
  nearDrop,
  z,
  type Entity,
  type InteractionContext,
  type PluginApi,
  type RegistryEntry,
  type Season,
  registerStrings,
  t as tr,
} from '@sdk'
import { fallPose, type FallPose } from './fall'
import { DEFAULT_RULES, chop, cut, liveDay, newTree, shake, stickDue, type GrowthRules, type TreeState } from './growth'
import { cellRandom, dayRandom, firstFruit, lookAt, pickWeighted, stickFalls } from './looks'
import english from './nature.en.json'
import { Shape, treeSize } from './size'

// English under the Russian text: trees, saplings and what lies on the ground
registerStrings('en', english)

/** Trees for other plugins (an islet grows its own). */
export interface Trees {
  /** The item a kind bears, if any. */
  fruitOf(kind: string): string | undefined
  /** Put a grown wild tree in a cell, with 0…3 fruit on it; it is saved like any other. `native`: can't be felled. */
  grow(kind: string, at: { x: number; y: number; z: number }, opts?: { native?: boolean }): Entity | null
}

export interface TreeKind extends RegistryEntry {
  name: string
  fruitItem?: string
  /** Never the fruit an island is full of: a rare tree here and there. */
  exotic: boolean
  /** Grows only away from home (on an expedition's islet): at home, only where one plants it. */
  away: boolean
  /** Shaking it may bring a stick down: how likely, once a day. */
  stick?: { chance: number }
  fruitModel?: string
  sapling?: string
  /** Rigs it may look like (one by where it stands). */
  looks: string[]
  /** How often it grows wild, beside the other kinds without fruit (0 = never by itself). */
  weight: number
  /** Canopy palette per season (chars l, d, h). */
  seasons?: Partial<Record<Season, Record<string, string>>>
}

const Canopy = z.record(z.string(), z.string()).optional()
const TreeSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  fruitItem: z.string().optional(),
  exotic: z.boolean().default(false),
  away: z.boolean().default(false),
  stick: z.object({ chance: z.number().min(0).max(1) }).optional(),
  fruitModel: z.string().optional(),
  sapling: z.string().optional(),
  looks: z.array(z.string()).default([]),
  weight: z.number().min(0).default(0),
  seasons: z.object({ spring: Canopy, summer: Canopy, autumn: Canopy, winter: Canopy }).optional(),
})

declare module '@sdk' {
  interface Components {
    tree?: TreeState
    rock?: { hits: number; day: number }
    digSpot?: Record<string, never>
    /** What a felled tree leaves. */
    stump?: Record<string, never>
  }
  interface GameEvents {
    /** A blow of a shovel or an axe broke something off a rock (`at`: where it landed). */
    'nature:rock_hit': { actor: Entity; at: { x: number; y: number; z: number } }
  }
  interface Registries {
    'nature:trees': TreeKind
  }
  interface Services {
    'nature:trees': Trees
  }
}

// l, d, h: the leaves' colours; tint: how far a tree's own colours lean to `l` (0…1); fill: how full the crown is
// (0…1) — leafing out in spring, thinning in autumn, bare boughs in winter (evergreens say `fill: '1'`)
const SEASON_CANOPY: Record<Season, Record<string, string>> = {
  spring: { l: '#f7dfe6', d: '#d3a0b2', h: '#fff3f3', tint: '0.6', fill: '0.8' },
  summer: { l: '#7ab858', d: '#548c3e', h: '#a2d478', tint: '0.3', fill: '1' },
  autumn: { l: '#e69c48', d: '#c27436', h: '#f4c868', tint: '0.75', fill: '0.78' },
  // (what is white on them in winter is the snow itself)
  winter: { l: '#6f9464', d: '#4c7050', h: '#8aab78', tint: '0.3', fill: '0.3' },
}

export const Config = z.object({
  trees: z.number().int().min(0).max(300).default(48).meta({ step: 1 }),
  /** Share of wild trees (no fruit); the rest are mostly the island's native fruit. */
  oakShare: z.number().min(0).max(1).default(0.45).meta({ label: 'wild share', step: 0.05 }),
  /** Of the fruit trees, how many bear a non-native fruit. */
  foreignShare: z.number().min(0).max(1).default(0.1).meta({ label: 'foreign fruit share', step: 0.05 }),
  /** How thick a rock is to one walking past (blocks from the middle); a trunk: `shape.trunk`. */
  girth: z
    .object({
      rock: z.number().min(0.05).max(0.49).default(0.42).meta({ step: 0.01 }),
    })
    .prefault({}),
  rocks: z.number().int().min(0).max(40).default(6).meta({ step: 1 }),
  /** A shaken tree's crown: how long it sways (s), how fast (rad/s) and how far it leans (rad). */
  wobble: z
    .object({
      seconds: z.number().min(0.1).max(3).default(1.1).meta({ step: 0.05 }),
      speed: z.number().min(1).max(80).default(26).meta({ step: 1 }),
      lean: z.number().min(0).max(0.5).default(0.09).meta({ step: 0.005 }),
      /** Share of the lean the other way round, so it sways, not swings on a hinge. */
      cross: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
    })
    .default({ seconds: 1.1, speed: 26, lean: 0.09, cross: 0.45 }),
  /** What comes down from a tree: how long it falls (s), how high it hops (share of the fall), one after another (s), how far it turns over (rad). */
  fall: z
    .object({
      seconds: z.number().min(0.1).max(2).default(0.5).meta({ step: 0.05 }),
      bounce: z.number().min(0).max(0.5).default(0.07).meta({ step: 0.01 }),
      gap: z.number().min(0).max(1).default(0.12).meta({ step: 0.02 }),
      roll: z.number().min(0).max(12).default(2.4).meta({ step: 0.1 }),
    })
    .prefault({}),
  /** Snow on a crown comes down when the tree is shaken: it lies on one if it lies this deep (blocks) out from under it (`shape.snowReach`). */
  snow: z
    .object({
      deep: z.number().min(0).max(0.2).default(0.01).meta({ step: 0.005 }),
    })
    .prefault({}),
  /** Size of grown trees: blocks per voxel of the tree's model. 1/6: a grown tree is 3.7–5.2 blocks, about three
   * heights of the player (docs/20-visual-rules.md, «Масштаб»). What has to fit the tree goes with it: `shape`. */
  treeScale: z
    .number()
    .min(0.03)
    .max(0.2)
    .default(1 / 6)
    .meta({ label: 'tree scale', step: 0.005 }),
  shape: Shape,
  /** Sticks lying under the trees: so many more every morning, and no more than `max` at a time (shaken down ones too). */
  sticks: z
    .object({
      perDay: z.number().int().min(0).max(40).default(7).meta({ step: 1 }),
      max: z.number().int().min(0).max(80).default(14).meta({ step: 1 }),
      item: z.string().default('core:stick'),
      /** What each may look like. */
      models: z.array(z.string()).default(['core:stick', 'core:stick_branch', 'core:stick_log', 'core:stick_twig']),
    })
    .prefault({}),
  digSpots: z.number().int().min(0).max(30).default(4).meta({ label: 'dig spots per day', step: 1 }),
  rockHitsPerDay: z.number().int().min(1).max(20).default(5).meta({ label: 'rock hits per day', step: 1 }),
  /** Chance a hit on a rock gives iron instead of stone. */
  ironChance: z.number().min(0).max(1).default(0.2).meta({ label: 'rock iron chance', step: 0.05 }),
  /** Chance a dig spot holds a fossil (otherwise iron). */
  fossilChance: z.number().min(0).max(1).default(0.75).meta({ label: 'dig spot fossil chance', step: 0.05 }),
  daysPerStage: z.number().int().min(1).max(30).default(DEFAULT_RULES.daysPerStage).meta({ label: 'days per growth stage', step: 1 }),
  fruitDays: z.number().int().min(1).max(30).default(DEFAULT_RULES.fruitDays).meta({ label: 'days per fruit', step: 1 }),
  /** As many fruit as a tree holds (the models have three places for them). */
  fruitMax: z.number().int().min(0).max(3).default(DEFAULT_RULES.fruitMax).meta({ label: 'fruit per tree', step: 1 }),
  /** Felling a tree: so many blows of an axe by someone who has eaten (`energy`), so many portions spent. */
  fell: z
    .object({
      blows: z.number().int().min(1).max(20).default(3).meta({ step: 1 }),
      cost: z.number().int().min(0).max(10).default(1).meta({ step: 1 }),
    })
    .prefault({}),
  woodPerDay: z.number().int().min(1).max(20).default(DEFAULT_RULES.woodPerDay).meta({ label: 'wood per tree per day', step: 1 }),
})
type Config = z.infer<typeof Config>

interface Planned {
  trees: Array<{ x: number; y: number; z: number; kind: string }>
  rocks: Array<{ x: number; y: number; z: number }>
}

export default definePlugin({
  id: 'nature',
  version: '0.1.0',
  description: 'Деревья с фруктами, камни, раскопки; рост по дням и сезоны',
  dependsOn: ['terrain', 'items'],
  optionalDependsOn: ['daily', 'energy'],

  setup(api) {
    const cfg = api.config.define(Config)
    // a tree's sizes at each stage of growth, worked out again only when the panel changes them
    let grown = treeSize(cfg.treeScale, cfg.shape, 2)
    let young = treeSize(cfg.treeScale, cfg.shape, 1)
    const size = (stage: number) => (stage === 1 ? young : grown)
    api.config.onChange(() => {
      grown = treeSize(cfg.treeScale, cfg.shape, 2)
      young = treeSize(cfg.treeScale, cfg.shape, 1)
      refreshAll()
    })
    const rules = (): GrowthRules => ({ daysPerStage: cfg.daysPerStage, fruitDays: cfg.fruitDays, fruitMax: cfg.fruitMax, woodPerDay: cfg.woodPerDay })
    const kinds = api.createRegistry<TreeKind>('nature:trees', TreeSchema)
    const blocks = api.registry('blocks')
    const items = () => api.services.get('items:inventory')

    const obj = z.object({}).strict()
    api.components.define(
      'tree',
      z.object({
        kind: z.string(),
        stage: z.number().int(),
        fruit: z.number().int(),
        fruitDay: z.number(),
        growDay: z.number(),
        wood: z.number().int(),
        woodDay: z.number(),
        cuts: z.number().int().optional(),
        stickDay: z.number().optional(),
        native: z.boolean().optional(),
      }),
    )
    api.components.define('rock', z.object({ hits: z.number().int(), day: z.number() }))
    api.components.define('digSpot', obj)
    api.components.define('stump', obj)

    // Trees and rocks carry a `blocker` component: the engine makes characters walk around them.
    const blocked = {
      has: (k: string) => {
        const [x, z] = k.split(',').map(Number)
        return !!api.world.blockerAt(x!, z!)
      },
    }
    api.hooks.tap('movement:round', (r, { x, z }) => {
      if (r) return r
      const e = api.world.blockerAt(x, z)
      return e?.tree || e?.stump ? size(2).trunk : e?.rock ? cfg.girth.rock : r
    })
    const cellKey = (x: number, z: number) => `${x},${z}`
    /** On the home island (not an islet's tree). */
    const atHome = (e: { transform: { x: number; z: number } }) => !api.interiors.roomAt(e.transform.x, e.transform.z)
    const homeTrees = () => [...api.entities.query('tree', 'transform')].filter(atHome)

    // a shaken (or chopped) tree's crown sways a moment where it stands — it stays in its batch
    const wobble = new Map<Entity, number>()
    const startWobble = (e: Entity) => void wobble.set(e, clock)

    // --- looks ------------------------------------------------------------------------------
    let seasonOverride: Season | undefined
    const updateTree = (e: Entity) => {
      const t = e.tree!
      const at = e.transform
      const kind = kinds.get(t.kind)
      const season = seasonOverride ?? api.time.season
      const palette = { ...SEASON_CANOPY[season], ...kind?.seasons?.[season] }
      const fruit = kind?.fruitModel ?? 'nature:none'
      const show = (n: number) => (t.fruit >= n ? fruit : 'nature:none')
      e.model =
        t.stage === 0
          ? { shape: 'rig', ref: 'nature:sapling', size: [1, 1, 1], color: '#ccc', anchor: 'bottom', palette, instanced: true }
          : {
              shape: 'rig',
              ref: (at && kind && lookAt(kind.looks, Math.floor(at.x), Math.floor(at.z))) || 'nature:tree',
              size: [1, 1, 1],
              color: '#ccc',
              anchor: 'bottom',
              scale: size(t.stage).scale,
              palette,
              // all trees in a few draw calls (a shaken one sways in its batch: api.render.views.tilt)
              instanced: true,
              parts: { fruitA: show(1), fruitB: show(2), fruitC: show(3) },
            }
      if (t.stage > 0 && e.blobShadow) e.blobShadow.radius = size(t.stage).shade
      e.name = kind ? (t.stage < 2 ? tr('{name} (молодое)', { name: tr(kind.name) }) : tr(kind.name)) : tr('Дерево')
      api.render.views.refresh(e)
    }
    /** A stump is as big as the tree was. */
    const updateStump = (e: Entity) => {
      if (!e.model) return
      e.model.scale = cfg.treeScale
      if (e.blobShadow) e.blobShadow.radius = size(2).stumpShade
      api.render.views.refresh(e)
    }
    const refreshAll = () => {
      for (const e of api.entities.query('tree')) updateTree(e)
      for (const e of api.entities.query('stump')) updateStump(e)
    }
    api.events.on('time:season', () => {
      seasonOverride = undefined
      refreshAll()
    })
    api.events.on('seasons:cover', ({ season }) => {
      if (season !== seasonOverride) {
        seasonOverride = season
        refreshAll()
      }
    })
    api.events.on('plugin:loaded', ({ id }) => id === api.id && refreshAll())

    // A shaken tree wobbles for a moment.
    let clock = 0
    api.systems.add({
      id: 'wobble', // (on an islet too)
      phase: 'render',
      run: ({ dt }) => {
        clock += dt
        const w = cfg.wobble
        for (const [e, start] of wobble) {
          const age = clock - start
          if (age < w.seconds && api.entities.has(e)) {
            // a sway that dies down, a little round both axes so it doesn't look like a hinge
            const fade = 1 - age / w.seconds
            const a = Math.sin(age * w.speed) * w.lean * fade * fade
            api.render.views.tilt(e, 'canopy', a * w.cross, a)
            continue
          }
          wobble.delete(e)
          api.render.views.tilt(e, null)
        }
        for (const [e, f] of falling) {
          const age = clock - f.start
          const here = api.entities.has(e) // (picked up on its way down)
          if (here && !f.landed && age >= cfg.fall.seconds) {
            f.landed = true
            api.audio.play(f.sound, { at: e.transform! })
          }
          if (here && fallPose(age, f.from, cfg.fall, pose)) {
            api.render.views.offset(e, pose.x, pose.y, pose.z, pose.roll)
            continue
          }
          falling.delete(e)
          api.render.views.offset(e, null)
        }
      },
    })

    // --- things coming down from a tree ---------------------------------------------------------
    // They lie where they land from the start (saved, picked up there); only their picture falls.
    const falling = new Map<Entity, { start: number; from: FallPose; sound: string; landed: boolean }>()
    const pose: FallPose = { x: 0, y: 0, z: 0, roll: 0 }
    api.onDispose(() => {
      for (const e of falling.keys()) api.render.views.offset(e, null)
    })
    /** Where a tree's fruit hang (blocks from its foot, as it is turned). */
    const hangs = (e: Entity): Array<{ x: number; y: number; z: number }> => {
      const m = e.model
      const s = m?.scale ?? cfg.treeScale
      const c = Math.cos(e.transform!.rotY)
      const n = Math.sin(e.transform!.rotY)
      const parts =
        (m?.ref &&
          api
            .registry('rigs')
            .get(m.ref)
            ?.parts.filter((p) => p.name.startsWith('fruit'))) ||
        []
      return parts.map(({ at: [x, y, z] }) => ({ x: (c * x + n * z) * s, y: y * s, z: (c * z - n * x) * s }))
    }
    /** `count` things from a tree into the cells round it, one after another; with no room there, to `by`'s feet. */
    const bringDown = (tree: Entity, item: string, count: number, by: Entity, sound: string): Entity[] => {
      const cells = freeCellsAround(api, tree, blocked, count)
      const places = hangs(tree)
      const t = tree.transform!
      const out: Entity[] = []
      for (let i = 0; i < count; i++) {
        // hemmed in: the rest lands together, or at your feet
        const at = cells.length ? cells[i % cells.length]! : feet(by)
        const e = items().spawnDrop(item, 1, at.x + 0.5, at.y, at.z + 0.5)
        const h = places[i % Math.max(1, places.length)]
        if (h) {
          const from = { x: t.x + h.x - at.x - 0.5, y: t.y + h.y - at.y, z: t.z + h.z - at.z - 0.5, roll: cfg.fall.roll * (i % 2 ? -1 : 1) }
          falling.set(e, { start: clock + i * cfg.fall.gap, from, sound, landed: false })
          api.render.views.offset(e, from.x, from.y, from.z, from.roll)
        }
        out.push(e)
      }
      return out
    }

    /** Kinds that grow by themselves and bear nothing. */
    const wildKinds = () => kinds.all().filter((k) => !k.fruitItem && k.weight > 0)

    // --- world generation ---------------------------------------------------------------------
    let planned: Planned = { trees: [], rocks: [] }
    api.registry('worldgen').register({
      id: 'nature:scatter',
      order: 510,
      description: 'Groves of trees on grass, rocks near cliffs',
      run: (ctx) => {
        const t = ctx.data.terrain as { land: Uint8Array; river: Uint8Array; stairs?: Uint8Array; bridge?: Int16Array } | undefined
        const rng = ctx.rng('nature')
        const grove = ctx.noise('groves')
        const fruitKinds = kinds.all().filter((k) => k.fruitItem && !k.away)
        const local = fruitKinds.filter((k) => !k.exotic)
        const native = local.length ? local[Math.floor(rng() * local.length)]!.id : undefined
        const wild = wildKinds()
        const edge = api.engineConfig.placement.edge
        const stand = (x: number, z: number) => {
          const i = ctx.index(x, z)
          return ctx.waterMap[i]! > ctx.heightMap[i]! ? -1 : ctx.heightMap[i]!
        }
        const ok = (i: number, x: number, z: number) =>
          x > 2 &&
          z > 2 &&
          x < ctx.sizeX - 3 &&
          z < ctx.sizeZ - 3 &&
          blocks.isTagged(ctx.surface[i]!, '#core:grassland') &&
          !t?.river[i] &&
          !t?.stairs?.[i] &&
          !t?.bridge?.[i] &&
          ctx.waterMap[i]! <= ctx.heightMap[i]! &&
          !nearDrop(stand, x, z, edge)
        const taken = new Set<string>()
        const free = (x: number, z: number, r: number) => {
          for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (taken.has(`${x + dx},${z + dz}`)) return false
          return true
        }
        const trees: Planned['trees'] = []
        for (let tries = 0; tries < cfg.trees * 60 && trees.length < cfg.trees; tries++) {
          const x = Math.floor(rng() * ctx.sizeX)
          const z = Math.floor(rng() * ctx.sizeZ)
          const i = ctx.index(x, z)
          if (!ok(i, x, z) || !free(x, z, 1)) continue
          if (grove(x * 0.06, z * 0.06) < -0.15 && rng() < 0.85) continue // trees grow in groves
          taken.add(`${x},${z}`)
          const r = rng()
          let kind = pickWeighted(wild, rng())?.id ?? native
          if (native && r > cfg.oakShare) kind = rng() < cfg.foreignShare ? fruitKinds[Math.floor(rng() * fruitKinds.length)]!.id : native
          if (kind) trees.push({ x, y: ctx.heightMap[i]!, z, kind })
        }
        const rocks: Planned['rocks'] = []
        for (let tries = 0; tries < 4000 && rocks.length < cfg.rocks; tries++) {
          const x = Math.floor(rng() * ctx.sizeX)
          const z = Math.floor(rng() * ctx.sizeZ)
          const i = ctx.index(x, z)
          if (!ok(i, x, z) || !free(x, z, 2)) continue
          const h = ctx.heightMap[i]!
          const nearCliff = [ctx.index(x + 1, z), ctx.index(x - 1, z), ctx.index(x, z + 1), ctx.index(x, z - 1)].some((j) => ctx.heightMap[j]! >= h + 2)
          if (!nearCliff && rng() < 0.9) continue
          taken.add(`${x},${z}`)
          rocks.push({ x, y: h, z })
        }
        planned = { trees, rocks }
      },
    })

    const despawnAll = () => {
      for (const c of ['tree', 'rock', 'digSpot', 'stump'] as const)
        for (const e of [...api.entities.query(c, 'transform')]) if (atHome(e)) api.entities.despawn(e)
    }
    const trees: Trees = {
      fruitOf: (id) => kinds.get(id)?.fruitItem,
      grow(id, at, opts) {
        const kind = kinds.get(id)
        if (!kind) return null
        const fruit = kind.fruitItem ? firstFruit(api.world.seed, at.x, at.z, cfg.fruitMax) : 0
        const e = api.entities.spawn('nature:tree', {
          transform: { x: at.x + 0.5, y: at.y, z: at.z + 0.5, rotY: Math.floor(cellRandom(at.x, at.z, 2) * 4) * (Math.PI / 2) },
          tree: { ...newTree(id, api.time.dayIndex, 2, fruit, rules()), ...(opts?.native ? { native: true } : {}) },
        })
        updateTree(e)
        return e
      },
    }
    api.services.provide('nature:trees', trees)
    const spawnPlanned = () => {
      const today = api.time.dayIndex
      // The plan knows the land; what stands on it by now (buildings, the player) it doesn't. Heights
      // come from the actual world (a loaded island may differ from a fresh generation).
      const ground = (x: number, z: number) => api.placement.fits(x, z, { ground: ['#core:grassland'] })
      for (const p of planned.trees) {
        const y = ground(p.x, p.z)
        if (y !== null) trees.grow(p.kind, { x: p.x, y, z: p.z })
      }
      for (const p of planned.rocks) {
        const y = ground(p.x, p.z)
        if (y === null) continue
        api.entities.spawn('nature:rock', { transform: { x: p.x + 0.5, y, z: p.z + 0.5, rotY: api.random() * Math.PI * 2 }, rock: { hits: 0, day: today } })
      }
      spawnDigSpots()
    }

    // Dig spots: a few new ones every day, on grass or sand, deterministic per island and day.
    api.placement.mark('digSpot', 'wild')
    const spawnDigSpots = () => {
      for (const e of [...api.entities.query('digSpot')]) api.entities.despawn(e)
      const w = api.world
      const rand = dayRandom(w.seed, api.time.dayIndex)
      let placed = 0
      for (let tries = 0; tries < 2000 && placed < cfg.digSpots; tries++) {
        const x = 3 + Math.floor(rand() * (w.sizeX - 6))
        const z = 3 + Math.floor(rand() * (w.sizeZ - 6))
        const y = api.placement.fits(x, z, { ground: ['#core:grassland', '#core:beach'] })
        if (y === null) continue
        api.entities.spawn('nature:dig_spot', { transform: { x: x + 0.5, y: y + 0.01, z: z + 0.5, rotY: 0 } })
        placed++
      }
    }

    // Sticks: windfall under the trees, every morning (the same for the island and the day).
    const sticksLying = () => {
      let n = 0
      for (const e of api.entities.query('item')) if (e.item.id === cfg.sticks.item) n++
      return n
    }
    const stickLook = (e: Entity, r: number) => {
      const { models } = cfg.sticks
      if (e.model && models.length) e.model.ref = models[Math.floor(r * models.length)]!
    }
    const dropSticks = () => {
      const c = cfg.sticks
      const rand = dayRandom(api.world.seed ^ 0x571c, api.time.dayIndex)
      const under = homeTrees().sort((a, b) => a.transform.x - b.transform.x || a.transform.z - b.transform.z)
      for (let n = Math.min(c.perDay, c.max - sticksLying()); n > 0 && under.length; n--) {
        const tree = under.splice(Math.floor(rand() * under.length), 1)[0]!
        const at = freeCellsAround(api, tree, blocked, 1, undefined, rand)[0]
        if (at) stickLook(items().spawnDrop(c.item, 1, at.x + 0.5, at.y, at.z + 0.5), rand())
      }
    }
    /** A new day on the island: dig spots and sticks, once per date — once you're back, if it came while you were away from it. */
    let morningDue = false
    const morning = () => {
      morningDue = !!api.interiors.current
      if (morningDue || !api.time.claim(`nature:dig:${api.time.dayIndex}`)) return
      spawnDigSpots()
      dropSticks()
    }
    api.events.on('interior:changed', ({ id }) => id === null && morningDue && morning())

    // version 1 knew one wild kind only (the first one): some of its trees become the others
    let oneKind = false
    api.save.register<{ seeded: boolean; oneKind?: boolean; morningDue?: boolean }>({
      version: 2,
      save: () => ({ seeded: true, ...(morningDue ? { morningDue } : {}) }),
      load: (d) => {
        oneKind = !!d.oneKind
        morningDue = !!d.morningDue
      },
      migrations: { 1: (d) => ({ ...(d as { seeded: boolean }), oneKind: true }) },
    })
    const mixWild = () => {
      const wild = wildKinds()
      for (const e of api.entities.query('tree', 'transform')) {
        if (e.tree.kind !== wild[0]?.id) continue
        const x = Math.floor(e.transform.x)
        const z = Math.floor(e.transform.z)
        e.tree.kind = pickWeighted(wild, cellRandom(x, z, 1))!.id
        updateTree(e)
      }
    }
    let live = false
    api.events.on('session:started', () => {
      live = true
      // trees and stumps are saved as they were drawn: an island from before trees grew takes today's size
      refreshAll()
      if (oneKind) mixWild()
      oneKind = false
      // New island, or an older save from before this plugin existed: plant it now.
      if (!api.save.hasData && ![...api.entities.query('tree')].length) {
        spawnPlanned()
        dropSticks()
      }
    })
    api.events.on('world:generated', () => {
      if (!live) return // first generation of a session: handled on session:started
      despawnAll()
      spawnPlanned()
      dropSticks()
    })

    // --- days ----------------------------------------------------------------------------------
    api.events.on('time:day', ({ dayIndex, catchUp }) => {
      for (const e of api.entities.query('tree')) {
        const kind = kinds.get(e.tree.kind)
        if (liveDay(e.tree, dayIndex, !!kind?.fruitItem, rules())) updateTree(e)
      }
      // rocks and dig spots refill once per date: going back to a day already lived pays nothing twice
      for (const e of api.entities.query('rock')) {
        if (dayIndex <= e.rock.day) continue
        e.rock.hits = 0
        e.rock.day = dayIndex
      }
      if (!catchUp) morning()
    })

    // --- interactions ----------------------------------------------------------------------------
    const interactions = api.registry('interactions')
    const isAxe = (held: string | null) => !!held && api.registry('items').isTagged(held, '#core:axes')
    const canopyColors = (e: Entity) => {
      const p = e.model?.palette ?? SEASON_CANOPY.summer
      return [p.l, p.h].filter(Boolean) as string[]
    }
    /** Is there snow about the tree (and so on its crown)? Looked for out from under it, on four sides. */
    const snowy = (e: Entity, x: number, z: number) => {
      const r = size(e.tree?.stage ?? 2).snowReach
      const d = Math.max(
        api.render.ground.snowDepth(x + r, z),
        api.render.ground.snowDepth(x - r, z),
        api.render.ground.snowDepth(x, z + r),
        api.render.ground.snowDepth(x, z - r),
      )
      return d > cfg.snow.deep
    }
    const leaves = (e: Entity) => {
      const t = e.transform!
      const s = size(e.tree?.stage ?? 2)
      if (snowy(e, t.x, t.z)) api.fx.burst('nature:snowfall', { x: t.x, y: t.y + s.snowHeight, z: t.z })
      const colors = canopyColors(e)
      api.fx.burst('nature:leaves', { x: t.x, y: t.y + s.crown, z: t.z }, { color: colors[Math.floor(Math.random() * colors.length)] })
    }

    interactions.register({
      id: 'nature:shake',
      tags: ['core:tree_shakes'],
      entity: 'tree',
      priority: 30,
      anim: 'none',
      label: (ctx) => (ctx.target!.tree!.stage < 2 ? tr('Подрастает…') : tr('Потрясти')),
      when: (ctx) => !isAxe(ctx.held) && !(ctx.target!.tree!.stage < 2 && api.registry('items').isTagged(ctx.held ?? '', '#core:shovels')),
      run: (ctx) => {
        const e = ctx.target!
        if (e.tree!.stage < 2) return false
        startWobble(e)
        api.audio.play('nature:rustle', { at: e.transform })
        leaves(e)
        const kind = kinds.get(e.tree!.kind)
        const n = shake(e.tree!, api.time.dayIndex, rules())
        if (n && kind?.fruitItem) {
          bringDown(e, kind.fruitItem, n, ctx.actor, 'nature:fruit_drop')
          updateTree(e)
        }
        if (kind?.stick) shakeStick(e, kind.stick.chance, ctx.actor)
      },
    })
    /** A stick may come down with the leaves: not onto a littered island, nor where there's no room for it. */
    const shakeStick = (e: Entity, chance: number, by: Entity) => {
      const x = Math.floor(e.transform!.x)
      const z = Math.floor(e.transform!.z)
      if (sticksLying() >= cfg.sticks.max || !freeCellsAround(api, e, blocked, 1).length || !stickDue(e.tree!, api.time.dayIndex)) return
      if (!stickFalls(api.world.seed, api.time.dayIndex, x, z, chance)) return
      for (const s of bringDown(e, cfg.sticks.item, 1, by, 'core:drop')) stickLook(s, cellRandom(x, z, api.time.dayIndex))
    }
    interactions.register({
      id: 'nature:chop',
      tool: '#core:axes',
      entity: 'tree',
      priority: 40,
      label: tr('Рубить'),
      when: (ctx) => ctx.target!.tree!.stage === 2,
      sound: 'nature:chop',
      particles: 'nature:chips',
      run: (ctx) => {
        const e = ctx.target!
        const today = api.time.dayIndex
        startWobble(e)
        const gave = chop(e.tree!, today, rules())
        if (gave) {
          const cell = freeCellsAround(api, e, blocked, 1, ctx.actor)[0] ?? feet(ctx.actor)
          items().spawnDrop('core:wood', 1, cell.x + 0.5, cell.y, cell.z + 0.5)
        }
        if (e.tree!.native) {
          if (!gave) api.ui.toast(tr('Сегодня это дерево уже отдало всю древесину. Пусть растёт: оно здесь родное'))
          return
        }
        // one who has eaten brings it down; hungry, one only gathers its wood
        const meter = api.services.find('energy:meter') ?? null
        if (!meter || meter.eaten(ctx.actor) < cfg.fell.cost) {
          if (!gave) api.ui.toast(tr('Сегодня это дерево уже отдало всю древесину. Перекусите — и его можно будет срубить'))
          return
        }
        if (cut(e.tree!, today, cfg.fell.blows)) {
          meter.spend(ctx.actor, cfg.fell.cost)
          fell(e, ctx.actor)
        }
      },
    })
    /** Down it comes: what hung on it lies about, a stump is left. */
    const fell = (e: Entity, by: Entity) => {
      const t = { ...e.transform! }
      const fruit = kinds.get(e.tree!.kind)?.fruitItem
      const n = shake(e.tree!, api.time.dayIndex, rules())
      leaves(e)
      api.audio.play('nature:fell', { at: t })
      if (fruit) bringDown(e, fruit, n, by, 'nature:fruit_drop')
      wobble.delete(e)
      api.entities.despawn(e)
      updateStump(api.entities.spawn('nature:stump', { transform: t }))
    }
    interactions.register({
      id: 'nature:dig_stump',
      tool: '#core:shovels',
      entity: 'stump',
      priority: 40,
      label: tr('Выкопать пень'),
      sound: 'core:dig',
      particles: 'core:clods',
      run: (ctx) => api.entities.despawn(ctx.target!),
    })
    interactions.register({
      id: 'nature:dig_up',
      tool: '#core:shovels',
      entity: 'tree',
      priority: 40,
      label: tr('Выкопать'),
      when: (ctx) => ctx.target!.tree!.stage < 2,
      sound: 'core:dig',
      particles: 'core:clods',
      run: (ctx) => {
        const e = ctx.target!
        const sapling = kinds.get(e.tree!.kind)?.sapling
        api.entities.despawn(e)
        if (sapling && items().add(ctx.actor, sapling, 1) > 0) {
          items().spawnDrop(sapling, 1, ctx.x + 0.5, ctx.y + 1, ctx.z + 0.5)
        }
      },
    })

    const canPlantAt = (ctx: InteractionContext) => {
      if (ctx.entities.length || ctx.y < 0 || api.hooks.run('place:blocked', false, { x: ctx.x, y: ctx.y + 1, z: ctx.z })) return false
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (blocked.has(cellKey(ctx.x + dx, ctx.z + dz))) return false
      return api.world.getBlock(ctx.x, ctx.y + 1, ctx.z) === api.world.AIR
    }
    const plant = (ctx: InteractionContext, kindId: string) => {
      const kind = kinds.get(kindId)
      if (items().remove(ctx.actor, ctx.held!, 1) !== 1) return false
      const e = api.entities.spawn('nature:tree', {
        transform: { x: ctx.x + 0.5, y: ctx.y + 1, z: ctx.z + 0.5, rotY: 0 },
        tree: newTree(kindId, api.time.dayIndex, 0, 0, rules()),
      })
      updateTree(e)
      api.ui.toast(tr('Посажено: {v}. Подрастёт через пару дней.', { v: tr(kind?.name ?? 'дерево') }))
    }
    interactions.register({
      id: 'nature:plant_fruit',
      tool: '#core:fruits',
      block: '#core:flora_soil',
      priority: 10,
      label: tr('Посадить'),
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => canPlantAt(ctx) && !!kinds.all().find((k) => k.fruitItem === ctx.held),
      run: (ctx) => plant(ctx, kinds.all().find((k) => k.fruitItem === ctx.held)!.id),
    })
    interactions.register({
      id: 'nature:plant_sapling',
      tool: '#nature:saplings',
      block: '#core:flora_soil',
      priority: 10,
      label: tr('Посадить'),
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => canPlantAt(ctx) && !!kinds.all().find((k) => k.sapling === ctx.held),
      run: (ctx) => plant(ctx, kinds.all().find((k) => k.sapling === ctx.held)!.id),
    })

    interactions.register({
      id: 'nature:hit_rock',
      tool: '#nature:rock_tools',
      entity: 'rock',
      priority: 40,
      label: tr('Ударить'),
      sound: 'nature:rock_hit',
      particles: 'nature:rock_chips',
      run: (ctx) => {
        const rock = ctx.target!.rock!
        if (rock.day < api.time.dayIndex) {
          rock.hits = 0
          rock.day = api.time.dayIndex
        }
        if (rock.hits >= cfg.rockHitsPerDay) {
          api.ui.toast(tr('Камень на сегодня всё. Приходите завтра!'))
          return
        }
        rock.hits++
        const cell = freeCellsAround(api, ctx.target!, blocked, 1, ctx.actor)[0] ?? feet(ctx.actor)
        api.events.emit('nature:rock_hit', { actor: ctx.actor, at: { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 } })
        items().spawnDrop(api.random() < cfg.ironChance ? 'nature:iron' : 'core:stone', 1, cell.x + 0.5, cell.y, cell.z + 0.5)
      },
    })

    interactions.register({
      id: 'nature:dig_spot',
      tags: ['core:digs'],
      tool: '#core:diggers',
      entity: 'digSpot',
      priority: 60,
      label: tr('Раскопать'),
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      run: (ctx) => {
        api.entities.despawn(ctx.target!)
        const id = api.random() < cfg.fossilChance ? 'nature:fossil' : 'nature:iron'
        items().spawnDrop(id, 1, ctx.x + 0.5, ctx.y + 1, ctx.z + 0.5)
        api.fx.burst('core:sparkle', { x: ctx.x + 0.5, y: ctx.y + 1.3, z: ctx.z + 0.5 })
      },
    })

    // Morning note: dig spots and ripe fruit.
    api.findRegistry('daily:sections')?.register({
      id: 'nature:today',
      order: 30,
      line: () => {
        const spots = [...api.entities.query('digSpot')].length
        const fruit = homeTrees().filter((e) => e.tree.fruit > 0).length
        if (!spots && !fruit) return null
        const parts = [spots && tr('мест раскопок: {spots}', { spots }), fruit && tr('деревьев с фруктами: {fruit}', { fruit })].filter(Boolean) as string[]
        const text = parts.join(', ')
        return { icon: '⛏', text: text[0]!.toUpperCase() + text.slice(1) + '.' }
      },
    })

    api.commands.register({
      name: 'trees',
      description: tr('Деревья острова: сколько, каких, с фруктами'),
      run: () => {
        const by = new Map<string, { n: number; fruit: number; young: number }>()
        for (const e of homeTrees()) {
          const s = by.get(e.tree.kind) ?? { n: 0, fruit: 0, young: 0 }
          s.n++
          s.fruit += e.tree.fruit
          if (e.tree.stage < 2) s.young++
          by.set(e.tree.kind, s)
        }
        return (
          [...by]
            .map(([k, s]) =>
              tr('{v} {n} (молодых {young}), фруктов {fruit}', { v: (kinds.get(k)?.name ?? k).padEnd(10), n: s.n, young: s.young, fruit: s.fruit }),
            )
            .join('\n') || tr('деревьев нет')
        )
      },
    })
  },
})

/** The cell someone stands in. */
const feet = (e: Entity) => ({ x: Math.floor(e.transform!.x), y: e.transform!.y, z: Math.floor(e.transform!.z) })

function entitiesAt(api: PluginApi, x: number, z: number): Entity[] {
  const out: Entity[] = []
  for (const e of api.entities.query('transform')) if (Math.floor(e.transform.x) === x && Math.floor(e.transform.z) === z) out.push(e)
  return out
}

/** Free neighbour cells of an entity (prefer the side facing `towards`) for dropping things; those with flowers or someone in them last. */
function freeCellsAround(
  api: PluginApi,
  e: Entity,
  blocked: { has(k: string): boolean },
  n: number,
  towards?: Entity,
  rand: () => number = Math.random,
): Array<{ x: number; y: number; z: number }> {
  const t = e.transform!
  const cx = Math.floor(t.x)
  const cz = Math.floor(t.z)
  let dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]
  if (towards?.transform) {
    const ax = towards.transform.x - t.x
    const az = towards.transform.z - t.z
    dirs = dirs.sort((a, b) => b[0] * ax + b[1] * az - (a[0] * ax + a[1] * az))
  } else
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      const d = dirs[i]!
      dirs[i] = dirs[j]!
      dirs[j] = d
    }
  const blocks = api.registry('blocks')
  const out: Array<{ x: number; y: number; z: number }> = []
  const busy: typeof out = []
  for (const [dx, dz] of dirs) {
    if (out.length >= n) break
    const x = cx + dx
    const z = cz + dz
    const y = api.world.surfaceY(x, z)
    if (y <= 0 || blocked.has(`${x},${z}`) || Math.abs(y - t.y) > 1) continue
    if (blocks.isTagged(api.world.getBlock(x, y, z), '#core:liquid') || blocks.isTagged(api.world.getBlock(x, y - 1, z), '#core:liquid')) continue
    const there = entitiesAt(api, x, z)
    if (there.some((o) => o.item || o.tree || o.rock)) continue
    // furniture, walls, weeds, an islet's own things
    const cell = { x, y, z }
    if (api.hooks.run('movement:blocked', false, cell) || api.hooks.run('place:blocked', false, cell)) continue
    ;(there.length ? busy : out).push(cell)
  }
  return out.concat(busy).slice(0, n)
}
