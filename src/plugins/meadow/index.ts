/**
 * The living meadow: thick grass tufts on the lawns, clover in clumps, pebbles, shells on the
 * beaches, reeds in the shallows and lilies on still water — all as instanced geometry, swaying
 * in the weather's wind and parting around whoever walks through. The grass takes the season's
 * colours, hides under the snow, and shrinks into the ground's colour as the camera pulls back.
 *
 * Where the ground changes only the plots round it are grown anew (`plots.ts`). While snow lies about, the wildflowers are
 * over: dry stalks stand in their places.
 *
 * Grass pulled up grows back over the days, and the lawns stand taller and go to seed with the year
 * (`growth.ts`).
 *
 * The meadow follows from the world (`scatter.ts`, a hash per cell and the seed): only what was taken
 * from it (pebbles, bushes and flowers dug up; grass still growing back) and the bushes planted are saved.
 * Weeds are the weeds plugin's entities; they are drawn here, in the same grass, wind and snow.
 * How much of it is drawn is the quality level's `vegetationDensity`, and of the grass `grassDensity` times that.
 */
import { definePlugin, registerStrings, t, type Entity, type InteractionContext } from '@sdk'
import { bushNear } from './bushSnow'
import { Config } from './config'
import { GroundReader, standing } from './ground'
import { dayGrowth, grow, tallness, throughYear, type Growing } from './growth'
import { lilyReach } from './lilies'
import { hash } from './noise'
import { piecesOf, type PlaceRules, type Spot } from './places'
import { placeRules, spotsOf } from './placesConfig'
import { Plots, type Growth } from './plots'
import { MEADOW_MIGRATIONS, type MeadowSave } from './save'
import { Kind, KINDS, Took } from './kinds'
import { lawnEdges, STRIDE } from './scatter'
import { MeadowView } from './view'

registerStrings('en', {
  'Выдернуть траву': 'Pull up the grass',
  'Поднять ракушку': 'Pick up the shell',
  'Поднять камешек': 'Pick up the pebble',
  'Выкопать куст': 'Dig up the bush',
  'Выкопать цветы': 'Dig up the flowers',
  'Посадить куст': 'Plant the bush',
})

export { MEADOW_MIGRATIONS } from './save'

declare module '@sdk' {
  interface Services {
    /** The bushes the player planted (the rating counts them). */
    'meadow:bushes': { planted(): number }
    'meadow:cover': {
      /** Nothing of the meadow grows in these cells of the island (x + z · sizeX), a set under this id (`null`: none): something lies there that blocks nobody. What grew comes back after. */
      cleared(id: string, cells: ReadonlySet<number> | null): void
    }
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
    const cellKey = (x: number, z: number) => x * 65536 + z
    /** Cells others keep clear, by who does. */
    const cleared = new Map<string, ReadonlySet<number>>()
    /** The island as it was read, and what grows there by which rules. */
    let grown: { reader: GroundReader; plots: Plots; growth: Growth } | undefined
    /** All of it is to be grown anew; or only round these cells (x, z, x, z…), where the ground changed. */
    let dirty = true
    const edits: number[] = []
    /** Look again where the lawns end: on coming to the island and each morning, so that nothing springs up beside a path as it is laid. */
    let settle = true
    let taken: Uint8Array | undefined
    let density = -1
    let grass = -1
    let hills = -1
    /** The island's places and landmarks, once looked at (none: an island from before there were any). */
    let land: { of: Uint8Array; kinds: string[] } | null | undefined
    /** Snow lies about: the wildflowers are over. */
    let withered = false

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

