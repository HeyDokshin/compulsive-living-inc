/**
 * Flowers you can pick, plant, water and breed. Species and color genetics are data
 * (content/garden/garden.species.json5). Each morning, flowers that were watered (or rained on)
 * may give a new flower next to them — sometimes in a new color. Wild patches grow on new islands; under
 * snow the wild ones are over, and in spring they come up where they stood.
 */
import {
  FinishSchema,
  type Finish,
  definePlugin,
  phrase,
  registerStrings,
  t,
  seededRandom,
  z,
  type Entity,
  type InteractionContext,
  type RegistryEntry,
} from '@sdk'
import { onLand } from '@shared/onLand'
import { breedColor, type BreedRule } from './genetics'
import { bredWild } from './wild'

export interface Species extends RegistryEntry {
  name: string
  /** Short name used in item ids: garden:<short>_<color>. */
  short: string
  model: string
  colors: Record<string, string>
  /** Extra palette per color (beyond petals `p`). */
  palette?: Record<string, Record<string, string>>
  base: string[]
  breeding: BreedRule[]
}

const Palette = z.record(z.string(), z.string())
const SpeciesSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  short: z.string(),
  model: z.string(),
  colors: Palette,
  palette: z.record(z.string(), Palette).optional(),
  base: z.array(z.string()).min(1),
  breeding: z.array(z.object({ a: z.string(), b: z.string(), child: z.string(), chance: z.number().min(0).max(1) })).default([]),
})

declare module '@sdk' {
  interface Components {
    /** `wild`: grew by itself on a new island (not the player's planting; the rating leaves it out). */
    flower?: { finish?: Finish; species: string; color: string; watered: number; tended: number; planted: number; wild: boolean }
  }
  interface Registries {
    'garden:species': Species
  }
}

/** A wild flower that is over for the winter: what comes up in its place in spring. */
interface Over {
  x: number
  z: number
  species: string
  color: string
  finish?: Finish
}

const COLOR_NAMES: Record<string, string> = {
  red: 'красный',
  white: 'белый',
  yellow: 'жёлтый',
  pink: 'розовый',
  orange: 'оранжевый',
  purple: 'фиолетовый',
  black: 'чёрный',
  blue: 'голубой',
}

const Config = z.object({
  /** Chance per day that a watered flower with a watered neighbour of its species gives a new one. */
  breedChance: z.number().min(0).max(1).default(0.45).meta({ label: 'breed chance', step: 0.05 }),
  /** On an island with zones: how readily a patch comes up in each (0: never, 1: always). */
  wildZones: z
    .record(z.string(), z.number().min(0).max(1))
    .default({ green: 0.25, meadow: 1, wood: 0.12, orchard: 0.5, wetland: 0.25, heights: 0.3, dunes: 0 }),
  wildPatchesPer1000: z.number().min(0).max(20).default(1.11).meta({ label: 'wild patches per 1000 cells', step: 0.01 }),
  /** Breeding stops when this many flowers are on the island. */
  maxFlowers: z.number().int().min(10).max(2000).default(400).meta({ label: 'max flowers', step: 10 }),
  /** Wild ones have a limit of their own: the rain waters them, and they would leave no room for the player's. */
  maxWild: z.number().int().min(0).max(2000).default(300).meta({ label: 'max wild flowers', step: 10 }),
  /** Wild flowers are over while more snow than this (0…1, the season's) lies on the island, and back when it is under `back`. */
  snow: z
    .object({
      over: z.number().min(0).max(1).default(0.08).meta({ label: 'wild flowers over', step: 0.01 }),
      back: z.number().min(0).max(1).default(0.03).meta({ label: 'and back', step: 0.01 }),
    })
    .prefault({}),
  /** Shop prices (bells): a flower in a wild color, a bred color, a bag of seeds. */
  price: z
    .object({
      wild: z.number().int().min(0).max(10000).default(40).meta({ step: 10 }),
      bred: z.number().int().min(0).max(10000).default(160).meta({ step: 10 }),
      seeds: z.number().int().min(0).max(10000).default(40).meta({ step: 10 }),
    })
    .prefault({}),
})

