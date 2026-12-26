/**
 * Landscaping: paths and the shape of the land.
 * - Path kits (content/landscaping/landscaping.paths.json5) pave a cell of grass, sand or soil; the
 *   action on a path, the same kit or a shovel in hand, lifts it and gives the kit back.
 * - The small shovel (`#core:shovels`) digs holes where one stands level; either shovel fills them again.
 * - The big shovel (`#core:big_shovels`, sold by Тоша) shapes the land as it is set to: puts land on or takes it
 *   off (`terraform.ts` has the rules). What a shovel is about to do is drawn on the cell; where it can't, red and why.
 */
import { pavingDyes } from './dyes'
import { type Finish, definePlugin, signal, ui, z, type InteractionContext, type InteractionDef, type RegistryEntry, registerStrings, t as tr } from '@sdk'
import { createPreview, type PreviewShape } from './preview'
import { isJob, shovelJob, TERRAFORM_MODES, type Job, type Refusal, type ShovelMode, type Spot, type TerraformMode } from './terraform'
import english from './landscaping.en.json'

// English under the Russian text: paths and what they are laid from
registerStrings('en', english)

export interface PathDef extends RegistryEntry {
  name: string
  block: string
  price: number
  /** Ordered from the island office's catalogue instead of sold at the stall. */
  catalog?: boolean
  /** The surface of a sample of it (a `materials` id and its tint). */
  look?: { material: string; color: string }
}

/**
 * Shaping the ground by the shovel's own rules, for whoever brings another tool to it (a hoe, a spade of a
 * mod's): what may be done at a cell and why not, and doing it.
 */
export interface GroundWork {
  /** What a tool working in this way would do at the cell (`ctx` as an interaction gets it), or why it would not. */
  job(ctx: InteractionContext, mode: ShovelMode): Job | Refusal
  /** Do it: dig the hole or fill it in, put a step of land on, take one off. False: nothing was done. */
  work(ctx: InteractionContext, mode: ShovelMode): boolean
  /** A refusal in words, for a label or a toast. */
  reason(refusal: Refusal): string
  /** Was land put on there: does the column stand higher than the island had it? */
  raised(x: number, z: number): boolean
}

declare module '@sdk' {
  interface Registries {
    'landscaping:paths': PathDef
  }
  interface Services {
    'landscaping:ground': GroundWork
  }
}

const Config = z.object({
  /** Blocks a path can replace. */
  pavable: z.array(z.string()).default(['core:grass', 'core:sand', 'core:dirt']),
  pathStack: z.number().int().min(1).max(99).default(30).meta({ label: 'path stack', step: 1 }),
  /** Blocks on top of the island as made (the world's levels cap it: at most 4 above the ground). */
  maxUp: z.number().int().min(0).max(8).default(4).meta({ label: 'raise up to', step: 1 }),
  maxDown: z.number().int().min(0).max(8).default(1).meta({ label: 'dig down to', step: 1 }),
  /** Raised ground: grass on top, soil under it. */
  top: z.string().default('core:grass'),
  under: z.string().default('core:dirt'),
  /** What the shovel is about to do, drawn on the cell. */
  preview: z
    .object({
      put: z.string().default('#7fd4a8').meta({ format: 'color' }),
      take: z.string().default('#f5b855').meta({ format: 'color' }),
      no: z.string().default('#e5604d').meta({ format: 'color' }),
      opacity: z.number().min(0.05).max(0.6).default(0.26).meta({ step: 0.01 }),
      rim: z.number().min(0.02).max(0.2).default(0.06).meta({ step: 0.01 }),
      /** Looked at again this often (s), and why not is said after pointing there this long (s). */
      every: z.number().min(0.02).max(1).default(0.1).meta({ step: 0.01 }),
      hintAfter: z.number().min(0).max(3).default(0.5).meta({ step: 0.1 }),
    })
    .prefault({}),
})

