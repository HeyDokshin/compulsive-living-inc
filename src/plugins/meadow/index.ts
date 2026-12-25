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
 * How much of it is drawn is the quality level's `vegetationDensity`, and of the grass `grassDensity` times that.
 */
import { definePlugin, t, type Entity, type InteractionContext } from '@sdk'
import { bushNear } from './bushSnow'
import { Config } from './config'
import { readGround, standing } from './ground'
import { dayGrowth, grow, tallness, throughYear, type Growing } from './growth'
import { MEADOW_MIGRATIONS, type MeadowSave } from './save'
import { cellsOf, growMeadow, hash, lawnEdges, Kind, STRIDE, Took, type Meadow, type MeadowGround } from './scatter'
import { MeadowView } from './view'

export { MEADOW_MIGRATIONS } from './save'

declare module '@sdk' {
  interface Services {
    /** The bushes the player planted (the rating counts them). */
    'meadow:bushes': { planted(): number }
  }
}

export default definePlugin({
  id: 'meadow',
  version: '0.1.0',
  description: 'Живой луг: трава, клевер, камешки, ракушки, тростник и кувшинки',
  dependsOn: ['terrain'],
  optionalDependsOn: ['seasons', 'trails', 'items', 'weeds', 'weather', 'boulders'],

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
    let grass = -1

    api.save.register<MeadowSave>({
      version: 3,
      save: () => ({ took: [...took], planted: [...planted], growing: [...growing].map(([k, v]) => [k, Math.round(v * 1000) / 1000]) }),
      migrations: MEADOW_MIGRATIONS,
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
      grass = api.render.grassDensity
      view.loadPacks()
      ground = readGround(api, cfg, took, planted, growing, ground)
      if (settle || !ground.edges) {
        settle = false
        taken = standing(api, ground, taken)
        ground.edges = lawnEdges(ground, taken, ground.edges)
      }
      const date = api.time.now()
      view.turf(density, grass)
      meadow = growMeadow(
        ground,
        api.world.seed,
        {
          ...cfg,
          density,
          grass,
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
      api.render.ground.snowDepth(x + 0.5, z + 0.5) <= cfg.underSnow
    /** Cells with flowers to dig up. */
    const flowering = () => cells?.reduce((n, c) => n + (c & Took.Bloom ? 1 : 0), 0) ?? 0
    /** Into the pockets; false (with a word about it) if they are full. */
    const pocket = (actor: Entity, id: string): boolean => {
      if (!api.services.find('items:inventory') || !api.registry('items').has(id)) return true
      if (api.services.find('items:inventory')?.add(actor, id, 1) === 0) return true
      api.ui.toast(t('Карманы полны'))
      return false
    }
    // Snow comes off a bush someone walks through.
    const walkers = api.entities.query('biped', 'transform')
    let sinceBrush = 0
    api.systems.add({
      id: 'bush-snow',
      outdoors: true,
      phase: 'render',
      run: ({ dt }) => {
        const c = cfg.bushes.snow
        if ((sinceBrush += dt) < c.every || !meadow) return
        sinceBrush = 0
        const bushes = meadow.items[Kind.Bush]!
        const n = meadow.counts[Kind.Bush]!
        for (const e of walkers) {
          const { x, z } = e.transform
          if (api.render.ground.snowDepth(x, z) < c.deep) continue
          for (let i = bushNear(bushes, n, x, z, c.reach); i >= 0; i = bushNear(bushes, n, x, z, c.reach, i + 1)) {
            const o = i * STRIDE
            if (api.render.weather.shedSnow(bushes[o]!, bushes[o + 2]!, c.radius))
              api.fx.burst('meadow:snow_puff', { x: bushes[o]!, y: bushes[o + 1]! + c.height, z: bushes[o + 2]! })
          }
        }
      },
    })
    let rebuildDelay = 0
    api.systems.add({
      id: 'grow',
      outdoors: true, // the island's meadow: worked out when one is on the island
      phase: 'render',
      after: ['boulders:rebuild'], // no reed grows through a rock
      run: ({ dt }) => {
        if (dirty) {
          if (rebuildDelay > 0) rebuildDelay -= dt
          if (rebuildDelay <= 0 || density !== api.render.vegetationDensity || grass !== api.render.grassDensity) {
            rebuildDelay = 0
            rebuild()
          }
        } else if (density !== api.render.vegetationDensity || grass !== api.render.grassDensity) {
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
    api.events.on('time:day', ({ dayIndex, back }) => {
      settle = true
      soon()
      if (back) return
      const rained = api.services.find('weather:forecast')?.rainedOn(dayIndex - 1) ?? false
      fresh.clear()
      for (const [k, v] of growing) fresh.set(k, v)
      grow(growing, dayGrowth(cfg.growth, api.time.seasonOn(dayIndex - 1), rained))
      for (const [k, was] of fresh) fresh.set(k, 1 - tallness(was) / Math.max(0.01, tallness(growing.get(k) ?? 1)))
      view.morning()
    })
    api.events.on('content:loaded', () => view.loadPacks())
    api.events.on('world:blockChanged', blockSoon)
    api.events.on('trails:changed', soon)
    const solid = api.entities.query('blocker', 'transform')
    const onBuilding = (e: { blocker?: { w?: number; d?: number } }) => {
      if (e.blocker && (e.blocker.w ?? 1) * (e.blocker.d ?? 1) > 1) blockSoon()
    }
    solid.onAdded(onBuilding)
    solid.onRemoved(onBuilding)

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
        if (api.services.find('items:inventory')?.remove(ctx.actor, ctx.held!, 1) !== 1) return false
        planted.add(cellKey(ctx.x, ctx.z))
        dirty = true
      },
    })
    // Pulling a weed entity also clears any meadow grass tufts on that same cell
    api.events.on('interaction:performed', ({ id, ctx }) => {
      // a weed pulled, by whatever action pulls one
      if (!api.registry('interactions').isTagged(id, '#core:weeding')) return
      take(ctx.x, ctx.z, Took.Grass)
    })
    api.config.onChange(() => {
      view.reshape()
      soon()
    })
    api.events.on('interior:changed', ({ id }) => view.setVisible(!id))
    api.services.provide('meadow:bushes', { planted: () => planted.size })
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