registerStrings('ru', {
  'garden.flower': '{name}, {color}',
})
registerStrings('en', {
  'garden.flower': '{color} {name}',
  красный: 'red',
  жёлтый: 'yellow',
  розовый: 'pink',
  оранжевый: 'orange',
  фиолетовый: 'purple',
  'Семена: {name}': 'Seeds: {name}',
  'Уже полит': 'Already watered',
  Полить: 'Water',
  Сорвать: 'Pick',
  Посеять: 'Sow',
})
/** «Тюльпан, красный», "Red tulip". */
const flowerName = (s: Species, color: string) =>
  phrase(() => {
    const name = t('garden.flower', { name: t(s.name).toLowerCase(), color: t(COLOR_NAMES[color] ?? color) })
    return name.charAt(0).toUpperCase() + name.slice(1)
  })
const flowerItem = (s: Species, color: string) => `garden:${s.short}_${color}`
const seedsItem = (s: Species) => `garden:seeds_${s.short}`
/** The picture on its packet of seeds: `<pack>:packet_<short>` among the `drawings`; one that nobody drew is plain paper. */
const packetOf = (s: Species) => ({ [PACKET]: `${s.id.split(':')[0]}:packet_${s.short}` })
/** The picture the packet's model has (content/garden/models.json5). */
const PACKET = 'garden:packet_tulip'

