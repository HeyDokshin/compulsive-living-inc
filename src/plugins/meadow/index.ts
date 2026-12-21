/**
 * The living meadow: thick grass tufts on the lawns, clover in clumps, pebbles, shells on the
 * beaches, reeds in the shallows and lily pads on still water — all as instanced geometry, swaying
 * in the weather's wind and parting around whoever walks through. The grass takes the season's
 * colours, hides under the snow, and shrinks into the ground's colour as the camera pulls back.
 *
 * Grass pulled up grows back over the days, and the lawns stand taller and go to seed with the year
 * (`growth.ts`).
 *
 * The meadow follows from the world (`scatter.ts`, a hash per cell and the seed): only what was taken
 * from it (pebbles, bushes and flowers dug up; grass still growing back) and the bushes planted are saved.
 * Weeds are the weeds plugin's entities; they are drawn here, in the same grass, wind and snow.
 * How much of it is drawn is the quality level's `vegetationDensity`.
 */
import { definePlugin, z, type Entity, type InteractionContext, type PluginApi, type Season } from '@sdk'
import { cellsOf, commonKinds, growMeadow, lawnEdges, hash, Kind, kindOf, KINDS, STRIDE, Took, Top, type Meadow, type MeadowGround } from './scatter'
import { dayGrowth, grow, tallness, throughYear, type Growing } from './growth'
import {
  bloomShape,
  bushShape,
  cloverShape,
  lilyShape,
  pebbleShape,
  plumeShape,
  reedShape,
  shellShape,
  tuftShape,
  turfShape,
  weedShape,
  type Shape,
} from './shapes'

