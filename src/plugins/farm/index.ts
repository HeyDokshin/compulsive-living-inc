/**
 * The vegetable patch: ten crops (content/farm/farm.crops.json5) sown from seed bags on grass soil,
 * each in its own seasons. A crop grows a stage per few good days — in season and with water from
 * the can or the rain (growth.ts); out of season or dry it waits, it never withers. A ripe crop is
 * picked by hand (some grow back), a shovel digs one up. The harvest is cooked, gifted, ordered or
 * sold. Seeds are sold next to the flower seeds.
 */
import { definePlugin, t, z, type Entity, type InteractionContext, type RegistryEntry, type Season } from '@sdk'
import { afterHarvest, daysToRipe, growDay, harvestYield, inSeason, RIPE, type CropRule } from './growth'
import './strings'

export interface CropDef extends RegistryEntry, CropRule {
  short: string
  yield: [number, number]
  price: number
}

const CropSchema = z.looseObject({
  id: z.string(),
  short: z.string(),
  seasons: z.array(z.enum(['spring', 'summer', 'autumn', 'winter'])).min(1),
  stageDays: z.array(z.number().int().min(1)).length(RIPE),
  thirst: z.number().int().min(0).default(0),
  regrow: z
    .number()
    .int()
    .min(0)
    .max(RIPE - 1)
    .optional(),
  yield: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
  price: z.number().int().min(0).default(50),
})

declare module '@sdk' {
  interface Components {
    crop?: { crop: string; stage: number; days: number; sheltered?: boolean; watered: number }
  }
  interface Registries {
    'farm:crops': CropDef
  }
  interface GameEvents {
    'farm:harvested': { crop: string; item: string; count: number }
  }
}

const Config = z.object({
  /** Soil of a crop watered today / dry. */
  wetSoil: z.string().default('#5e412c').meta({ color: true }),
  drySoil: z.string().default('#8a6446').meta({ color: true }),
  /** Crops on the island at most (sowing stops there). */
  maxCrops: z.number().int().min(10).max(2000).default(300).meta({ label: 'max crops', step: 10 }),
})

const STAGE_MODELS = ['farm:mound', 'farm:sprout', 'farm:young']
const produceItem = (c: CropDef) => `farm:${c.short}`
const seedsItem = (c: CropDef) => `farm:seeds_${c.short}`
const cropName = (c: CropDef) => t(`farm.c.${c.short}`)
const seasonsText = (seasons: readonly Season[]) => seasons.map((s) => t(`farm.season.${s}`)).join(', ')