export default definePlugin({
  id: 'garden',
  version: '0.1.0',
  description: 'Цветы: сорвать, посадить, полить, вывести новые цвета',
  dependsOn: ['items'],
  optionalDependsOn: ['weather', 'nature', 'seasons', 'terrain'],

  setup(api) {
    const cfg = api.config.define(Config)
    const species = api.createRegistry<Species>('garden:species', SpeciesSchema)
    const items = () => api.services.get('items:inventory')
    api.components.define(
      'flower',
      z.object({
        finish: FinishSchema.optional(),
        species: z.string(),
        color: z.string(),
        watered: z.number().default(-1),
        /** The day the player last watered it (`watered`: anybody); −1: never. */
        tended: z.number().default(-1),
        planted: z.number().default(0),
        wild: z.boolean().default(false),
      }),
      // 2: `wild`. Flowers from before can't be told apart: all of them count as planted.
      // 3: `tended`. Whose hand it was before isn't known: the player's.
      { version: 3, migrations: { 1: (old) => old, 2: (old) => ({ ...(old as object), tended: (old as { watered?: number }).watered ?? -1 }) } },
    )

    // Items for every species × color, plus seed bags — generated from the species data.
    const registerItems = () => {
      const reg = api.registry('items')
      for (const s of species.all()) {
        for (const [color, hex] of Object.entries(s.colors)) {
          const id = flowerItem(s, color)
          if (reg.has(id)) continue
          reg.register({
            id,
            name: flowerName(s, color),
            stack: 10,
            model: s.model,
            palette: { p: hex, ...s.palette?.[color] },
            tags: s.base.includes(color) ? ['garden:flowers', 'garden:wild'] : ['garden:flowers'],
            price: s.base.includes(color) ? cfg.price.wild : cfg.price.bred,
            held: { grip: [2.5, 2, 2.5], tilt: 0, scale: 1 },
          })
        }
        const seeds = seedsItem(s)
        if (!reg.has(seeds)) {
          reg.register({
            id: seeds,
            name: phrase(() => t('Семена: {name}', { name: t(s.name).toLowerCase() })),
            stack: 10,
            model: 'garden:seeds',
            palette: packetOf(s),
            pictures: flowerItem(s, s.base[0]!),
            tags: ['garden:seeds'],
            price: cfg.price.seeds,
            held: { tilt: 0, scale: 1 },
          })
        }
      }
    }
    api.events.on('content:loaded', registerItems)
    registerItems()

    const look = (e: Entity) => {
      const f = e.flower!
      const s = species.get(f.species)
      if (!s) return
      api.render.views.setModel(e, {
        shape: 'voxel',
        ref: s.model,
        finish: f.finish,
        palette: { p: s.colors[f.color] ?? '#ff00ff', ...s.palette?.[f.color] },
        size: [1, 1, 1],
        color: '#ccc',
        anchor: 'bottom',
        instanced: true,
      })
      e.name = flowerName(s, f.color)
    }
    const spawnFlower = (speciesId: string, color: string, x: number, y: number, z: number, finish?: Finish, wild = false) => {
      const e = api.entities.spawn({
        transform: { x: x + 0.5, y, z: z + 0.5, rotY: api.random() * Math.PI * 2 },
        flower: { finish, species: speciesId, color, watered: -1, tended: -1, planted: api.time.dayIndex, wild },
        blobShadow: { radius: 0.18, opacity: 0.2 },
      })
      look(e)
      return e
    }

    const blocks = api.registry('blocks')
    const SOIL = '#core:flora_soil'
    /** The cell itself, if nothing in it is in a flower's way. */
    const freeAt = (x: number, y: number, z: number): number | null => {
      if (api.hooks.run('movement:blocked', false, { x, y, z })) return null // tree, rock, hole…
      if (api.hooks.run('place:blocked', false, { x, y, z })) return null // weeds…
      for (const e of api.entities.query('transform')) if (Math.floor(e.transform.x) === x && Math.floor(e.transform.z) === z) return null
      return y
    }
    /** Free soil in the world being played, for whoever plants there. */
    const soilAt = (x: number, z: number): number | null => {
      const y = api.world.surfaceY(x, z)
      if (y <= 0 || !blocks.isTagged(api.world.getBlock(x, y - 1, z), SOIL)) return null
      return api.world.getBlock(x, y, z) === api.world.AIR ? freeAt(x, y, z) : null
    }

    /**
     * Where a flower comes up by itself: free soil, off the edges and out of the buildings' way. Always on the island
     * (`placement` reads its ground): the morning may come while the player is in a room.
     */
    const WILD = { ground: [SOIL] }
    const wildAt = (x: number, z: number): number | null => {
      const y = api.placement.fits(x, z, WILD)
      return y === null ? null : freeAt(x, y, z)
    }

    // --- wild patches on a new island ---------------------------------------------------------
    const spawnWild = () => {
      const rand = seededRandom(api.world.seed ^ 0xf10e)
      const all = species.all()
      if (!all.length) return
      const patches = onLand(api.placement.land, cfg.wildPatchesPer1000)
      const zones = api.services.find('terrain:zones')
      for (let p = 0, tries = 0; p < patches && tries < 800; tries++) {
        const cx = 6 + Math.floor(rand() * (api.placement.sizeX - 12))
        const cz = 6 + Math.floor(rand() * (api.placement.sizeZ - 12))
        if (wildAt(cx, cz) === null) continue
        const zone = zones?.zoneAt(cx, cz)
        if (zone && rand() >= (cfg.wildZones[zone] ?? 1)) continue
        const s = all[p % all.length]!
        const color = s.base[Math.floor(rand() * s.base.length)]!
        let n = 0
        for (let k = 0; k < 14 && n < 5; k++) {
          const x = cx + Math.floor(rand() * 5) - 2
          const z = cz + Math.floor(rand() * 5) - 2
          const y = wildAt(x, z)
          if (y === null) continue
          spawnFlower(s.id, rand() < 0.75 ? color : s.base[Math.floor(rand() * s.base.length)]!, x, y, z, undefined, true)
          n++
        }
        p++
      }
    }
    // --- and under the snow ---------------------------------------------------------------------
    let over: Over[] = []
    /** Not known until the season says so: an island opened in winter is not to have a spring first. */
    let snow: number | null = null
    const winter = () => {
      if (snow === null) return
      if (snow > cfg.snow.over)
        for (const e of [...api.entities.query('flower', 'transform')]) {
          if (!e.flower.wild) continue
          over.push({ x: Math.floor(e.transform.x), z: Math.floor(e.transform.z), species: e.flower.species, color: e.flower.color, finish: e.flower.finish })
          api.entities.despawn(e)
        }
      else if (snow <= cfg.snow.back && over.length) {
        const back = over
        over = []
        for (const f of back) {
          const y = wildAt(f.x, f.z)
          if (y !== null) spawnFlower(f.species, f.color, f.x, y, f.z, f.finish, true)
          else over.push(f) // something stands there: it waits until that is gone
        }
      }
    }
    api.events.on('seasons:cover', (now) => {
      snow = now.snow
      if (live) winter()
    })
    /** From an older island: what the rain bred there is not told from what was planted yet. */
    let mixed = false
    api.save.register<{ over: Over[]; mixed?: boolean }>({
      version: 2,
      save: () => ({ over }),
      load: (d) => {
        over = d.over
        mixed = !!d.mixed
      },
      migrations: { 1: () => ({ over: [], mixed: true }) },
    })
    let live = false
    api.events.on('session:started', () => {
      live = true
      if (!api.save.hasData) {
        over = []
        // New island, or an older save from before this plugin existed: plant it now.
        if (![...api.entities.query('flower')].length) spawnWild()
      }
      if (mixed) {
        mixed = false
        const all = [...api.entities.query('flower', 'transform')].map((e) => ({
          ...e.flower,
          x: Math.floor(e.transform.x),
          z: Math.floor(e.transform.z),
          of: e.flower,
        }))
        for (const f of bredWild(all)) f.of.wild = true
      }
      winter()
    })
    api.events.on('plugin:loaded', ({ id }) => {
      if (id === api.id) for (const e of api.entities.query('flower')) look(e) // from a save, or colors changed
    })
    api.events.on('world:generated', () => {
      if (!live) return
      for (const e of [...api.entities.query('flower')]) api.entities.despawn(e)
      over = []
      spawnWild()
      winter()
    })

    // --- each morning: breeding ---------------------------------------------------------------
    api.events.on('time:day', ({ dayIndex }) => {
      // once per date: going back to a day already lived brings up nothing twice
      if (!api.time.claim(`garden:morning:${dayIndex}`)) return
      winter() // (those that waited for their place)
      const yesterday = dayIndex - 1
      const forecast = api.services.find('weather:forecast') ?? null
      const rained = !!forecast?.rainedOn(yesterday)
      const flowers = [...api.entities.query('flower', 'transform')]
      let wilds = 0
      for (const e of flowers) if (e.flower!.wild) wilds++
      let own = flowers.length - wilds
      const at = new Map<string, Entity>(flowers.map((e) => [`${Math.floor(e.transform.x)},${Math.floor(e.transform.z)}`, e]))
      const watered = (e: Entity) => rained || e.flower!.watered === yesterday
      let born = 0
      for (const e of flowers) {
        if (!watered(e) || api.random() > cfg.breedChance) continue
        const cx = Math.floor(e.transform.x)
        const cz = Math.floor(e.transform.z)
        // a watered partner of the same species next to it
        const partners: Entity[] = []
        const spots: Array<[number, number]> = []
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dz) continue
            const o = at.get(`${cx + dx},${cz + dz}`)
            if (o) {
              if (o.flower!.species === e.flower!.species && watered(o)) partners.push(o)
            } else spots.push([cx + dx, cz + dz])
          }
        }
        const s = species.get(e.flower!.species)
        if (!partners.length || !spots.length || !s) continue
        const partner = partners[Math.floor(api.random() * partners.length)]!
        // (of a wild one the player has not watered: nobody grew it, whatever the rain and the neighbours did)
        const wild = [e, partner].some((f) => f.flower!.wild && f.flower!.tended !== yesterday)
        if (wild ? wilds >= cfg.maxWild : own >= cfg.maxFlowers) continue
        for (const [x, z] of spots.sort(() => api.random() - 0.5)) {
          const y = wildAt(x, z)
          if (y === null) continue
          const color = breedColor(s.breeding, e.flower!.color, partner.flower!.color, api.random)
          at.set(`${x},${z}`, spawnFlower(s.id, color, x, y, z, undefined, wild))
          born++
          if (wild) wilds++
          else own++
          break
        }
      }
      if (born && !rained) api.log.info(`${born} new flowers`)
    })

    // --- interactions -----------------------------------------------------------------------------
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'garden:water',
      tags: ['core:flower_watering'],
      tool: '#core:watering_cans',
      entity: 'flower',
      priority: 30,
      label: (ctx) => (ctx.target!.flower!.watered === api.time.dayIndex ? t('Уже полит') : t('Полить')),
      sound: 'core:splash',
      particles: 'core:splash',
      run: (ctx) => {
        const f = ctx.target!.flower!
        if (f.watered === api.time.dayIndex) return false
        f.watered = api.time.dayIndex
        if (ctx.actor.player) f.tended = f.watered
        const t = ctx.target!.transform!
        api.fx.burst('core:sparkle', { x: t.x, y: t.y + 0.5, z: t.z }, { amount: 0.5 })
      },
    })
    /** Out of the ground and into the pockets. */
    const pickUp = (ctx: InteractionContext) => {
      const e = ctx.target!
      const s = species.get(e.flower!.species)
      if (!s) return false
      if (items().add(ctx.actor, flowerItem(s, e.flower!.color), 1, { finish: e.flower!.finish }) > 0) {
        api.ui.toast(t('Карманы полны'))
        return false
      }
      if (e.transform) items().lift(ctx.actor, flowerItem(s, e.flower!.color), e.transform)
      api.entities.despawn(e)
    }
    interactions.register({
      id: 'garden:pick',
      entity: 'flower',
      priority: 20,
      anim: 'pickup',
      sound: 'core:pickup',
      label: 'Сорвать',
      when: (ctx) => !ctx.held || !api.registry('items').isTagged(ctx.held, '#core:watering_cans'),
      run: pickUp,
    })

    interactions.register({
      id: 'garden:dig_up',
      tool: '#core:shovels',
      entity: 'flower',
      priority: 45,
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      label: 'Выкопать',
      run: pickUp,
    })

    const plantable = (ctx: InteractionContext) => !ctx.entities.length && ctx.y >= 0 && soilAt(ctx.x, ctx.z) !== null
    const plant = (ctx: InteractionContext, speciesId: string, color: string) => {
      const unit = items().takeHeld(ctx.actor, ctx.held!)
      if (!unit) return false
      spawnFlower(speciesId, color, ctx.x, ctx.y + 1, ctx.z, unit.finish)
    }
    const fromFlowerItem = (held: string | null) => {
      for (const s of species.all()) for (const c of Object.keys(s.colors)) if (flowerItem(s, c) === held) return { s, c }
      return null
    }
    interactions.register({
      id: 'garden:plant_flower',
      tool: '#garden:flowers',
      block: '#core:flora_soil',
      priority: 12,
      label: 'Посадить',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => plantable(ctx) && !!fromFlowerItem(ctx.held),
      run: (ctx) => {
        const f = fromFlowerItem(ctx.held)!
        return plant(ctx, f.s.id, f.c)
      },
    })
    interactions.register({
      id: 'garden:plant_seeds',
      tool: '#garden:seeds',
      block: '#core:flora_soil',
      priority: 12,
      label: 'Посеять',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => plantable(ctx) && species.all().some((s) => seedsItem(s) === ctx.held),
      run: (ctx) => {
        const s = species.all().find((x) => seedsItem(x) === ctx.held)!
        return plant(ctx, s.id, s.base[Math.floor(api.random() * s.base.length)]!)
      },
    })

    // Watered flowers glint now and then (so you can see which ones you watered today).
    let glintIn = 0
    api.systems.add({
      id: 'glints',
      outdoors: true, // the island waits while you're in a room
      phase: 'frame',
      run: ({ dt }) => {
        if ((glintIn -= dt) > 0) return
        glintIn = 0.7
        const today = api.time.dayIndex
        const c = api.render.camera.target
        for (const e of api.entities.query('flower', 'transform')) {
          if (e.flower.watered !== today || Math.random() > 0.35) continue
          if (Math.hypot(e.transform.x - c.x, e.transform.z - c.z) > 14) continue
          api.fx.burst('core:glint', { x: e.transform.x, y: e.transform.y + 0.45, z: e.transform.z }, { color: '#bfe8ff', amount: 0.5 })
        }
      },
    })

    api.commands.register({
      name: 'flowers',
      description: 'Цветы на острове по видам и цветам',
      run: () => {
        const by = new Map<string, number>()
        for (const e of api.entities.query('flower')) {
          const k = `${species.get(e.flower.species)?.name ?? e.flower.species}, ${COLOR_NAMES[e.flower.color] ?? e.flower.color}`
          by.set(k, (by.get(k) ?? 0) + 1)
        }
        return (
          [...by]
            .sort()
            .map(([k, n]) => `${String(n).padStart(4)}  ${k}`)
            .join('\n') || 'цветов нет'
        )
      },
    })
  },
})