const color = () => z.string().meta({ color: true })
const Config = z.object({
  /** Tufts per lawn cell where it is thickest; patches (per block) and how much the thin parts thin out. */
  tufts: z.number().min(0).max(8).default(3.2).meta({ step: 0.1 }),
  patchScale: z.number().min(0.01).max(1).default(0.12).meta({ label: 'patch scale', step: 0.01 }),
  patchiness: z.number().min(0).max(1).default(0.55).meta({ step: 0.05 }),
  /** How much a cell's tufts gather into a clump (0 = spread evenly), and how much patches of tall grass stand out. */
  clump: z.number().min(0).max(1).default(0.55).meta({ step: 0.05 }),
  tall: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
  /** How much thicker the grass grows along the edges of a lawn (sand, banks, trails). */
  edging: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
  /** Chances per cell. */
  clover: z.number().min(0).max(1).default(0.09).meta({ step: 0.01 }),
  pebbles: z.number().min(0).max(1).default(0.055).meta({ step: 0.005 }),
  shells: z.number().min(0).max(1).default(0.07).meta({ step: 0.01 }),
  reeds: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  lilies: z.number().min(0).max(1).default(0.1).meta({ step: 0.01 }),
  /** How the grass is drawn: 'soft' — smooth blades; 'voxel' — blades of little upright boxes, `grassVoxels` to a block. */
  grass: z.enum(['soft', 'voxel']).default('soft').meta({ label: 'grass style' }),
  grassVoxels: z.number().int().min(8).max(64).default(32).meta({ label: 'grass voxels per block', step: 1 }),
  /** Blades per tuft and their height (blocks). */
  blades: z.number().int().min(2).max(12).default(7).meta({ step: 1 }),
  height: z.number().min(0.1).max(1).default(0.27).meta({ step: 0.01 }),
  reedHeight: z.number().min(0.2).max(2).default(0.95).meta({ label: 'reed height', step: 0.05 }),
  /** Sway (blocks at the tip, in a light breeze); how far around a walker the grass parts, and how much. */
  sway: z.number().min(0).max(0.5).default(0.06).meta({ step: 0.01 }),
  pushRadius: z.number().min(0.1).max(3).default(0.65).meta({ label: 'push radius', step: 0.05 }),
  pushStrength: z.number().min(0).max(2).default(1).meta({ label: 'push strength', step: 0.05 }),
  /** Screen pixels per block below which the grass has sunk into the ground, and above which it stands full. */
  fadeOut: z.number().min(0).max(200).default(12).meta({ label: 'fade out (px/block)', step: 1 }),
  fadeIn: z.number().min(0).max(200).default(24).meta({ label: 'fade in (px/block)', step: 1 }),
  /** Grass: root matches the lawn ground so tufts feel velvety, tips catch warm sunlight. */
  grassRoot: color().default('#7cad5c'),
  grassTip: z
    .object({ spring: color().default('#b4d274'), summer: color().default('#a0c460'), autumn: color().default('#d6b458'), winter: color().default('#94a060') })
    .prefault({}),
  grassDry: color().default('#d4c36e'),
  dryAmount: z.number().min(0).max(1).default(0.32).meta({ label: 'dry patches', step: 0.05 }),
  cloverColors: z.object({ root: color().default('#5b9a42'), tip: color().default('#92c966') }).prefault({}),
  stone: z.object({ root: color().default('#8c8880'), tip: color().default('#d4cfc4') }).prefault({}),
  shell: z.object({ root: color().default('#e7b9a2'), tip: color().default('#fbefe4') }).prefault({}),
  reed: z.object({ root: color().default('#5e8b46'), tip: color().default('#bfcc7e'), head: color().default('#7a4a2b') }).prefault({}),
  lily: z
    .object({
      root: color().default('#4c944c'),
      tip: color().default('#8dc870'),
      /** Models they look like, and how many of them (neighbours in the list) float in one place. */
      models: z
        .array(z.string())
        .default([
          'meadow:lily_raft',
          'meadow:lily_pad',
          'meadow:lily_bloom',
          'meadow:lily_round',
          'meadow:lily_wide',
          'meadow:lily_buds',
          'meadow:lily_double',
        ]),
      kinds: z.number().int().min(1).max(16).default(3).meta({ step: 1 }),
    })
    .prefault({}),
  /** Bushes: chance per lawn cell at the foot of a terrace, by a tree, rock or house, and in the open (in patches). */
  bushes: z
    .object({
      edge: z.number().min(0).max(1).default(0.34).meta({ step: 0.01 }),
      near: z.number().min(0).max(1).default(0.16).meta({ step: 0.01 }),
      field: z.number().min(0).max(0.2).default(0.03).meta({ step: 0.002 }),
      /** …and where the lawn ends: beside paths, trails, sand and banks. */
      border: z.number().min(0).max(1).default(0.18).meta({ step: 0.01 }),
      root: color().default('#508236'),
      tip: color().default('#8fc056'),
      /** Some lean to this (flowering, or yellower). */
      alt: color().default('#b7cf68'),
      sway: z.number().min(0).max(0.3).default(0.025).meta({ step: 0.005 }),
      /** Models they look like (`mesh` ones; one each by chance). Empty: the drawn shape. */
      models: z
        .array(z.string())
        .default([
          'meadow:shrub',
          'meadow:camellia',
          'meadow:hosta',
          'meadow:topiary',
          'meadow:shrub_small',
          'meadow:dracaena',
          'meadow:jasmine',
          'meadow:rosette',
          'meadow:sagebrush',
          'meadow:bromeliad',
        ]),
      /** How many of them (neighbours in the list) grow in one place: a region this large (blocks), as each is drawn again for its shadow. */
      kinds: z.number().int().min(1).max(16).default(3).meta({ step: 1 }),
      region: z.number().int().min(8).max(128).default(32).meta({ step: 8 }),
    })
    .prefault({}),
  /** Wildflowers: the share of the lawn in their patches, flowers per cell there, how much a patch mixes colours, their height and colours. */
  blooms: z
    .object({
      share: z.number().min(0).max(1).default(0.42).meta({ step: 0.01 }),
      per: z.number().min(0).max(5).default(1.7).meta({ step: 0.1 }),
      /** More of them in each cell that has any (each cell gives one to dig up, so clumps make nobody richer). */
      clump: z.number().min(0).max(4).default(1.4).meta({ step: 0.1 }),
      /** More of them per cell where the lawn ends: beside paths, trails, sand and banks. */
      border: z.number().min(0).max(5).default(0.4).meta({ step: 0.1 }),
      mix: z.number().min(0).max(1).default(0.25).meta({ step: 0.05 }),
      /** How far the mixed ones stray from the patch's own (a share of the list). */
      stray: z.number().min(0).max(1).default(0.3).meta({ step: 0.05 }),
      height: z.number().min(0.05).max(0.8).default(0.22).meta({ step: 0.01 }),
      stem: color().default('#6ca444'),
      leaf: color().default('#95ca64'),
      colors: z.array(color()).length(4).default(['#fcf8ee', '#ffd96a', '#f5a8c2', '#bfb0f2']),
      /** Models, in place of the four colours. */
      models: z
        .array(z.string())
        .default([
          'meadow:primrose',
          'meadow:rose',
          'meadow:buttercup',
          'meadow:orchid',
          'meadow:zinnia',
          'meadow:hibiscus',
          'meadow:sunflower',
          'meadow:lavender',
          'meadow:starflower',
          'meadow:strelitzia',
        ]),
      /** How many of them grow in one place (a `region`): the commonest there. */
      kinds: z.number().int().min(1).max(16).default(3).meta({ step: 1 }),
    })
    .prefault({}),
  /** Weeds (the `weed` entities of the weeds plugin, drawn here like the rest of the lawn): soft, compact, hidden under snow. */
  weeds: z
    .object({
      height: z.number().min(0.1).max(1.2).default(0.36).meta({ step: 0.01 }),
      stalks: z.number().int().min(0).max(5).default(2).meta({ step: 1 }),
      root: color().default('#6b9d42'),
      tip: color().default('#9dc462'),
      autumn: color().default('#bfa654'),
      head: color().default('#f5f0e2'),
      sway: z.number().min(0).max(0.3).default(0.04).meta({ step: 0.005 }),
      models: z.array(z.string()).default(['meadow:weed', 'meadow:weed_dark']),
    })
    .prefault({}),
  /** Short grass all over the lawns: blades per cell at full vegetation (none at the lowest), their height, and through the year (a share of it, in the middle of each month). */
  turf: z
    .object({
      blades: z.number().int().min(0).max(64).default(24).meta({ step: 1 }),
      /** Vegetation density up to which there is none, and from which there is all of it. */
      from: z.number().min(0).max(2).default(0.3).meta({ step: 0.05 }),
      full: z.number().min(0).max(2).default(1.25).meta({ step: 0.05 }),
      height: z.number().min(0.02).max(0.6).default(0.16).meta({ step: 0.01 }),
      year: z.array(z.number().min(0).max(2)).length(12).default([0.5, 0.5, 0.65, 0.85, 1, 1.1, 1.15, 1.1, 1, 0.85, 0.7, 0.55]),
    })
    .prefault({}),
  /** Grass gone to seed: the share of the lawn (in the middle of each month), its height and the colour of its heads. */
  plumes: z
    .object({
      year: z.array(z.number().min(0).max(1)).length(12).default([0, 0, 0.01, 0.06, 0.14, 0.24, 0.32, 0.36, 0.3, 0.2, 0.1, 0.02]),
      height: z.number().min(0.1).max(1.5).default(0.52).meta({ step: 0.02 }),
      head: color().default('#d8c48a'),
    })
    .prefault({}),
  /** Grass pulled up comes back: how much of it a day by season, how many times faster after rain, and how long new blades take to rise in the morning (seconds). */
  growth: z
    .object({
      perDay: z
        .object({
          spring: z.number().min(0).max(1).default(0.34),
          summer: z.number().min(0).max(1).default(0.25),
          autumn: z.number().min(0).max(1).default(0.17),
          winter: z.number().min(0).max(1).default(0),
        })
        .prefault({}),
      rain: z.number().min(1).max(4).default(1.6).meta({ step: 0.1 }),
      rise: z.number().min(0).max(120).default(20).meta({ step: 1 }),
    })
    .prefault({}),
  /** Below this vegetation density (the quality level's) plants are drawn by their light copies, where they have one. */
  lightBelow: z.number().min(0).max(2).default(1.5).meta({ label: 'light copies below', step: 0.05 }),
  /** Region size (blocks) of the grass/meadow meshes: whole regions off screen are skipped. */
  region: z.number().int().min(8).max(128).default(16).meta({ step: 8 }),
  regionSparse: z.number().int().min(8).max(128).default(48).meta({ label: 'region of sparse plants', step: 8 }),
  /** Top blocks that make a lawn, and a beach. */
  lawn: z.string().default('#core:flora_soil'),
  beach: z.string().default('#core:beach'),
  /** What lies or grows there becomes: a pebble, a shell, a bush dug up, flowers dug up (one of these). */
  stoneItem: z.string().default('core:stone'),
  shellItem: z.string().default('core:shell'),
  bushItem: z.string().default('meadow:bush'),
  flowerItems: z.string().default('#garden:wild'),
  /** Snow deeper than this (blocks) hides what lies on the ground. */
  underSnow: z.number().min(0).max(1).default(0.03).meta({ label: 'hidden under snow', step: 0.01 }),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'meadow',
  version: '0.1.0',
  description: 'Живой луг: трава, клевер, камешки, ракушки, тростник и кувшинки',
  dependsOn: ['terrain'],
  optionalDependsOn: ['seasons', 'trails', 'items', 'weeds', 'weather'],

  setup(api) {
    const cfg = api.config.define(Config)
    const view = new MeadowView(api, cfg, () => soon())
    /** Cell → what was taken there (`Took` flags), and where bushes were planted. */
    const took = new Map<number, number>()
    const planted = new Set<number>()
    const growing: Growing = new Map()
    /** Cells whose grass grew last night, and what share of its height that was. */
    const fresh = new Map<number, number>()
    let cells: Uint8Array | undefined
    const shells = new Set<number>()
    const cellKey = (x: number, z: number) => x * 65536 + z
    let meadow: Meadow | undefined
    let ground: MeadowGround | undefined
    let dirty = true
    /** Look again where the lawns end: on coming to the island and each morning, so that nothing springs up beside a path as it is laid. */
    let settle = true
    let taken: Uint8Array | undefined
    let density = -1

    api.save.register<MeadowSave>({
      version: 3,
      save: () => ({ took: [...took], planted: [...planted], growing: [...growing].map(([k, v]) => [k, Math.round(v * 1000) / 1000]) }),
      migrate: migrateMeadow,
      load: (d) => {
        growing.clear()
        for (const [k, v] of d.growing) growing.set(k, v)
        took.clear()
        for (const [k, flags] of d.took) took.set(k, flags)
        planted.clear()
        for (const k of d.planted) planted.add(k)
        dirty = settle = true
      },
    })

    const rebuild = () => {
      dirty = false
      density = api.render.vegetationDensity
      view.loadPacks()
      ground = readGround(api, cfg, took, planted, growing, ground)
      if (settle || !ground.edges) {
        settle = false
        taken = standing(api, ground, taken)
        ground.edges = lawnEdges(ground, taken, ground.edges)
      }
      const date = api.time.now()
      view.turf(density)
      meadow = growMeadow(
        ground,
        api.world.seed,
        {
          ...cfg,
          density,
          bushEdge: cfg.bushes.edge,
          bushNear: cfg.bushes.near,
          bushField: cfg.bushes.field,
          bloomShare: cfg.blooms.share,
          bloomPer: cfg.blooms.per,
          bloomMix: cfg.blooms.mix,
          bloomStray: cfg.blooms.stray,
          bloomClump: cfg.blooms.clump,
          borderBush: cfg.bushes.border,
          borderBloom: cfg.blooms.border,
          turf: view.turfBlades > 0 ? throughYear(cfg.turf.year, date.month, date.day) : 0,
          plumes: throughYear(cfg.plumes.year, date.month, date.day),
        },
        meadow,
      )
      cells = cellsOf(meadow, ground.sizeX, ground.sizeZ, cells)
      shells.clear()
      const lying = meadow.items[Kind.Shell]!
      for (let i = 0; i < meadow.counts[Kind.Shell]!; i++) shells.add(cellKey(Math.floor(lying[i * STRIDE]!), Math.floor(lying[i * STRIDE + 2]!)))
      view.build(meadow, fresh)
    }
    const take = (x: number, z: number, what: number) => {
      const k = cellKey(x, z)
      if (what & Took.Grass) growing.set(k, 0)
      const rest = what & ~Took.Grass
      if (rest) took.set(k, (took.get(k) ?? 0) | rest)
      if (what & Took.Bush) planted.delete(k)
      dirty = true
    }
    /** Is there any of it to take in that cell (outdoors, not under snow or a building)? */
    const grows = (x: number, z: number, what: number) =>
      !dirty &&
      !api.interiors.current &&
      !!cells &&
      !!ground &&
      x >= 0 &&
      z >= 0 &&
      x < ground.sizeX &&
      z < ground.sizeZ &&
      (cells[x + z * ground.sizeX]! & what) !== 0 &&
      !api.world.blockerAt(x, z) &&
      api.render.snowDepth(x + 0.5, z + 0.5) <= cfg.underSnow
    /** Cells with flowers to dig up. */
    const flowering = () => cells?.reduce((n, c) => n + (c & Took.Bloom ? 1 : 0), 0) ?? 0
    /** Into the pockets; false (with a word about it) if they are full. */
    const pocket = (actor: Entity, id: string): boolean => {
      if (!api.services.has('items:inventory') || !api.registry('items').has(id)) return true
      if (api.services.get('items:inventory').add(actor, id, 1) === 0) return true
      api.ui.toast('Карманы полны')
      return false
    }
    let rebuildDelay = 0
    api.systems.add({
      id: 'grow',
      outdoors: true, // the island's meadow: worked out when one is on the island
      phase: 'render',
      run: ({ dt }) => {
        if (dirty) {
          if (rebuildDelay > 0) rebuildDelay -= dt
          if (rebuildDelay <= 0 || density !== api.render.vegetationDensity) {
            rebuildDelay = 0
            rebuild()
          }
        } else if (density !== api.render.vegetationDensity) {
          rebuild()
        }
        view.frame(dt)
      },
    })
    const soon = () => {
      dirty = true
      rebuildDelay = 0
    }
    const blockSoon = () => {
      dirty = true
      if (rebuildDelay <= 0) rebuildDelay = 0.2
    }
    api.events.on('world:generated', () => {
      took.clear()
      planted.clear()
      growing.clear()
      settle = true
      soon()
    })
    api.events.on('session:started', () => {
      settle = true
      soon()
    })
    // the grass grows overnight (also the nights one was away; a date set back takes nothing)
    api.events.on('time:day', ({ dayIndex, date, back }) => {
      settle = true
      soon()
      if (back) return
      const rained = api.services.has('weather:forecast') && api.services.get('weather:forecast').rainedOn(dayIndex - 1)
      fresh.clear()
      for (const [k, v] of growing) fresh.set(k, v)
      grow(growing, dayGrowth(cfg.growth, date.season, rained))
      for (const [k, was] of fresh) fresh.set(k, 1 - tallness(was) / Math.max(0.01, tallness(growing.get(k) ?? 1)))
      view.morning()
    })
    api.events.on('content:loaded', () => view.loadPacks())
    api.events.on('world:blockChanged', blockSoon)
    api.events.on('trails:changed', soon)
    const solid = api.entities.world.with('blocker', 'transform')
    const onBuilding = (e: { blocker?: { w?: number; d?: number } }) => {
      if (e.blocker && (e.blocker.w ?? 1) * (e.blocker.d ?? 1) > 1) blockSoon()
    }
    const offSolidAdd = solid.onEntityAdded.subscribe(onBuilding)
    const offSolidRemove = solid.onEntityRemoved.subscribe(onBuilding)
    api.onDispose(() => {
      offSolidAdd()
      offSolidRemove()
    })

    // Pick up grass tufts on lawns as weeds to tidy up the island (empty hand).
    api.registry('interactions').register({
      id: 'meadow:pull_grass',
      tool: null,
      block: '#core:flora_soil',
      priority: 25,
      anim: 'pickup',
      sound: 'weeds:pull',
      particles: 'weeds:pull',
      label: 'Выдернуть траву',
      when: (ctx) => grows(ctx.x, ctx.z, Took.Grass),
      run: (ctx) => {
        if (!pocket(ctx.actor, 'weeds:weeds')) return false
        take(ctx.x, ctx.z, Took.Grass)
      },
    })
    const isShell = (ctx: InteractionContext) => shells.has(cellKey(ctx.x, ctx.z))
    api.registry('interactions').register({
      id: 'meadow:pick_stone',
      tool: null,
      priority: 27,
      anim: 'pickup',
      sound: 'core:pickup',
      label: (ctx) => (isShell(ctx) ? 'Поднять ракушку' : 'Поднять камешек'),
      when: (ctx) => grows(ctx.x, ctx.z, Took.Stone),
      run: (ctx) => {
        if (!pocket(ctx.actor, isShell(ctx) ? cfg.shellItem : cfg.stoneItem)) return false
        take(ctx.x, ctx.z, Took.Stone)
      },
    })
    api.registry('interactions').register({
      id: 'meadow:dig_bush',
      tool: '#core:shovels',
      priority: 30,
      label: 'Выкопать куст',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => !ctx.entities.length && grows(ctx.x, ctx.z, Took.Bush),
      run: (ctx) => {
        if (!pocket(ctx.actor, cfg.bushItem)) return false
        take(ctx.x, ctx.z, Took.Bush)
      },
    })
    api.registry('interactions').register({
      id: 'meadow:dig_bloom',
      tool: '#core:shovels',
      priority: 28,
      label: 'Выкопать цветы',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => !ctx.entities.length && grows(ctx.x, ctx.z, Took.Bloom),
      run: (ctx) => {
        // a bed flower of whatever grew there (which one follows from the cell)
        const flowers = api.registry('items').resolve(cfg.flowerItems)
        const id = flowers[Math.floor(hash(ctx.x, ctx.z, 170, api.world.seed) * flowers.length)]?.id
        if (id && !pocket(ctx.actor, id)) return false
        take(ctx.x, ctx.z, Took.Bloom)
      },
    })
    api.registry('interactions').register({
      id: 'meadow:plant_bush',
      tool: '#meadow:bushes',
      block: cfg.lawn,
      priority: 26,
      label: 'Посадить куст',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) =>
        !api.interiors.current &&
        !ctx.entities.length &&
        !planted.has(cellKey(ctx.x, ctx.z)) &&
        !grows(ctx.x, ctx.z, Took.Bush) &&
        !api.world.blockerAt(ctx.x, ctx.z) &&
        !api.hooks.run('place:blocked', false, { x: ctx.x, y: ctx.y + 1, z: ctx.z }) &&
        api.world.getBlock(ctx.x, ctx.y + 1, ctx.z) === api.world.AIR,
      run: (ctx) => {
        if (api.services.get('items:inventory').remove(ctx.actor, ctx.held!, 1) !== 1) return false
        planted.add(cellKey(ctx.x, ctx.z))
        dirty = true
      },
    })
    // Pulling a weed entity also clears any meadow grass tufts on that same cell
    api.events.on('interaction:performed', ({ id, ctx }) => {
      if (id !== 'weeds:pull') return
      take(ctx.x, ctx.z, Took.Grass)
    })
    api.config.onChange(() => {
      view.reshape()
      soon()
    })
    api.events.on('interior:changed', ({ id }) => view.setVisible(!id))
    api.events.on('time:season', ({ season }) => view.season(season))

    api.commands.register({
      name: 'meadow',
      description: 'Сколько на лугу пучков травы, клевера, камешков, ракушек, тростника и кувшинок',
      run: () =>
        meadow
          ? `tufts ${meadow.counts[Kind.Tuft]}, clover ${meadow.counts[Kind.Clover]}, pebbles ${meadow.counts[Kind.Pebble]}, shells ${meadow.counts[Kind.Shell]}, reeds ${meadow.counts[Kind.Reed]}, lilies ${meadow.counts[Kind.Lily]}, bushes ${meadow.counts[Kind.Bush]}, flowers ${meadow.counts[Kind.Bloom]} in ${flowering()} cells, turf ${meadow.counts[Kind.Turf]} × ${view.turfBlades} blades, gone to seed ${meadow.counts[Kind.Plume]}, growing back ${growing.size}`
          : 'no meadow yet',
    })
  },
})