const MODE_NAMES: Record<TerraformMode, string> = { raise: 'Насыпать', lower: 'Срыть' }
/** Why the shovel can't. */
const REFUSALS: Record<Refusal, string> = {
  path: 'Сначала снимите дорожку',
  water: 'Здесь вода',
  hard: 'Здесь слишком твёрдо',
  rock: 'Это скала: её не выкопать',
  built: 'Это часть постройки: её не снять',
  thing: 'Здесь что-то стоит',
  self: 'Вы сами тут стоите',
  uneven: 'Ямку копают там, где стоят: на том же уровне',
  edge: 'У самого края ямку не выкопать',
  reach: 'Не достать: насыпают вровень с собой или ниже',
  high: 'Выше насыпать нельзя',
  low: 'Ниже срыть нельзя',
  hole: 'Рядом ямка: сначала закопайте её',
}
const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const
/** Cells that touch one only by a corner: water comes in there as well. */
const CORNERS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const

/**
 * Heights of the island as generated: terraforming stays within a few blocks of them (a loaded island
 * has its own, with those of the reshaped columns from the save over them). Outside the plugin: it outlives a reload of it (content edited in the game doesn't generate the island again).
 */
let original: Int16Array | null = null

export default definePlugin({
  id: 'landscaping',
  version: '0.1.0',
  description: 'Дорожки и лопаты: ямки, насыпи, уступы',
  dependsOn: ['items', 'tools'],
  optionalDependsOn: ['decking'],

  setup(api) {
    const cfg = api.config.define(Config)
    const paths = api.createRegistry<PathDef>(
      'landscaping:paths',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        block: z.string(),
        price: z.number().int().min(0).default(50),
        catalog: z.boolean().optional(),
        look: z.object({ material: z.string(), color: z.string() }).optional(),
      }),
    )
    const inventory = () => api.services.get('items:inventory')
    /** The paths by their blocks. */
    let laid: Map<string, PathDef> | null = null
    paths.onChange(() => (laid = null))
    const byBlock = () => (laid ??= new Map(paths.all().map((p) => [p.block, p])))

    const registerItems = () => {
      const items = api.registry('items')
      for (const p of paths.all()) {
        if (items.has(p.id)) continue
        items.register({
          id: p.id,
          name: p.name,
          description: 'Проложите дорожку: действие на траве, песке или земле.',
          stack: cfg.pathStack,
          price: p.price,
          icon: { block: p.block },
          tags: ['landscaping:paths', 'landscaping:path_tools', ...(p.catalog ? ['landscaping:catalog_paths'] : [])],
        })
      }
    }
    api.events.on('content:loaded', registerItems)
    registerItems()

    // What each paved cell was before (to give it back), saved with the island.
    const dyes = new Map<string, Finish>()
    const repaint = pavingDyes(api, dyes, (id) => byBlock().get(id)?.look?.material)
    const under = new Map<string, string>()
    const key = (x: number, z: number) => `${x},${z}`
    /** What the big shovel is set to. */
    const mode = signal<TerraformMode>('raise')
    const isTerraform = (m: unknown): m is TerraformMode => TERRAFORM_MODES.includes(m as TerraformMode)
    interface Saved {
      dyes?: Array<[string, Finish]>
      under: Array<[string, string]>
      /** Older islands may say 'hole': that is the small shovel's now. */
      mode: ShovelMode
      /** How high the columns were that the big shovel has changed; null: a save from before they were kept. */
      shaped: Array<[string, number]> | null
    }
    const shaped = new Map<string, number>()
    /** The loaded save does not say which columns were changed. */
    let unsaid = false
    api.save.register<Saved>({
      version: 4,
      save: () => ({ dyes: [...dyes], under: [...under], mode: mode.value, shaped: [...shaped] }),
      load: (d) => {
        under.clear()
        dyes.clear()
        shaped.clear()
        unsaid = !d.shaped
        for (const [k, y] of d.shaped ?? []) shaped.set(k, y)
        repaint()
        for (const [k, f] of d.dyes ?? []) dyes.set(k, f)
        for (const [k, v] of d.under) under.set(k, v)
        mode.value = isTerraform(d.mode) ? d.mode : 'raise'
      },
      migrations: {
        1: (d) => ({ under: d as Saved['under'], mode: 'raise' }),
        2: (d) => d,
        3: (d) => ({ ...(d as object), shaped: null }),
      },
    })
    api.events.on('world:generated', () => {
      const sx = api.world.sizeX
      original = new Int16Array(sx * api.world.sizeZ)
      for (let z = 0; z < api.world.sizeZ; z++) for (let x = 0; x < sx; x++) original[x + z * sx] = api.world.surfaceY(x, z)
      under.clear()
      dyes.clear()
      shaped.clear()
      unsaid = false
      repaint()
    })
    const holes = api.services.get('tools:holes')
    // The heights read off a loaded island are those it was left at: with its holes, and hills put on. (The world is the
    // island now, also when the save was made in a room.)
    api.events.on('save:loaded', () => {
      if (!original) return
      const sx = api.world.sizeX
      // Where the save does not say what was put on, whatever stands over the natural levels was: from now on it is known.
      // (Islands made before 0.16, over their sea, have terraces higher than that: they are left as they stand.)
      const natural = unsaid && api.world.sea >= api.world.ground ? api.world.ground + api.world.tier : Infinity
      unsaid = false
      for (let i = 0; i < original.length; i++) {
        const x = i % sx
        const z = (i - x) / sx
        const k = key(x, z)
        const hole = holes.at(x, z)
        if (hole) original[i] = hole.y + 1
        if (original[i]! > natural) shaped.set(k, natural)
        original[i] = shaped.get(k) ?? original[i]!
      }
    })

    const outdoors = () => !api.interiors.current

    const interactions = api.registry('interactions')
    interactions.register({
      id: 'landscaping:pave',
      tags: ['core:paving'],
      tool: '#landscaping:paths',
      priority: 25,
      label: 'Проложить дорожку',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => {
        const p = paths.get(ctx.held ?? '')
        if (!p || !outdoors() || ctx.block === p.block) return false
        // (a hole filled in would bury the path at its bottom)
        if (holes.at(ctx.x, ctx.z)) return false
        const paved = byBlock().has(ctx.block)
        return (paved || cfg.pavable.includes(ctx.block)) && api.world.getBlock(ctx.x, ctx.y + 1, ctx.z) === api.world.AIR && !api.world.blockerAt(ctx.x, ctx.z)
      },
      run: (ctx) => {
        const p = paths.get(ctx.held!)!
        const unit = inventory().takeHeld(ctx.actor, p.id)
        if (!unit) return false
        const cell = key(ctx.x, ctx.z),
          finish = dyes.get(cell)
        if (unit.finish) dyes.set(cell, unit.finish)
        else dyes.delete(cell)
        repaint()
        const prev = byBlock().get(ctx.block)
        if (prev) {
          // repaving gives the old kit back
          if (inventory().add(ctx.actor, prev.id, 1, { quiet: true, finish }) > 0)
            inventory().spawnDrop(prev.id, 1, ctx.x + 0.5, ctx.y + 1, ctx.z + 0.5, finish)
        } else under.set(key(ctx.x, ctx.z), ctx.block)
        api.world.setBlock(ctx.x, ctx.y, ctx.z, p.block)
      },
    })
    const unpave: Omit<InteractionDef, 'id'> = {
      tags: ['core:lifts'],
      label: 'Снять дорожку',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      when: (ctx) => outdoors() && byBlock().has(ctx.block),
      run: (ctx) => {
        const p = byBlock().get(ctx.block)!
        if (inventory().add(ctx.actor, p.id, 1, { moved: true, finish: dyes.get(key(ctx.x, ctx.z)) }) > 0) {
          api.ui.toast(tr('Карманы полны'))
          return false
        }
        api.world.setBlock(ctx.x, ctx.y, ctx.z, under.get(key(ctx.x, ctx.z)) ?? cfg.top)
        under.delete(key(ctx.x, ctx.z))
        dyes.delete(key(ctx.x, ctx.z))
        repaint()
      },
    }
    interactions.register({ ...unpave, id: 'landscaping:unpave', tool: '#landscaping:path_tools', button: 'secondary', priority: 30 })
    // the small shovel takes what lies on the path and the snow first: never a choice of two
    interactions.register({ ...unpave, id: 'landscaping:unpave_bare', tool: '#core:shovels', priority: -1 })

    // --- the shovels --------------------------------------------------------------------------
    const blocks = api.registry('blocks')
    const spot: Spot = {
      stand: 0,
      original: 0,
      feet: 0,
      ground: 'soil',
      thing: false,
      self: false,
      hole: false,
      level: true,
      holeBy: 0,
      waterBy: 0,
    }
    const wet = (x: number, y: number, z: number) => blocks.isTagged(api.world.getBlock(x, y, z), '#core:liquid')
    const groundOf = ({ x, y, z, block }: InteractionContext): Spot['ground'] => {
      if (cfg.pavable.includes(block)) return 'soil'
      if (byBlock().has(block)) return 'path'
      if (wet(x, y, z)) return 'water'
      if (blocks.isTagged(block, '#core:rock')) return 'rock'
      return blocks.get(block)?.laid ? 'built' : 'hard'
    }
    /** What a shovel in this mode would do there, or why it wouldn't. */
    const jobAt = (ctx: InteractionContext, m: ShovelMode) => {
      if (!outdoors() || !original) return 'hard'
      const { x, y, z } = ctx
      const t = ctx.actor.transform
      const s = spot
      s.stand = y + 1
      s.original = original[x + z * api.world.sizeX] ?? s.stand
      s.feet = t?.y ?? s.stand
      s.hole = !!holes.at(x, z)
      s.ground = groundOf(ctx)
      s.self = !!t && Math.floor(t.x) === x && Math.floor(t.z) === z
      // (what was dropped into a hole comes up as it is filled)
      s.thing =
        ctx.entities.some((e) => !s.hole || !e.item) || !!api.world.blockerAt(x, z) || (!s.hole && api.hooks.run('movement:blocked', false, { x, y: y + 1, z }))
      s.level = true
      s.holeBy = s.waterBy = 0
      const waterAt = (nx: number, nz: number) => {
        for (let wy = s.stand + 1; wy >= s.stand - api.world.tier; wy--) if (wet(nx, wy, nz)) return wy + 1
        return 0
      }
      for (const [dx, dz] of AROUND) {
        const hole = holes.at(x + dx, z + dz)
        if (hole) s.holeBy = Math.max(s.holeBy, hole.y + 1)
        else if (!api.world.isSolid(x + dx, y, z + dz)) s.level = false
        s.waterBy = Math.max(s.waterBy, waterAt(x + dx, z + dz))
      }
      for (const [dx, dz] of CORNERS) s.waterBy = Math.max(s.waterBy, waterAt(x + dx, z + dz))
      // the top level only holds things put on top; the ground level is where the sea is
      const limits = { maxUp: cfg.maxUp, maxDown: cfg.maxDown, maxHeight: api.world.topY, minHeight: api.world.ground - 1, tier: api.world.tier }
      return shovelJob(m, s, limits)
    }
    /** The small shovel digs holes; the big one does what it is set to. */
    const modeFor = (ctx: InteractionContext): ShovelMode => (ctx.held && api.registry('items').isTagged(ctx.held, '#core:big_shovels') ? mode.value : 'hole')
    const does = (op: 'hole' | 'raise' | 'lower') => (ctx: InteractionContext) => {
      const job = jobAt(ctx, op === 'hole' ? 'hole' : mode.value)
      return isJob(job) && job.op === op
    }
    const stepOf = (ctx: InteractionContext) => {
      const job = jobAt(ctx, mode.value)
      return isJob(job) ? job.step : 0
    }
    /** The column is about to change: how high it was goes into the save. */
    const reshape = ({ x, z }: InteractionContext) => {
      const k = key(x, z)
      if (!shaped.has(k)) shaped.set(k, original![x + z * api.world.sizeX]!)
    }
    const raise = (ctx: InteractionContext, n: number) => {
      reshape(ctx)
      const soil = ctx.block === cfg.top ? cfg.under : ctx.block
      for (let i = 0; i < n; i++) api.world.setBlock(ctx.x, ctx.y + i, ctx.z, soil)
      return api.world.setBlock(ctx.x, ctx.y + n, ctx.z, ctx.block === cfg.under ? cfg.top : ctx.block)
    }
    const lower = (ctx: InteractionContext, n: number) => {
      reshape(ctx)
      for (let i = 0; i < n; i++) if (!api.world.setBlock(ctx.x, ctx.y - i, ctx.z, api.world.AIR)) return false
      // the new top is like the old one
      return api.world.setBlock(ctx.x, ctx.y - n, ctx.z, ctx.block)
    }
    // (the same rules and the same work for a tool that is not the shovel)
    api.services.provide('landscaping:ground', {
      job: (ctx, m) => {
        const job = jobAt(ctx, m)
        return isJob(job) ? { op: job.op, step: job.step } : job
      },
      work: (ctx, m) => {
        const job = jobAt(ctx, m)
        if (!isJob(job)) return false
        if (job.op === 'fill') return holes.fill(ctx.x, ctx.z)
        if (job.op === 'hole') return holes.dig(ctx.x, ctx.y, ctx.z)
        return job.op === 'raise' ? raise(ctx, job.step) : lower(ctx, job.step)
      },
      reason: (refusal) => tr(REFUSALS[refusal]),
      raised: (x, z) => api.world.surfaceY(x, z) > (shaped.get(key(x, z)) ?? Infinity),
    })
    const shovel = { tool: '#core:big_shovels', sound: 'core:dig', particles: 'core:clods', particleColor: 'block' as const }
    interactions.register({
      ...shovel,
      tool: '#core:shovels',
      id: 'landscaping:hole',
      tags: ['core:digs', 'core:holes'],
      priority: 10,
      label: 'Выкопать ямку',
      when: does('hole'),
      run: (ctx) => holes.dig(ctx.x, ctx.y, ctx.z),
    })
    interactions.register({
      ...shovel,
      id: 'landscaping:raise',
      priority: 20,
      label: 'Насыпать',
      when: does('raise'),
      run: (ctx) => raise(ctx, stepOf(ctx)),
    })
    interactions.register({
      ...shovel,
      id: 'landscaping:lower',
      tags: ['core:digs'],
      priority: 20,
      label: 'Срыть',
      when: does('lower'),
      run: (ctx) => lower(ctx, stepOf(ctx)),
    })
    interactions.register({
      id: 'landscaping:shovel_refuse',
      tool: '#core:diggers',
      priority: -5,
      idle: true,
      label: (ctx) => {
        const job = jobAt(ctx, modeFor(ctx))
        return isJob(job) ? '' : tr(REFUSALS[job])
      },
      sound: 'ui:close',
      particles: 'core:dust',
      run: (ctx) => {
        const job = jobAt(ctx, modeFor(ctx))
        if (!isJob(job)) api.ui.toast(`${tr(REFUSALS[job])}.`)
      },
    })

    // --- its modes ----------------------------------------------------------------------------
    const isHeld = (tag: string) => {
      const player = api.entities.player()
      const held = player && inventory().held(player)
      return !!held && api.registry('items').isTagged(held, tag)
    }
    const setMode = (m: TerraformMode) => {
      if (mode.value === m) return
      mode.value = m
      api.audio.play('ui:click')
      lookIn = 0
    }
    const modeKey = api.input.action('mode', ['KeyV', 'Pad11'], 'Большая лопата: насыпать, срыть')
    api.input.on(modeKey, () => {
      if (!api.ui.modalOpen.value && !api.control.locked && isHeld('#core:big_shovels'))
        setMode(TERRAFORM_MODES[(TERRAFORM_MODES.indexOf(mode.value) + 1) % TERRAFORM_MODES.length]!)
    })
    const showModes = signal(false)
    const modes = TERRAFORM_MODES.map((id) => ({
      id,
      get label() {
        return tr(MODE_NAMES[id])
      },
    }))
    /** Why it can't there: said when one points there for a while. */
    const why = signal<string | null>(null)
    api.ui.slot(
      'hud.bottomRight',
      () =>
        showModes.value || why.value ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '16px' }}>
            {why.value ? <ui.Pill>{why.value}</ui.Pill> : null}
            {showModes.value ? (
              <ui.Modes items={modes} value={mode.value} onPick={(id) => isTerraform(id) && setMode(id)} hint={api.input.keyLabel(modeKey)} />
            ) : null}
          </div>
        ) : null,
      { order: -10 },
    )

    // --- what it is about to do ---------------------------------------------------------------
    const preview = createPreview(api, cfg.preview)
    api.onDispose(() => preview.dispose())
    let target: { x: number; z: number } | null = null
    let lookIn = 0
    let pointedFor = 0
    let reason: string | null = null
    const shape: PreviewShape = { x: 0, z: 0, y: 0, h: 0, as: 'no' }
    api.events.on('player:target', ({ x, z }) => {
      target = { x, z }
      pointedFor = 0
      lookIn = 0
    })
    /** Draw what would be done at the target; returns why nothing can be. */
    const look = (): string | null => {
      const ctx = api.interactions.at(api.entities.player()!, target!.x, target!.z)
      const def = api.interactions.options(ctx)[0]
      shape.x = ctx.x
      shape.z = ctx.z
      shape.y = ctx.y + 1
      shape.h = 0
      if (!def) {
        preview.hide()
        return null
      }
      if (def.idle) {
        shape.as = 'no'
        preview.show(shape)
        return api.interactions.label(def, ctx)
      }
      // (whoever's action fills a hole in: the shovel's own, a mod's spade)
      if (interactions.isTagged(def.id, '#core:hole_fills')) {
        shape.as = 'put'
        shape.y = holes.at(ctx.x, ctx.z)?.y ?? ctx.y + 1
        shape.h = 1
      } else if (def.id === 'landscaping:hole' || interactions.isTagged(def.id, '#core:lifts')) shape.as = 'take'
      else if (def.id === 'landscaping:raise') {
        shape.as = 'put'
        shape.h = stepOf(ctx)
      } else if (def.id === 'landscaping:lower') {
        shape.as = 'take'
        shape.h = stepOf(ctx)
        shape.y -= shape.h
      } else {
        // something else altogether (snow cleared, a find dug up)
        preview.hide()
        return null
      }
      preview.show(shape)
      return null
    }
    api.systems.add({
      id: 'preview',
      outdoors: true,
      phase: 'render',
      run: ({ dt }) => {
        const free = !api.ui.modalOpen.value && !api.ui.cinema.value && outdoors()
        const big = free && isHeld('#core:big_shovels')
        if (showModes.value !== big) showModes.value = big
        if (!target || !free || !(big || isHeld('#core:diggers'))) {
          preview.hide()
          if (why.value) why.value = null
          return
        }
        pointedFor += dt
        if ((lookIn -= dt) <= 0) {
          lookIn = cfg.preview.every
          reason = look()
        }
        const say = reason && pointedFor >= cfg.preview.hintAfter ? reason : null
        if (why.value !== say) why.value = say
      },
    })
  },
})
