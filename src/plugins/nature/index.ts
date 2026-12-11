/**
 * Living nature: fruit and oak trees (shake for fruit, chop for wood, plant fruit or saplings — they
 * grow over days), rocks to hit for stone and iron, daily dig spots with fossils. Trees change color
 * with the seasons. Everything advances on `time:day`, including days missed while away.
 */
import { definePlugin, nearDrop, z, type Entity, type InteractionContext, type PluginApi, type RegistryEntry, type Season } from '@sdk'
import { DEFAULT_RULES, chop, cut, liveDay, newTree, shake, type GrowthRules, type TreeState } from './growth'
import { cellRandom, lookAt, pickWeighted } from './looks'

export interface TreeKind extends RegistryEntry {
  name: string
  fruitItem?: string
  /** Never the fruit an island is full of: a rare tree here and there. */
  exotic: boolean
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
}

// l, d, h: the leaves' colours; tint: how far a tree's own colours lean to `l` (0…1)
const SEASON_CANOPY: Record<Season, Record<string, string>> = {
  spring: { l: '#f7dfe6', d: '#d3a0b2', h: '#fff3f3', tint: '0.6' },
  summer: { l: '#7ab858', d: '#548c3e', h: '#a2d478', tint: '0.3' },
  autumn: { l: '#e69c48', d: '#c27436', h: '#f4c868', tint: '0.75' },
  // (what is white on them in winter is the snow itself)
  winter: { l: '#6f9464', d: '#4c7050', h: '#8aab78', tint: '0.3' },
}