/** Few and simple: clover, reeds, grass gone to seed. */
const SPARSE: ReadonlySet<Kind> = new Set([Kind.Clover, Kind.Reed, Kind.Plume])

interface MeadowSave {
  took: Array<[number, number]>
  planted: number[]
  growing: Array<[number, number]>
}

/** v1: cells bared of everything that grew there; v2: pulled grass stayed away for good — now it starts to grow back. */
export function migrateMeadow(data: unknown, from: number): MeadowSave {
  const d = data as { trimmed?: number[]; took?: Array<[number, number]>; planted?: number[] }
  const took = from < 2 ? (d.trimmed ?? []).map((k) => [k, Took.All] as [number, number]) : (d.took ?? [])
  return {
    took: took.map(([k, flags]) => [k, flags & ~Took.Grass] as [number, number]).filter(([, flags]) => flags !== 0),
    planted: d.planted ?? [],
    growing: took.filter(([, flags]) => flags & Took.Grass).map(([k]) => [k, 0]),
  }
}

/** Cells where something stands or lies (flowers, things, furniture): all but those who walk and fly. */
function standing(api: PluginApi, g: MeadowGround, out?: Uint8Array): Uint8Array {
  const n = g.sizeX * g.sizeZ
  const taken = out && out.length === n ? out.fill(0) : new Uint8Array(n)
  for (const e of api.entities.world.with('transform')) {
    if (e.biped || e.balloon) continue
    const x = Math.floor(e.transform.x)
    const z = Math.floor(e.transform.z)
    if (x >= 0 && z >= 0 && x < g.sizeX && z < g.sizeZ) taken[x + z * g.sizeX] = 1
  }
  return taken
}