export default definePlugin({
  id: 'farm',
  version: '0.1.0',
  description: 'Грядки: десять сезонных культур из семян, полив, урожай',
  dependsOn: ['items'],
  optionalDependsOn: ['weather', 'daily'],

  setup(api) {
    const cfg = api.config.define(Config)
    const crops = api.createRegistry<CropDef>('farm:crops', CropSchema as never)
    const inventory = () => api.services.get('items:inventory')
    api.components.define(
      'crop',
      z.object({
        crop: z.string(),
        stage: z.number().int().default(0),
        days: z.number().int().default(0),
        sheltered: z.boolean().optional(),
        watered: z.number().int().default(-1),
        grown: z.number().int().optional(),
      }),
    )

    // Harvest and seed bags for every crop — generated from the crop data.
    const registerItems = () => {
      const reg = api.registry('items')
      for (const c of crops.all()) {
        const produce = produceItem(c)
        if (!reg.has(produce))
          reg.register({
            id: produce,
            name: cropName(c),
            stack: 20,
            model: produce,
            tags: ['farm:crops', ...c.seasons.map((s) => `farm:${s}`)],
            price: c.price,
            held: { tilt: 0, scale: 1 },
          })
        const seeds = seedsItem(c)
        if (!reg.has(seeds))
          reg.register({
            id: seeds,
            name: t('farm.seeds', { name: cropName(c).toLocaleLowerCase() }),
            description: t('farm.seeds.about', { seasons: seasonsText(c.seasons) }),
            stack: 20,
            model: 'farm:seeds',
            pictures: produceItem(c),
            tags: ['farm:seeds'],
            price: Math.max(10, Math.round(c.price * 0.5)),
            held: { tilt: 0, scale: 1 },
          })
      }
    }
    api.events.on('content:loaded', registerItems)
    registerItems()

    const look = (e: Entity) => {
      const p = e.crop!
      const c = crops.get(p.crop)
      if (!c) return
      api.render.setModel(e, {
        shape: 'voxel',
        ref: p.stage >= RIPE ? `farm:plant_${c.short}` : STAGE_MODELS[p.stage]!,
        palette: { m: p.watered === api.time.dayIndex ? cfg.wetSoil : cfg.drySoil },
        size: [1, 1, 1],
        color: '#ccc',
        anchor: 'bottom',
        instanced: true,
      })
      e.name = cropName(c)
    }
    api.events.on('plugin:loaded', ({ id }) => {
      if (id === api.id) for (const e of api.entities.world.with('crop')) look(e)
    })

    // --- each morning: yesterday's good day ---------------------------------------------------
    const rainedOn = (day: number) => (api.services.has('weather:forecast') ? api.services.get('weather:forecast').rainedOn(day) : false)
    api.events.on('time:day', ({ dayIndex }) => {
      const season = api.time.season
      for (const e of api.entities.world.with('crop')) {
        const c = crops.get(e.crop.crop)
        if (c && growDay(c, e.crop, dayIndex - 1, season, rainedOn)) look(e)
        else if (e.crop.watered === dayIndex - 1) look(e) // the soil dries
      }
    })

    // --- sowing, watering, picking -------------------------------------------------------------
    const blocks = api.registry('blocks')
    api.events.on('session:started', () => {
      if (api.interiors.current) return
      for (const { crop, transform } of api.entities.world.with('crop', 'transform')) {
        const x = Math.floor(transform.x),
          z = Math.floor(transform.z)
        crop.sheltered = blocks.isTagged(api.world.getBlock(x, api.world.surfaceY(x, z) - 1, z), '#farm:sheltered')
      }
    })
    const soilFree = (ctx: InteractionContext) => {
      if (ctx.entities.length || ctx.y < 0) return false
      const { x, z } = ctx
      const y = api.world.surfaceY(x, z)
      if (y <= 0 || api.world.getBlock(x, y, z) !== api.world.AIR) return false
      const ground = api.world.getBlock(x, y - 1, z)
      if (!blocks.isTagged(ground, '#core:flora_soil') && !blocks.isTagged(ground, '#farm:sheltered')) return false
      if (api.hooks.run('movement:blocked', false, { x, y, z }) || api.hooks.run('place:blocked', false, { x, y, z })) return false
      for (const e of api.entities.world.with('transform')) if (Math.floor(e.transform.x) === x && Math.floor(e.transform.z) === z) return false
      return true
    }
    const fromSeeds = (held: string | null) => crops.all().find((c) => seedsItem(c) === held) ?? null
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'farm:sow',
      tool: '#farm:seeds',
      priority: 13,
      label: () => t('farm.sow'),
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => !!fromSeeds(ctx.held) && soilFree(ctx),
      run: (ctx) => {
        const c = fromSeeds(ctx.held)!
        const sheltered = blocks.isTagged(ctx.block, '#farm:sheltered')
        if (!sheltered && !inSeason(c, api.time.season)) {
          api.ui.toast(t('farm.sow.off', { name: cropName(c), seasons: seasonsText(c.seasons) }))
          return false
        }
        if ([...api.entities.world.with('crop')].length >= cfg.maxCrops) return false
        if (inventory().remove(ctx.actor, ctx.held!, 1) !== 1) return false
        const e = api.entities.spawn({
          transform: { x: ctx.x + 0.5, y: ctx.y + 1, z: ctx.z + 0.5, rotY: harvestYield([0, 3], ctx.x, ctx.z, 0) * (Math.PI / 2) },
          crop: { crop: c.id, sheltered, stage: 0, days: 0, watered: -1 },
          blobShadow: { radius: 0.2, opacity: 0.15 },
        })
        look(e)
      },
    })
    interactions.register({
      id: 'farm:water',
      tool: '#core:watering_cans',
      entity: 'crop',
      priority: 31,
      label: (ctx) => (ctx.target!.crop!.watered === api.time.dayIndex ? t('farm.watered') : t('farm.water')),
      sound: 'core:splash',
      particles: 'core:splash',
      run: (ctx) => {
        const p = ctx.target!.crop!
        if (p.watered === api.time.dayIndex) return false
        p.watered = api.time.dayIndex
        look(ctx.target!)
      },
    })
    interactions.register({
      id: 'farm:dig',
      tool: '#core:shovels',
      entity: 'crop',
      priority: 31,
      label: () => t('farm.dig'),
      sound: 'core:dig',
      particles: 'core:clods',
      run: (ctx) => {
        const e = ctx.target!
        const c = crops.get(e.crop!.crop)
        // a seed not yet up comes back as a seed
        if (c && e.crop!.stage === 0) inventory().give(ctx.actor, seedsItem(c), 1)
        api.entities.despawn(e)
      },
    })
    interactions.register({
      id: 'farm:pick',
      entity: 'crop',
      priority: 21,
      anim: 'pickup',
      sound: 'core:pickup',
      label: (ctx) => {
        const p = ctx.target!.crop!
        const c = crops.get(p.crop)
        if (!c || p.stage >= RIPE) return t('farm.pick')
        if (!p.sheltered && !inSeason(c, api.time.season)) return t('farm.waiting', { name: cropName(c), seasons: seasonsText(c.seasons) })
        return t('farm.growing', { name: cropName(c), days: daysToRipe(c, p) })
      },
      when: (ctx) => {
        const held = ctx.held ?? ''
        const reg = api.registry('items')
        return !reg.isTagged(held, '#core:watering_cans') && !reg.isTagged(held, '#core:shovels')
      },
      run: (ctx) => {
        const e = ctx.target!
        const p = e.crop!
        const c = crops.get(p.crop)
        if (!c || p.stage < RIPE) return false
        const x = Math.floor(e.transform!.x)
        const z = Math.floor(e.transform!.z)
        const n = harvestYield(c.yield, x, z, api.time.dayIndex)
        const item = produceItem(c)
        const left = inventory().add(ctx.actor, item, n)
        if (left >= n) {
          api.ui.toast(t('farm.full'))
          return false
        }
        if (left > 0) inventory().spawnDrop(item, left, e.transform!.x, e.transform!.y, e.transform!.z)
        api.events.emit('farm:harvested', { crop: c.id, item, count: n })
        const next = afterHarvest(c, p)
        if (!next) return void api.entities.despawn(e)
        Object.assign(p, next)
        look(e)
      },
    })

    // the morning narrator mentions what is ripe
    try {
      api.registry('daily:sections').register({
        id: 'farm:ripe',
        order: 30,
        line: () => {
          let n = 0
          for (const e of api.entities.world.with('crop')) if (e.crop.stage >= RIPE) n++
          return n ? { icon: '🥕', text: t('farm.daily', { count: n }) } : null
        },
      })
    } catch {
      // no morning narrator
    }

    api.commands.register({
      name: 'farm',
      description: 'Грядки: farm (что растёт) · farm seeds (по 5 семян всех культур) · farm ripe (всё созрело) · farm grow (+1 хороший день)',
      usage: '[seeds|ripe|grow]',
      run: ([what]) => {
        const all = [...api.entities.world.with('crop')]
        const player = [...api.entities.world.with('player')][0]
        if (what === 'seeds' && player) for (const c of crops.all()) inventory().give(player, seedsItem(c), 5)
        for (const e of all) {
          const c = crops.get(e.crop.crop)
          if (!c) continue
          if (what === 'ripe') Object.assign(e.crop, { stage: RIPE, days: 0 })
          if (what === 'grow') growDay(c, e.crop, api.time.dayIndex, c.seasons[0]!, () => true)
          if (what === 'ripe' || what === 'grow') look(e)
        }
        const by = new Map<string, number[]>()
        for (const e of all) {
          const k = crops.get(e.crop.crop) ? cropName(crops.get(e.crop.crop)!) : e.crop.crop
          const s = by.get(k) ?? [0, 0, 0, 0]
          s[e.crop.stage]!++
          by.set(k, s)
        }
        return [...by].map(([k, s]) => `${k.padEnd(12)} ${s.join(' / ')}`).join('\n') || 'грядок нет'
      },
    })
  },
})