const Config = z.object({
  trees: z.number().int().min(0).max(300).default(48).meta({ step: 1 }),
  /** Share of wild trees (no fruit); the rest are mostly the island's native fruit. */
  oakShare: z.number().min(0).max(1).default(0.45).meta({ label: 'wild share', step: 0.05 }),
  /** Of the fruit trees, how many bear a non-native fruit. */
  foreignShare: z.number().min(0).max(1).default(0.1).meta({ label: 'foreign fruit share', step: 0.05 }),
  /** How thick a trunk and a rock are to one walking past (blocks from the middle). */
  girth: z
    .object({
      trunk: z.number().min(0.05).max(0.49).default(0.26).meta({ step: 0.01 }),
      rock: z.number().min(0.05).max(0.49).default(0.42).meta({ step: 0.01 }),
    })
    .prefault({}),
  rocks: z.number().int().min(0).max(40).default(6).meta({ step: 1 }),
  /** Size of grown trees: world units per voxel of the tree rig (1/12 = character scale). */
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
  treeScale: z
    .number()
    .min(0.03)
    .max(0.2)
    .default(1 / 9)
    .meta({ label: 'tree scale', step: 0.005 }),
  /** Sticks lying under the trees: so many more every morning, and no more than `max` at a time. */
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
  daysPerStage: z.number().int().min(1).max(30).default(DEFAULT_RULES.daysPerStage).meta({ label: 'days per growth stage', step: 1 }),
  fruitDays: z.number().int().min(1).max(30).default(DEFAULT_RULES.fruitDays).meta({ label: 'days to regrow fruit', step: 1 }),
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
  optionalDependsOn: ['daily'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.config.onChange(() => refreshAll())
    const rules = (): GrowthRules => ({ daysPerStage: cfg.daysPerStage, fruitDays: cfg.fruitDays, fruitCount: 3, woodPerDay: cfg.woodPerDay })
    const kinds = api.createRegistry<TreeKind>('nature:trees', TreeSchema as never)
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
      return e?.tree || e?.stump ? cfg.girth.trunk : e?.rock ? cfg.girth.rock : r
    })
    const cellKey = (x: number, z: number) => `${x},${z}`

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
              scale: cfg.treeScale * (t.stage === 1 ? 0.6 : 1),
              palette,
              // all trees in a few draw calls (a shaken one sways in its batch: api.render.tilt)
              instanced: true,
              parts: { fruitA: show(1), fruitB: show(2), fruitC: show(3) },
            }
      e.name = kind ? (t.stage < 2 ? `${kind.name} (молодое)` : kind.name) : 'Дерево'
      api.render.refreshView(e)
    }
    const refreshAll = () => {
      for (const e of api.entities.world.with('tree')) updateTree(e)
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
      id: 'wobble',
      outdoors: true, // the island waits while you're in a room
      phase: 'render',
      run: ({ dt }) => {
        clock += dt
        const w = cfg.wobble
        for (const [e, start] of wobble) {
          const age = clock - start
          if (age < w.seconds && api.entities.world.has(e)) {
            // a sway that dies down, a little round both axes so it doesn't look like a hinge
            const fade = 1 - age / w.seconds
            const a = Math.sin(age * w.speed) * w.lean * fade * fade
            api.render.tilt(e, 'canopy', a * w.cross, a)
            continue
          }
          wobble.delete(e)
          api.render.tilt(e, null)
        }
      },
    })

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
        const fruitKinds = kinds.all().filter((k) => k.fruitItem)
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
          ctx.surface[i] === 'core:grass' &&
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
      for (const c of ['tree', 'rock', 'digSpot', 'stump'] as const) for (const e of [...api.entities.world.with(c)]) api.entities.despawn(e)
    }
    const spawnPlanned = () => {
      const today = api.time.dayIndex
      // The plan knows the land; what stands on it by now (buildings, the player) it doesn't. Heights
      // come from the actual world (a loaded island may differ from a fresh generation).
      const ground = (x: number, z: number) => api.placement.fits(x, z, { ground: ['core:grass'] })
      for (const p of planned.trees) {
        const kind = kinds.get(p.kind)
        const y = ground(p.x, p.z)
        if (y === null) continue
        const e = api.entities.spawn('nature:tree', {
          transform: { x: p.x + 0.5, y, z: p.z + 0.5, rotY: Math.floor(Math.random() * 4) * (Math.PI / 2) },
          tree: newTree(p.kind, today, 2, !!kind?.fruitItem, rules()),
        })
        updateTree(e)
      }
      for (const p of planned.rocks) {
        const y = ground(p.x, p.z)
        if (y === null) continue
        api.entities.spawn('nature:rock', { transform: { x: p.x + 0.5, y, z: p.z + 0.5, rotY: Math.random() * Math.PI * 2 }, rock: { hits: 0, day: today } })
      }
      spawnDigSpots()
    }

    // Dig spots: a few new ones every day, on grass or sand, deterministic per island and day.
    api.placement.mark('digSpot', 'wild')
    const spawnDigSpots = () => {
      for (const e of [...api.entities.world.with('digSpot')]) api.entities.despawn(e)
      const w = api.world
      let seed = (w.seed ^ Math.imul(api.time.dayIndex, 0x9e3779b1)) >>> 0
      const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
      let placed = 0
      for (let tries = 0; tries < 2000 && placed < cfg.digSpots; tries++) {
        const x = 3 + Math.floor(rand() * (w.sizeX - 6))
        const z = 3 + Math.floor(rand() * (w.sizeZ - 6))
        const y = api.placement.fits(x, z, { ground: ['core:grass', 'core:sand'] })
        if (y === null) continue
        api.entities.spawn('nature:dig_spot', { transform: { x: x + 0.5, y: y + 0.01, z: z + 0.5, rotY: 0 } })
        placed++
      }
    }

    // Sticks: windfall under the trees, every morning.
    const dropSticks = () => {
      if (api.interiors.current) return
      const c = cfg.sticks
      let lying = 0
      for (const e of api.entities.world.with('item')) if (e.item.id === c.item) lying++
      const trees = [...api.entities.world.with('tree', 'transform')]
      for (let n = Math.min(c.perDay, c.max - lying); n > 0 && trees.length; n--) {
        const tree = trees.splice(Math.floor(Math.random() * trees.length), 1)[0]!
        const at = freeCellsAround(api, tree, blocked, 1)[0]
        if (!at) continue
        const e = items().spawnDrop(c.item, 1, at.x + 0.5, at.y, at.z + 0.5)
        if (e.model && c.models.length) e.model.ref = c.models[Math.floor(Math.random() * c.models.length)]!
      }
    }

    // version 1 knew one wild kind only (the first one): some of its trees become the others
    let oneKind = false
    api.save.register<{ seeded: boolean; oneKind?: boolean }>({
      version: 2,
      save: () => ({ seeded: true }),
      load: (d) => void (oneKind = !!d.oneKind),
      migrate: (d) => ({ ...(d as { seeded: boolean }), oneKind: true }),
    })
    const mixWild = () => {
      const wild = wildKinds()
      for (const e of api.entities.world.with('tree', 'transform')) {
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
      if (oneKind) mixWild()
      oneKind = false
      // New island, or an older save from before this plugin existed: plant it now.
      if (!api.save.hasData && ![...api.entities.world.with('tree')].length) {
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
      for (const e of api.entities.world.with('tree')) {
        const kind = kinds.get(e.tree.kind)
        if (liveDay(e.tree, dayIndex, !!kind?.fruitItem, rules())) updateTree(e)
      }
      // rocks and dig spots refill once per date: going back to a day already lived pays nothing twice
      for (const e of api.entities.world.with('rock')) {
        if (dayIndex <= e.rock.day) continue
        e.rock.hits = 0
        e.rock.day = dayIndex
      }
      if (!catchUp && api.time.claim(`nature:dig:${dayIndex}`)) {
        spawnDigSpots()
        dropSticks()
      }
    })

    // --- interactions ----------------------------------------------------------------------------
    const interactions = api.registry('interactions')
    const isAxe = (held: string | null) => !!held && api.registry('items').isTagged(held, '#core:axes')
    const canopyColors = (e: Entity) => {
      const p = e.model?.palette ?? SEASON_CANOPY.summer
      return [p.l, p.h].filter(Boolean) as string[]
    }
    const leaves = (e: Entity) => {
      const t = e.transform!
      const colors = canopyColors(e)
      api.fx.burst('nature:leaves', { x: t.x, y: t.y + 1.6, z: t.z }, { color: colors[Math.floor(Math.random() * colors.length)] })
    }

    interactions.register({
      id: 'nature:shake',
      entity: 'tree',
      priority: 30,
      anim: 'none',
      label: (ctx) => (ctx.target!.tree!.stage < 2 ? 'Подрастает…' : 'Потрясти'),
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
          const cells = freeCellsAround(api, e, blocked, n)
          for (let i = 0; i < n; i++) {
            // hemmed in: the rest lands together, or at your feet
            const at = cells.length ? cells[i % cells.length]! : feet(ctx.actor)
            items().spawnDrop(kind.fruitItem, 1, at.x + 0.5, at.y, at.z + 0.5)
            api.audio.play('nature:fruit_drop', { at: { x: at.x, z: at.z } })
          }
          updateTree(e)
        }
      },
    })
    interactions.register({
      id: 'nature:chop',
      tool: '#core:axes',
      entity: 'tree',
      priority: 40,
      label: 'Рубить',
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
        // one who has eaten brings it down; hungry, one only gathers its wood
        const meter = api.services.has('energy:meter') ? api.services.get('energy:meter') : null
        if (!meter || meter.eaten(ctx.actor) < cfg.fell.cost) {
          if (!gave) api.ui.toast('Сегодня это дерево уже отдало всю древесину. Перекусите — и его можно будет срубить')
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
      const kind = kinds.get(e.tree!.kind)
      const n = shake(e.tree!, api.time.dayIndex, rules())
      leaves(e)
      api.audio.play('nature:fell', { at: t })
      const cells = n ? freeCellsAround(api, e, blocked, n) : []
      wobble.delete(e)
      api.entities.despawn(e)
      api.entities.spawn('nature:stump', { transform: t })
      const fruit = kind?.fruitItem
      if (!fruit) return
      for (let i = 0; i < n; i++) {
        const at = cells.length ? cells[i % cells.length]! : feet(by)
        items().spawnDrop(fruit, 1, at.x + 0.5, at.y, at.z + 0.5)
      }
    }
    interactions.register({
      id: 'nature:dig_stump',
      tool: '#core:shovels',
      entity: 'stump',
      priority: 40,
      label: 'Выкопать пень',
      sound: 'core:dig',
      particles: 'core:clods',
      run: (ctx) => api.entities.despawn(ctx.target!),
    })
    interactions.register({
      id: 'nature:dig_up',
      tool: '#core:shovels',
      entity: 'tree',
      priority: 40,
      label: 'Выкопать',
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
        tree: newTree(kindId, api.time.dayIndex, 0, !!kind?.fruitItem, rules()),
      })
      updateTree(e)
      api.ui.toast(`Посажено: ${kind?.name ?? 'дерево'}. Подрастёт через пару дней.`)
    }
    interactions.register({
      id: 'nature:plant_fruit',
      tool: '#core:fruits',
      block: '#core:flora_soil',
      priority: 10,
      label: 'Посадить',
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
      label: 'Посадить',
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
      label: 'Ударить',
      sound: 'nature:rock_hit',
      particles: 'nature:rock_chips',
      run: (ctx) => {
        const rock = ctx.target!.rock!
        if (rock.day < api.time.dayIndex) {
          rock.hits = 0
          rock.day = api.time.dayIndex
        }
        if (rock.hits >= cfg.rockHitsPerDay) {
          api.ui.toast('Камень на сегодня всё. Приходите завтра!')
          return
        }
        rock.hits++
        const cell = freeCellsAround(api, ctx.target!, blocked, 1, ctx.actor)[0] ?? feet(ctx.actor)
        api.events.emit('nature:rock_hit', { actor: ctx.actor, at: { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 } })
        items().spawnDrop(Math.random() < 0.2 ? 'nature:iron' : 'core:stone', 1, cell.x + 0.5, cell.y, cell.z + 0.5)
      },
    })

    interactions.register({
      id: 'nature:dig_spot',
      tool: '#core:big_shovels',
      entity: 'digSpot',
      priority: 60,
      label: 'Раскопать',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      run: (ctx) => {
        api.entities.despawn(ctx.target!)
        const id = Math.random() < 0.75 ? 'nature:fossil' : 'nature:iron'
        items().spawnDrop(id, 1, ctx.x + 0.5, ctx.y + 1, ctx.z + 0.5)
        api.fx.burst('core:sparkle', { x: ctx.x + 0.5, y: ctx.y + 1.3, z: ctx.z + 0.5 })
      },
    })

    // Morning note: dig spots and ripe fruit.
    try {
      api.registry('daily:sections').register({
        id: 'nature:today',
        order: 30,
        line: () => {
          const spots = [...api.entities.world.with('digSpot')].length
          const fruit = [...api.entities.world.with('tree')].filter((e) => e.tree.fruit > 0).length
          if (!spots && !fruit) return null
          const parts = [spots && `мест раскопок: ${spots}`, fruit && `деревьев с фруктами: ${fruit}`].filter(Boolean) as string[]
          const text = parts.join(', ')
          return { icon: '⛏', text: text[0]!.toUpperCase() + text.slice(1) + '.' }
        },
      })
    } catch {
      // no daily notes
    }

    api.commands.register({
      name: 'trees',
      description: 'Деревья острова: сколько, каких, с фруктами',
      run: () => {
        const by = new Map<string, { n: number; fruit: number; young: number }>()
        for (const e of api.entities.world.with('tree')) {
          const s = by.get(e.tree.kind) ?? { n: 0, fruit: 0, young: 0 }
          s.n++
          s.fruit += e.tree.fruit
          if (e.tree.stage < 2) s.young++
          by.set(e.tree.kind, s)
        }
        return [...by].map(([k, s]) => `${(kinds.get(k)?.name ?? k).padEnd(10)} ${s.n} (молодых ${s.young}), фруктов ${s.fruit}`).join('\n') || 'деревьев нет'
      },
    })
  },
})