/** The island's columns as the meadow reads them (reusing `out`'s arrays when the size matches). */
function readGround(
  api: PluginApi,
  cfg: Config,
  took: ReadonlyMap<number, number>,
  planted: ReadonlySet<number>,
  growing: Growing,
  out?: MeadowGround,
): MeadowGround {
  const w = api.world
  const { sizeX, sizeZ } = w
  const n = sizeX * sizeZ
  const g: MeadowGround =
    out && out.sizeX === sizeX && out.sizeZ === sizeZ
      ? out
      : {
          sizeX,
          sizeZ,
          land: new Int16Array(n),
          top: new Uint8Array(n),
          surface: new Int16Array(n),
          blocked: new Uint8Array(n),
          took: new Uint8Array(n),
          planted: new Uint8Array(n),
          grown: new Uint8Array(n),
          worn: new Uint8Array(n),
        }
  const trails = api.services.has('trails:wear') ? api.services.get('trails:wear') : null
  const blocks = api.registry('blocks')
  const liquid = new Set(blocks.resolve('#core:liquid').map((b) => b.id))
  const lawn = new Set(blocks.resolve(cfg.lawn).map((b) => b.id))
  const beach = new Set(blocks.resolve(cfg.beach).map((b) => b.id))
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      const y = w.surfaceY(x, z)
      g.land[i] = y
      g.surface[i] = 0
      g.blocked![i] = w.blockerAt(x, z) ? 1 : 0
      g.took![i] = took.get(x * 65536 + z) ?? 0
      g.grown![i] = Math.round((growing.get(x * 65536 + z) ?? 1) * 255)
      g.planted![i] = planted.has(x * 65536 + z) ? 1 : 0
      g.worn![i] = trails ? Math.round(trails.at(x, z) * 255) : 0
      let top = y
      while (top < w.height && liquid.has(w.getBlock(x, top, z))) top++
      if (top > y) {
        g.top[i] = Top.Water
        g.surface[i] = top
        continue
      }
      const id = y > 0 ? w.getBlock(x, y - 1, z) : ''
      g.top[i] = lawn.has(id) ? Top.Lawn : beach.has(id) ? Top.Sand : Top.None
    }
  return g
}