    /** What the places of the island make of the meadow. */
    const placed = (g: GroundReader['ground']): { byPlace?: PlaceRules[]; spots?: Spot[] } => {
      const zones = api.services.find('terrain:zones')
      if (land === undefined) land = zones ? piecesOf(g.sizeX, g.sizeZ, zones.zoneAt) : null
      g.place = land?.of
      return land ? { byPlace: placeRules(cfg, land.kinds, api.world.seed), spots: spotsOf(cfg, zones!.landmarks()) } : {}
    }
    const lay = (plot: number, meadow: Plots['meadows'][number]) => view.lay(plot, meadow, fresh)
    const rebuild = () => {
      dirty = false
      edits.length = 0
      density = api.render.vegetationDensity
      grass = api.render.grassDensity
      hills = api.render.ground.version
      view.loadPacks()
      const reader = new GroundReader(api, cfg, { took, planted, growing, cleared }, grown?.reader.ground)
      reader.all()
      const { ground } = reader
      if (settle || !ground.edges) {
        settle = false
        taken = standing(api, ground, taken)
        ground.edges = lawnEdges(ground, taken, ground.edges)
      }
      const date = api.time.now()
      const { byPlace, spots } = placed(ground)
      view.turf(density, grass)
      const growth: Growth = {
        seed: api.world.seed,
        reach: lilyReach(cfg.lily),
        rules: {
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
          withered: withered ? cfg.blooms.snow.stalks : undefined,
          byPlace,
          spots,
          mushrooms: throughYear(cfg.places.mushrooms.year, date.month, date.day),
          bloomModels: cfg.blooms.models.length,
          shrubModels: cfg.bushes.models.length,
        },
      }
      const plots = new Plots(ground.sizeX, ground.sizeZ, cfg.region)
      plots.all()
      view.begin(plots, withered, !!byPlace)
      plots.grow(ground, growth, lay)
      grown = { reader, plots, growth }
    }
    /** The ground changed in these cells: what grows round them, and the rest as it was. */
    const regrow = () => {
      if (!grown) return
      const { reader, plots, growth } = grown
      for (let i = 0; i < edits.length; i += 2) {
        reader.column(edits[i]!, edits[i + 1]!)
        plots.changed(edits[i]!, edits[i + 1]!, growth)
      }
      edits.length = 0
      plots.grow(reader.ground, growth, lay, 0)
    }
    const edited = (x: number, z: number) => {
      if (grown && x >= 0 && z >= 0 && x < grown.plots.sizeX && z < grown.plots.sizeZ) edits.push(x, z)
    }
    const take = (x: number, z: number, what: number) => {
      const k = cellKey(x, z)
      if (what & Took.Grass) growing.set(k, 0)
      const rest = what & ~Took.Grass
      if (rest) took.set(k, (took.get(k) ?? 0) | rest)
      if (what & Took.Bush) planted.delete(k)
      edited(x, z)
      rebuildDelay = 0
    }
    /** Is there any of it to take in that cell (outdoors, not under snow or a building)? */
    const grows = (x: number, z: number, what: number) =>
      !dirty &&
      !edits.length &&
      !api.interiors.current &&
      !!grown &&
      x >= 0 &&
      z >= 0 &&
      x < grown.plots.sizeX &&
      z < grown.plots.sizeZ &&
      (grown.plots.cells[x + z * grown.plots.sizeX]! & what) !== 0 &&
      !api.world.blockerAt(x, z) &&
      api.render.ground.snowDepth(x + 0.5, z + 0.5) <= cfg.underSnow
    /** Cells with flowers to dig up. */
    const flowering = () => grown?.plots.cells.reduce((n, c) => n + (c & Took.Bloom ? 1 : 0), 0) ?? 0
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
        if ((sinceBrush += dt) < c.every || !grown) return
        sinceBrush = 0
        for (const e of walkers) {
          const { x, z } = e.transform
          const meadow = grown.plots.meadows[grown.plots.at(x, z)]
          if (!meadow || api.render.ground.snowDepth(x, z) < c.deep) continue
          const bushes = meadow.items[Kind.Bush]!
          const n = meadow.counts[Kind.Bush]!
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
        if (rebuildDelay > 0) rebuildDelay -= dt
        if (dirty || density !== api.render.vegetationDensity || grass !== api.render.grassDensity) rebuild()
        else if (edits.length && rebuildDelay <= 0) regrow()
        else if (grown) {
          const { reader, plots, growth } = grown
          // the hills lie differently: the plants stand on them, a few plots a frame
          if (hills !== api.render.ground.version) {
            hills = api.render.ground.version
            plots.all()
          }
          plots.grow(reader.ground, growth, lay, cfg.squares)
        }
        view.frame(dt)
      },
    })
    const soon = () => void (dirty = true)
    /** …once the edits pause for a moment (the rocks wait as long: no reed grows through one). */
    const editedSoon = (x: number, z: number) => {
      edited(x, z)
      if (rebuildDelay <= 0) rebuildDelay = 0.2
    }
    api.events.on('world:generated', () => {
      took.clear()
      planted.clear()
      growing.clear()
      settle = true
      land = undefined
      soon()
    })
    api.events.on('session:started', () => {
      settle = true
      land = undefined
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
    api.events.on('models:changed', () => view.loadPacks(true))
    // (rooms lie off the island: what changes in them is none of these cells)
    api.events.on('world:blockChanged', ({ x, z }) => editedSoon(x, z))
    api.events.on('trails:changed', () => grown?.reader.worn(editedSoon))
    // wildflowers do not stand in bloom amid the snow
    api.events.on('seasons:cover', ({ snow }) => {
      const { over, back } = cfg.blooms.snow
      const now = withered ? snow > back : snow > over
      if (now === withered) return
      withered = now
      soon()
    })
    const solid = api.entities.query('blocker', 'transform')
    const stands = (e: { blocker?: { w?: number; d?: number }; transform?: { x: number; z: number } }) => {
      if (!e.blocker || !e.transform) return
      const { w = 1, d = 1 } = e.blocker
      const { x, z } = e.transform
      for (let i = Math.floor(x - w / 2); i <= Math.floor(x + w / 2); i++) for (let j = Math.floor(z - d / 2); j <= Math.floor(z + d / 2); j++) editedSoon(i, j)
    }
    solid.onAdded(stands)
    solid.onRemoved(stands)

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
    /** Is it a shell that lies there? */
    const isShell = ({ x, z }: InteractionContext) => {
      const meadow = grown?.plots.meadows[grown.plots.at(x, z)]
      if (!meadow) return false
      const lying = meadow.items[Kind.Shell]!
      for (let i = 0; i < meadow.counts[Kind.Shell]!; i++) if (Math.floor(lying[i * STRIDE]!) === x && Math.floor(lying[i * STRIDE + 2]!) === z) return true
      return false
    }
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
        edited(ctx.x, ctx.z)
        rebuildDelay = 0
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
    api.services.provide('meadow:cover', {
      cleared: (id, cells) => {
        const { sizeX } = api.placement
        const was = cleared.get(id)
        const again = (i: number) => editedSoon(i % sizeX, Math.floor(i / sizeX))
        for (const i of was ?? []) if (!cells?.has(i)) again(i)
        for (const i of cells ?? []) if (!was?.has(i)) again(i)
        if (cells) cleared.set(id, cells)
        else cleared.delete(id)
      },
    })
    api.events.on('time:season', ({ season }) => view.season(season))
    // (a save may bring a date of its own, with another season)
    api.events.on('session:started', () => view.season(api.time.season))

    api.commands.register({
      name: 'meadow',
      description: 'Сколько на лугу пучков травы, клевера, камешков, ракушек, тростника и кувшинок',
      run: () => {
        if (!grown) return 'no meadow yet'
        const n = Array.from({ length: KINDS }, () => 0)
        for (const m of grown.plots.meadows) m.counts.forEach((c, k) => (n[k]! += c))
        return `tufts ${n[Kind.Tuft]}, clover ${n[Kind.Clover]}, pebbles ${n[Kind.Pebble]}, shells ${n[Kind.Shell]}, reeds ${n[Kind.Reed]}, lilies ${n[Kind.Lily]}, bushes ${n[Kind.Bush]}, flowers ${n[Kind.Bloom]} in ${flowering()} cells, turf ${n[Kind.Turf]} × ${view.turfBlades} blades, gone to seed ${n[Kind.Plume]}, ferns ${n[Kind.Fern]}, mushrooms ${n[Kind.Mushroom]}, irises ${n[Kind.Iris]}, beach grass ${n[Kind.Marram]}, moss ${n[Kind.Moss]}, growing back ${growing.size}`
      },
    })
  },
})