/** The cell someone stands in. */
const feet = (e: Entity) => ({ x: Math.floor(e.transform!.x), y: e.transform!.y, z: Math.floor(e.transform!.z) })

function entitiesAt(api: PluginApi, x: number, z: number): Entity[] {
  const out: Entity[] = []
  for (const e of api.entities.world.with('transform')) if (Math.floor(e.transform.x) === x && Math.floor(e.transform.z) === z) out.push(e)
  return out
}

/** Free neighbour cells of an entity (prefer the side facing `towards`) for dropping things. */
function freeCellsAround(
  api: PluginApi,
  e: Entity,
  blocked: { has(k: string): boolean },
  n: number,
  towards?: Entity,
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
  } else dirs = dirs.sort(() => Math.random() - 0.5)
  const blocks = api.registry('blocks')
  const out: Array<{ x: number; y: number; z: number }> = []
  for (const [dx, dz] of dirs) {
    if (out.length >= n) break
    const x = cx + dx
    const z = cz + dz
    const y = api.world.surfaceY(x, z)
    if (y <= 0 || blocked.has(`${x},${z}`) || Math.abs(y - t.y) > 1) continue
    if (blocks.isTagged(api.world.getBlock(x, y, z), '#core:liquid') || blocks.isTagged(api.world.getBlock(x, y - 1, z), '#core:liquid')) continue
    if (entitiesAt(api, x, z).some((o) => o.item || o.tree || o.rock)) continue
    out.push({ x, y, z })
  }
  return out
}