type THREE = PluginApi['render']['three']
type InstancedMesh = InstanceType<THREE['InstancedMesh']>
/** A mesh whose plants the snow can bury: all of them, and which are drawn now. */
interface Covered {
  mesh: InstancedMesh
  at: Float32Array
  tint: Float32Array
  shown: Uint8Array
}
/** Plants looked at in one frame after the snow changes. */
const COVERED_A_FRAME = 6000
type Geometry = NonNullable<ConstructorParameters<THREE['InstancedMesh']>[0]>
type Material = InstanceType<THREE['MeshLambertMaterial']>
type Vec3 = InstanceType<THREE['Vector3']>
type Color = InstanceType<THREE['Color']>
type Texture = InstanceType<THREE['Texture']>

/** One way a kind of plant looks: its shape and what it is drawn with. */
interface Variant {
  geo: Geometry
  mat: Material
}

/** Walkers the grass parts around (the nearest to the camera's focus). */
const PUSHERS = 8

const VERTEX_DECLS = `
attribute float bend;
attribute float shade;
uniform vec3 uRoot;
uniform vec3 uTip;
uniform vec3 uAlt;
uniform vec3 uHeads[4];
uniform float uAltAmount;
uniform float uSwayAmp;
uniform float uGrow;
uniform float uRise;
uniform vec4 uPush[${PUSHERS}];
`

const VERTEX_BODY = `
{
  // per instance: r = tint (dry/lush, light/dark), g = a steady random number
  vec3 inst = vec3(0.5, 0.5, 0.0);
  #ifdef USE_INSTANCING_COLOR
    inst = instanceColor.rgb;
  #endif
  vec3 base = instanceMatrix[3].xyz;
  // far view sinks grass into the ground; snow hiding is handled spatially by stylize({ hideUnderSnow })
  float grow = uGrow;
  #ifdef MEADOW_TURF
    // (a whole cell of it: how tall is its own number)
    grow *= inst.g;
  #endif
  // what grew overnight rises in the morning
  grow *= 1.0 - inst.b * (1.0 - uRise);
  transformed.y *= grow;
  #ifndef MEADOW_TURF
  transformed.xz *= mix(1.0, grow, 0.5);
  #endif
  vec3 off = vec3(0.0);
  float b2 = bend * bend;
  // wind: a sway, and the island's gusts rolling across (the grass answers after the crowns)
  float ph = uTime * 1.9 + base.x * 0.45 + base.z * 0.31;
  float gust = windGain(base.xz, WIND_GRASS_DELAY);
  float w = uWind * uSwayAmp * b2 * gust * grow;
  off.x += (sin(ph) * 0.6 + 0.45) * w;
  off.z += cos(ph * 0.83) * 0.45 * w;
  // walkers part the grass and press it down
  float press = 0.0;
  for (int i = 0; i < ${PUSHERS}; i++) {
    vec4 pu = uPush[i];
    if (pu.w <= 0.0) continue;
    vec2 d = base.xz - pu.xy;
    float dist = length(d);
    float k = (1.0 - smoothstep(pu.z * 0.25, pu.z, dist)) * pu.w;
    off.xz += (dist > 1e-3 ? d / dist : vec2(0.0)) * k * 0.22 * bend;
    press = max(press, k);
  }
  transformed.y *= 1.0 - 0.55 * press * bend;
  // into the instance's own frame (it is only turned and scaled evenly)
  mat3 im = mat3(instanceMatrix);
  transformed += transpose(im) * off / dot(im[0], im[0]);
  // colour: root matches lawn, tip leans warm sunlit or dry
  vec3 tip = mix(uTip, uAlt, smoothstep(0.55, 0.9, inst.r) * uAltAmount);
  // heads (petals, seed heads): one of four colours by the tint
  vMeadowColor = shade < 0.0 ? uHeads[int(clamp(inst.r, 0.0, 0.999) * 4.0)] : mix(uRoot, tip, shade) * (0.94 + 0.12 * inst.r);
  vMeadowTip = max(0.0, shade);
}
`

interface KindLook {
  root: Color
  tip: Color
  alt: Color
  /** Four head colours (the same four for most kinds). */
  heads: Color[]
  altAmount: number
  sway: number
}

class MeadowView {
  private T: THREE
  private geometries: Geometry[] = []
  private materials: Material[] = []
  private looks: KindLook[] = []
  private meshes: InstancedMesh[] = []
  /** Meshes of what the snow covers: those under it are left out, a few meshes a frame when the snow changes. */
  private covered: Covered[] = []
  private coveredAt = 0
  private snowSeen = -1
  private visible = true
  private shared = {
    uGrow: { value: 1 },
    uRise: { value: 1 },
    uPush: { value: new Float32Array(PUSHERS * 4) },
  }
  private seasonNow: Season
  private walkers
  private focus: Vec3
  private weedLook: KindLook
  private weedMat: Material
  private weedGeo: Geometry | null = null
  private weedMeshes: InstancedMesh[] = []
  /** Plants drawn from models (`models` in the config), once they are loaded. */
  private packs = new Map<Kind | 'weed', Variant[]>()
  private packLooks = new Map<Kind | 'weed', KindLook>()
  private packKey = ''
  private weedsDirty = true
  private weeds

  constructor(
    private api: PluginApi,
    private cfg: Config,
    /** The plants look different now: build them again. */
    private changed: () => void,
  ) {
    this.T = api.render.three
    this.seasonNow = api.time.season
    this.walkers = api.entities.world.with('biped', 'transform')
    this.focus = new this.T.Vector3()
    for (let k = 0; k < KINDS; k++) {
      const look: KindLook = {
        root: new this.T.Color(),
        tip: new this.T.Color(),
        alt: new this.T.Color(),
        heads: [0, 1, 2, 3].map(() => new this.T.Color()),
        altAmount: 0,
        sway: 0,
      }
      this.looks.push(look)
      const hideUnderSnow = this.sinks(k)
      this.materials.push(this.material(look, hideUnderSnow, null, k === Kind.Bush, k === Kind.Turf))
    }
    this.weedLook = {
      root: new this.T.Color(),
      tip: new this.T.Color(),
      alt: new this.T.Color(),
      heads: [0, 1, 2, 3].map(() => new this.T.Color()),
      altAmount: 0,
      sway: 0,
    }
    this.weedMat = this.material(this.weedLook, true)
    this.weeds = api.entities.world.with('weed', 'transform')
    const offAdd = this.weeds.onEntityAdded.subscribe(() => void (this.weedsDirty = true))
    const offRemove = this.weeds.onEntityRemoved.subscribe(() => void (this.weedsDirty = true))
    this.reshape()
    api.onDispose(() => {
      offAdd()
      offRemove()
      this.clear()
      this.clearWeeds()
      for (const g of this.geometries) g.dispose()
      for (const m of this.materials) m.dispose()
      this.clearPacks()
      this.weedGeo?.dispose()
      this.weedMat.dispose()
    })
  }

  private material(look: KindLook, hideUnderSnow: boolean, map: Texture | null = null, weather = false, turf = false): Material {
    const T = this.T
    const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, map })
    if (turf) mat.defines = { ...mat.defines, MEADOW_TURF: '' }
    const own = {
      uRoot: { value: look.root },
      uTip: { value: look.tip },
      uAlt: { value: look.alt },
      uHeads: { value: look.heads },
      uAltAmount: {
        get value() {
          return look.altAmount
        },
      },
      uSwayAmp: {
        get value() {
          return look.sway
        },
      },
    }
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own, this.shared)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERTEX_DECLS + 'varying vec3 vMeadowColor;\nvarying float vMeadowTip;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX_BODY)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFrost;\nvarying vec3 vMeadowColor;\nvarying float vMeadowTip;')
        // the instance colour holds data (tint, a random number), not a colour: only our own colour applies
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vMeadowColor, vec3(0.9, 0.94, 1.0), uFrost * smoothstep(0.1, 0.9, vMeadowTip) * 0.75);')
        // both sides of a blade lit alike: keep the upward-leaning normal instead of flipping it on the back
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif')
        // warm backlit translucency on sunlit tips so grass & flowers read velvety, never dark spiky silhouettes
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            vec3 mView = normalize(vViewPosition);
            float mBack = pow(clamp(dot(-mView, directLight.direction), 0.0, 1.0), 2.0);
            reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * (0.08 + 0.24 * mBack) * vMeadowTip;
          #endif`,
        )
    }
    mat.customProgramCacheKey = () => (hideUnderSnow ? 'meadow-snow' : 'meadow')
    return this.api.render.stylize(mat, { hideUnderSnow, weather, rooted: turf })
  }

  /** A grass voxel's size in blocks, or 0 for the soft grass. */
  private voxel(): number {
    return this.cfg.grass === 'voxel' ? 1 / this.cfg.grassVoxels : 0
  }

  /** Make the shapes and colours again (their settings changed). */
  reshape(): void {
    for (const g of this.geometries) g.dispose()
    const c = this.cfg
    const shapes: Shape[] = [
      tuftShape(c.blades, c.height, this.voxel()),
      cloverShape(),
      pebbleShape(),
      shellShape(),
      reedShape(c.reedHeight),
      lilyShape(),
      bushShape(),
      bloomShape(c.blooms.height),
      turfShape(Math.max(1, this.turfBlades), c.turf.height, this.voxel()),
      plumeShape(c.plumes.height),
    ]
    this.geometries = shapes.map((s) => this.geometry(s))
    this.weedGeo?.dispose()
    this.weedGeo = this.geometry(weedShape(c.weeds.height, c.weeds.stalks))
    this.weedsDirty = true
    this.season(this.seasonNow)
    this.loadPacks()
  }

  /** The models plants look like, if the config's lists changed or the content with them came (it loads after the plugins start). */
  loadPacks(): void {
    const c = this.cfg
    const lists: Array<[Kind | 'weed', string[]]> = [
      [Kind.Bush, c.bushes.models],
      [Kind.Bloom, c.blooms.models],
      [Kind.Lily, c.lily.models],
      ['weed', c.weeds.models],
    ]
    const models = this.api.registry('models')
    for (const list of lists) list[1] = list[1].filter((id) => models.has(id))
    const light = this.api.render.vegetationDensity < c.lightBelow
    const key = JSON.stringify([light, lists])
    if (key === this.packKey) return
    this.packKey = key
    void Promise.all(lists.map(async ([k, ids]) => [k, await Promise.all(ids.map((id) => this.api.render.meshParts(id, light)))] as const)).then((all) => {
      if (key !== this.packKey) return
      this.clear()
      this.clearWeeds()
      this.clearPacks()
      for (const [k, parts] of all) {
        const look = {
          root: new this.T.Color(1, 1, 1),
          tip: new this.T.Color(1, 1, 1),
          alt: new this.T.Color(1, 1, 1),
          heads: [],
          altAmount: 0,
          sway: 0,
        } as KindLook
        for (let i = 0; i < 4; i++) look.heads.push(new this.T.Color(1, 1, 1))
        this.packLooks.set(k, look)
        const variants: Variant[] = []
        // the things of a pack share a picture: one material for them
        const mats = new Map<Texture | null, Material>()
        for (const p of parts) {
          if (!p) continue
          let mat = mats.get(p.map)
          if (!mat) mats.set(p.map, (mat = this.material(look, k === 'weed' || this.sinks(k), p.map, k === Kind.Bush)))
          variants.push({ geo: this.plant(p.geometry), mat })
        }
        if (variants.length) this.packs.set(k, variants)
      }
      this.season(this.seasonNow)
      this.weedsDirty = true
      this.changed()
    })
  }

  /** A model as a plant: the higher a point, the more it sways. */
  private plant(g: Geometry): Geometry {
    g.computeBoundingBox()
    const top = Math.max(0.01, g.boundingBox!.max.y)
    const at = g.getAttribute('position')
    const up = g.getAttribute('normal')
    const bend = new Float32Array(at.count)
    for (let i = 0; i < at.count; i++) {
      bend[i] = Math.max(0, at.getY(i) / top)
      // lean the normals up: leaves are lit softly, as the rest of the lawn
      if (up) up.setY(i, up.getY(i) + 0.8)
    }
    if (up) g.normalizeNormals()
    g.setAttribute('bend', new this.T.BufferAttribute(bend, 1))
    g.setAttribute('shade', new this.T.BufferAttribute(bend, 1))
    return g
  }

  private clearPacks(): void {
    for (const list of this.packs.values())
      for (const v of list) {
        v.geo.dispose()
        v.mat.dispose()
      }
    this.packs.clear()
    this.packLooks.clear()
  }

  private variants(k: Kind): Variant[] {
    return this.packs.get(k) ?? [{ geo: this.geometries[k]!, mat: this.materials[k]! }]
  }

  private geometry(s: Shape): Geometry {
    const g: Geometry = new this.T.BufferGeometry()
    g.setAttribute('position', new this.T.BufferAttribute(s.position, 3))
    g.setAttribute('normal', new this.T.BufferAttribute(s.normal, 3))
    g.setAttribute('bend', new this.T.BufferAttribute(s.bend, 1))
    g.setAttribute('shade', new this.T.BufferAttribute(s.shade, 1))
    if (s.root) g.setAttribute('root', new this.T.BufferAttribute(s.root, 2))
    g.setIndex(new this.T.BufferAttribute(s.index, 1))
    return g
  }

  /** Colours for the season (the grass's tips change). */
  season(s: Season): void {
    this.seasonNow = s
    const c = this.cfg
    const set = (k: Kind, root: string, tip: string, alt = tip, altAmount = 0, sway = 0, head: string | readonly string[] = root) => {
      const l = this.looks[k]!
      l.root.set(root)
      l.tip.set(tip)
      l.alt.set(alt)
      for (let i = 0; i < 4; i++) l.heads[i]!.set(typeof head === 'string' ? head : head[i % head.length]!)
      l.altAmount = altAmount
      l.sway = sway
    }
    set(Kind.Tuft, c.grassRoot, c.grassTip[s], c.grassDry, c.dryAmount, c.sway)
    set(Kind.Turf, c.grassRoot, c.grassTip[s], c.grassDry, c.dryAmount, c.sway * 0.5)
    set(Kind.Plume, c.grassRoot, c.grassDry, c.grassDry, 0, c.sway * 1.3, c.plumes.head)
    set(Kind.Clover, c.cloverColors.root, c.cloverColors.tip, c.cloverColors.tip, 0, c.sway * 0.5)
    set(Kind.Pebble, c.stone.root, c.stone.tip)
    set(Kind.Shell, c.shell.root, c.shell.tip)
    set(Kind.Reed, c.reed.root, c.reed.tip, c.grassTip.autumn, s === 'autumn' ? 0.8 : 0.2, c.sway * 1.4, c.reed.head)
    set(Kind.Lily, c.lily.root, c.lily.tip, c.lily.tip, 0, c.sway * 0.15)
    // bushes turn with the year like the grass does, a little
    const b = c.bushes
    set(Kind.Bush, b.root, b.tip, s === 'autumn' ? c.grassTip.autumn : b.alt, s === 'autumn' ? 0.7 : 0.3, b.sway)
    set(Kind.Bloom, c.blooms.stem, c.blooms.leaf, c.blooms.leaf, 0, c.sway * 0.8, c.blooms.colors)
    const w = this.weedLook
    const wc = c.weeds
    w.root.set(wc.root)
    w.tip.set(s === 'autumn' ? wc.autumn : wc.tip)
    w.alt.copy(w.tip)
    for (const h of w.heads) h.set(wc.head)
    w.sway = wc.sway
    // models have their own colours; in autumn some of the greens turn
    for (const [k, l] of this.packLooks) {
      l.alt.set(k !== Kind.Bloom && k !== Kind.Lily && s === 'autumn' ? c.grassTip.autumn : '#ffffff')
      l.altAmount = 0.8
      l.sway = k === 'weed' ? wc.sway : k === Kind.Bush ? b.sway : k === Kind.Lily ? c.sway * 0.15 : c.sway * 0.8
    }
  }

  /** Blades of turf per cell. */
  turfBlades = 0
  /** Turf for that much vegetation (the quality level's). */
  turf(density: number): void {
    const { blades, from, full } = this.cfg.turf
    const n = Math.round(blades * Math.min(1, Math.max(0, (density - from) / Math.max(0.01, full - from))))
    if (n === this.turfBlades) return
    this.turfBlades = n
    this.geometries[Kind.Turf]!.dispose()
    this.geometries[Kind.Turf] = this.geometry(turfShape(Math.max(1, n), this.cfg.turf.height, this.voxel()))
  }

  /** A new day: what grew overnight starts to rise. */
  morning(): void {
    this.shared.uRise.value = 0
  }

  /** `fresh`: cells (as `cellKey`) whose grass grew overnight, and what share of its height is new. */
  build(m: Meadow, fresh: ReadonlyMap<number, number>): void {
    this.clear()
    const T = this.T
    const mat = new T.Matrix4()
    const q = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    const p = new T.Vector3()
    const s = new T.Vector3()
    const tint = new T.Color()
    for (let k = 0; k < KINDS; k++) {
      // (what is thin on the ground and simple goes by larger regions: fewer draws, hardly more triangles)
      const region = SPARSE.has(k) ? this.cfg.regionSparse : k === Kind.Bush ? this.cfg.bushes.region : this.cfg.region
      const rx = Math.ceil(this.api.world.sizeX / region)
      const rz = Math.ceil(this.api.world.sizeZ / region)
      const n = m.counts[k]!
      if (!n) continue
      const a = m.items[k]!
      // split dense meadow layers into 16×16 culled regions so off-screen flora is skipped completely
      const split = k !== Kind.Pebble && k !== Kind.Shell
      const variants = this.variants(k)
      const nv = variants.length
      const buckets = (split ? rx * rz : 1) * nv
      const per = new Int32Array(buckets)
      // only a few of their kinds in a region, each place its own (and fewer draws)
      const few = k === Kind.Bush ? this.cfg.bushes.kinds : k === Kind.Lily ? this.cfg.lily.kinds : nv
      const place = (i: number) =>
        split ? Math.min(rx - 1, Math.floor(a[i * STRIDE]! / region)) + Math.min(rz - 1, Math.floor(a[i * STRIDE + 2]! / region)) * rx : 0
      // (flowers: the commonest of the region, so a patch runs on over its edge)
      let common: Int32Array | null = null
      if (k === Kind.Bloom && this.cfg.blooms.kinds < nv) {
        for (let i = 0; i < n; i++) per[place(i) * nv + kindOf(a[i * STRIDE + 5]!, nv, nv, 0, 0)]!++
        common = commonKinds(per, nv, this.cfg.blooms.kinds)
        per.fill(0)
      }
      const which = (i: number) => {
        const at = place(i)
        if (common) return at * nv + common[at * nv + kindOf(a[i * STRIDE + 5]!, nv, nv, 0, 0)]!
        // which model: by the tint (a flower patch is mostly of one kind)
        return at * nv + kindOf(a[i * STRIDE + 5]!, nv, few, at, this.api.world.seed)
      }
      for (let i = 0; i < n; i++) per[which(i)]!++
      const meshes: InstancedMesh[] = []
      for (let b = 0; b < buckets; b++)
        meshes.push(per[b]! ? new T.InstancedMesh(variants[b % nv]!.geo, variants[b % nv]!.mat, per[b]!) : (null as unknown as InstancedMesh))
      per.fill(0)
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE
        const b = which(i)
        const mesh = meshes[b]!
        q.setFromAxisAngle(up, a[o + 3]!)
        // (on the land's soft swells; what the snow adds is not its ground)
        const rise = k === Kind.Reed || k === Kind.Lily ? 0 : this.api.render.groundLift(a[o]!, a[o + 2]!) - this.api.render.snowDepth(a[o]!, a[o + 2]!)
        mat.compose(p.set(a[o]!, a[o + 1]! + rise, a[o + 2]!), q, s.setScalar(k === Kind.Turf ? 1 : a[o + 4]!))
        mesh.setMatrixAt(per[b]!, mat)
        // r: tint, g: a steady random number (which ones the snow hides first)
        const r = (Math.sin(a[o]! * 12.9898 + a[o + 2]! * 78.233) * 43758.5453) % 1
        // (of turf: how tall it is); b: how much of it is this morning's growth
        const rose = k === Kind.Tuft || k === Kind.Turf ? (fresh.get(Math.floor(a[o]!) * 65536 + Math.floor(a[o + 2]!)) ?? 0) : 0
        mesh.setColorAt(per[b]!, tint.setRGB(a[o + 5]!, k === Kind.Turf ? a[o + 4]! : Math.abs(r), rose))
        per[b]!++
      }
      for (const mesh of meshes) {
        if (!mesh) continue
        mesh.computeBoundingSphere()
        if (mesh.boundingSphere) mesh.boundingSphere.radius += 2 // sway, and the world's curve
        mesh.frustumCulled = split
        // bushes are few and big enough to cast a shadow
        mesh.castShadow = k === Kind.Bush
        mesh.receiveShadow = true
        mesh.visible = this.visible && !this.api.interiors.current
        this.api.render.add(mesh)
        this.meshes.push(mesh)
        if (this.sinks(k) && mesh.instanceColor)
          this.covered.push({
            mesh,
            at: (mesh.instanceMatrix.array as Float32Array).slice(),
            tint: (mesh.instanceColor.array as Float32Array).slice(),
            shown: new Uint8Array(mesh.count).fill(1),
          })
      }
    }
    this.coveredAt = this.covered.length
    this.snowSeen = -1
    this.underSnow(Infinity)
  }

  /** Does this kind vanish under the snow? Water and beach plants (reeds, lilies, shells) stay, bushes stand in it and wear it. */
  private sinks(k: Kind): boolean {
    return k !== Kind.Bush && k !== Kind.Reed && k !== Kind.Lily && k !== Kind.Shell
  }

  /** Leave out the plants the snow has buried: they are drawn at no size, but at full cost. */
  private underSnow(most = COVERED_A_FRAME): void {
    if (this.coveredAt >= this.covered.length) {
      const now = this.api.render.snowVersion
      if (now === this.snowSeen) return
      this.snowSeen = now
      this.coveredAt = 0
    }
    for (let looked = 0; looked < most && this.coveredAt < this.covered.length; this.coveredAt++) {
      const { mesh, at, tint, shown } = this.covered[this.coveredAt]!
      looked += shown.length
      let n = 0
      let changed = false
      for (let i = 0; i < shown.length; i++) {
        const o = i * 16
        const s = this.api.render.snowBuries(at[o + 12]!, at[o + 14]!) ? 0 : 1
        if (shown[i] !== s) changed = true
        shown[i] = s
        n += s
      }
      if (!changed) continue
      const to = mesh.instanceMatrix.array as Float32Array
      const toTint = mesh.instanceColor!.array as Float32Array
      let d = 0
      for (let i = 0; i < shown.length; i++) {
        if (!shown[i]) continue
        for (let j = 0; j < 16; j++) to[d * 16 + j] = at[i * 16 + j]!
        for (let j = 0; j < 3; j++) toTint[d * 3 + j] = tint[i * 3 + j]!
        d++
      }
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
      mesh.visible = n > 0 && this.visible && !this.api.interiors.current
    }
  }

  /** The weeds as they are now: one mesh, made again when one comes up or is pulled (a few times a day). */
  private buildWeeds(): void {
    this.weedsDirty = false
    this.clearWeeds()
    const n = this.weeds.entities.length
    if (!n || !this.weedGeo) return
    const T = this.T
    const variants = this.packs.get('weed') ?? [{ geo: this.weedGeo, mat: this.weedMat }]
    const meshes = variants.map((v) => new T.InstancedMesh(v.geo, v.mat, n))
    for (const mesh of meshes) mesh.count = 0
    const mat = new T.Matrix4()
    const q = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    const p = new T.Vector3()
    const s = new T.Vector3(1, 1, 1)
    const tint = new T.Color()
    for (const e of this.weeds) {
      const t = e.transform
      q.setFromAxisAngle(up, t.rotY)
      const r = Math.abs((Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1)
      const mesh = meshes[Math.min(meshes.length - 1, Math.floor(r * meshes.length))]!
      mesh.setMatrixAt(mesh.count, mat.compose(p.set(t.x, t.y + this.api.render.groundLift(t.x, t.z) - this.api.render.snowDepth(t.x, t.z), t.z), q, s))
      mesh.setColorAt(mesh.count++, tint.setRGB(0.3 + r * 0.4, r, 0))
    }
    for (const mesh of meshes) {
      if (!mesh.count) {
        mesh.dispose()
        continue
      }
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.visible = this.visible && !this.api.interiors.current
      this.api.render.add(mesh)
      this.weedMeshes.push(mesh)
    }
  }

  private clearWeeds(): void {
    for (const m of this.weedMeshes) {
      m.removeFromParent()
      m.dispose()
    }
    this.weedMeshes.length = 0
  }

  /** Every frame: walkers near the focus, how tall the grass stands at this zoom. */
  frame(dt: number): void {
    if (this.weedsDirty) this.buildWeeds()
    this.underSnow()
    const rise = this.shared.uRise
    if (rise.value < 1) rise.value = this.cfg.growth.rise > 0 ? Math.min(1, rise.value + dt / this.cfg.growth.rise) : 1
    const c = this.cfg
    const ppb = this.api.render.pixelsPerBlock
    this.shared.uGrow.value = c.fadeIn > c.fadeOut ? Math.min(1, Math.max(0, (ppb - c.fadeOut) / (c.fadeIn - c.fadeOut))) : 1
    const push = this.shared.uPush.value
    push.fill(0)
    const cam = this.api.render.camera
    this.focus.copy(cam.target)
    // the nearest few to where the camera looks: a small insertion into a fixed list (no allocation)
    let n = 0
    for (const e of this.walkers) {
      const t = e.transform
      const d = (t.x - this.focus.x) ** 2 + (t.z - this.focus.z) ** 2
      let at = n
      if (n < PUSHERS) n++
      else if (d >= this.dist[PUSHERS - 1]!) continue
      else at = PUSHERS - 1
      while (at > 0 && this.dist[at - 1]! > d) {
        this.dist[at] = this.dist[at - 1]!
        push.copyWithin(at * 4, (at - 1) * 4, at * 4)
        at--
      }
      this.dist[at] = d
      push[at * 4] = t.x
      push[at * 4 + 1] = t.z
      push[at * 4 + 2] = c.pushRadius
      push[at * 4 + 3] = c.pushStrength
    }
  }
  private dist = new Float64Array(PUSHERS)

  setVisible(v: boolean): void {
    this.visible = v
    for (const m of this.meshes) m.visible = v && m.count > 0
    for (const m of this.weedMeshes) m.visible = v
  }

  private clear(): void {
    for (const m of this.meshes) {
      m.removeFromParent()
      m.dispose()
    }
    this.meshes = []
    this.covered.length = 0
  }
}
