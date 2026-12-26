/**
 * Expeditions: Ося rows you from the island's pier to three small islets of their own — the tide
 * caves, the misty cape and the garden at the spring. Each is a place under the sky
 * (`interiors.define(…, { open: true })`), laid out afresh on every visit from its shape and seed
 * (`gen.ts`), so the home island is never touched and nothing of the islet is saved — only what you
 * found and solved (`progress.ts`), and its fruit trees: put there on the first visit, they are ordinary
 * entities at the islet's coordinates from then on and live by the same days as those at home (`nature`).
 *
 * On an islet: its own species to catch (rod at the water, net on land; all year, any hour), the
 * researcher Нора's notes lying about, three puzzles that help its wildlife, and the route's goal that
 * opens once they are solved, with a short story and a reward. Places, notes and puzzles are data
 * (content/expeditions/*.json5).
 */
import { definePlugin, type Entity, formatNumber, type PluginApi, type RegistryEntry, type Season, signal, t, ui, z, registerStrings } from '@sdk'
import { landBy, layout, seaAround, spread, spreadAll, Top, treeSites, type Layout, type Pt, type Shape } from './gen'
import { boarding, freshProgress, goalOpen, loadProgress, migrateProgress, putRight, touch, type Progress } from './progress'
import { leave, sit, type Spot } from './spots'
import './strings'
import english from './islets.en.json'

// English under the Russian text: the far islets' creatures and the ticket
registerStrings('en', english)

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>

export interface PlaceDef extends RegistryEntry {
  order: number
  name: string
  icon: string
  shape: Shape
  seed: number
  echo: number
  look: { tint: string; tintAmount: number; mist: number; light: number }
  decor: Partial<Record<Season | 'all', Array<{ model: string; count: number }>>>
  /** Its own trees (kinds of `nature:trees`), how many of each. */
  trees: Array<{ kind: string; count: number }>
  arrive: string
  goal: { model: string; label: string; locked: string; story: string[]; reward: { bells: number } }
  /** A far islet: sailing there takes one of this item (a ticket of the island office). */
  ticket?: string
}
export interface NoteDef extends RegistryEntry {
  place: string
  order: number
  title: string
  text: string
}
export interface PuzzleDef extends RegistryEntry {
  place: string
  kind: 'all' | 'order'
  near: 'water' | 'cover' | 'open' | 'any'
  name: string
  count: number
  model: string
  doneModel?: string
  label: string
  colors?: Array<{ name: string; color?: string; scale?: number }>
  done: string
}

declare module '@sdk' {
  interface Services {
    'expeditions:call': () => void
  }
  interface Registries {
    'expeditions:places': PlaceDef
    'expeditions:notes': NoteDef
    'expeditions:puzzles': PuzzleDef
  }
  interface Services {
    /** What's been done on the expeditions so far (ids of places and notes). */
    'expeditions:progress': { arrived(): readonly string[]; notes(): readonly string[]; finished(): readonly string[] }
  }
  interface GameEvents {
    'expeditions:arrived': { place: string }
    'expeditions:solved': { puzzle: string; place: string }
    'expeditions:finished': { place: string }
    'expeditions:note': { note: string }
  }
}

const Config = z.object({
  /** The islets' size (cells; at most 48). */
  size: z.number().int().min(24).max(48).default(44).meta({ step: 2 }),
  /** A caught fish or bug's spot is empty this long (s). */
  respawn: z.number().min(5).max(600).default(45).meta({ step: 5 }),
  fishSpots: z.number().int().min(1).max(8).default(3).meta({ label: 'fish spots', step: 1 }),
  bugSpots: z.number().int().min(1).max(8).default(3).meta({ label: 'bug spots', step: 1 }),
  shadowColor: z.string().default('#1e3442').meta({ color: true }),
  /** Flat sea drawn round the islet's world, this far (cells). */
  seaFar: z.number().int().min(16).max(480).default(200).meta({ label: 'sea backdrop', step: 8 }),
  /** The islet's trees keep this far off its things and each other (cells). */
  treeGap: z.number().int().min(2).max(8).default(3).meta({ label: 'tree gap', step: 1 }),
  /** A lit order-puzzle thing grows by this much. */
  litScale: z.number().min(1).max(2).default(1.25).meta({ step: 0.05 }),
  /** What the islets are built of. */
  blocks: z
    .object({
      grass: z.string().default('core:grass'),
      dirt: z.string().default('core:dirt'),
      sand: z.string().default('core:sand'),
      stone: z.string().default('core:stone'),
      water: z.string().default('core:water'),
    })
    .prefault({}),
})

/** What stands in a cell of the islet the player is on. */
type Thing =
  | { kind: 'dock' }
  | { kind: 'note'; note: NoteDef; obj: Obj }
  | { kind: 'puzzle'; puzzle: PuzzleDef; index: number; obj: Obj }
  | { kind: 'goal' }
  | { kind: 'fish' | 'bug'; spot: Spot }

export default definePlugin({
  id: 'expeditions',
  version: '0.1.0',
  description: 'Экспедиции: Ося отвозит на три островка — пещеры, мыс и сад у источника',
  dependsOn: ['items', 'collection', 'piers'],
  optionalDependsOn: ['onboarding', 'scenes', 'economy', 'weather', 'lighthouse', 'nature', 'minimap'],

  setup(api) {
    const cfg = api.config.define(Config)
    const places = api.createRegistry<PlaceDef>(
      'expeditions:places',
      z.looseObject({
        id: z.string(),
        order: z.number().default(0),
        name: z.string(),
        icon: z.string().default('🏝️'),
        shape: z.enum(['caves', 'cape', 'spring']),
        seed: z.number().int(),
        echo: z.number().min(0).max(1).default(0.05),
        look: z.object({ tint: z.string(), tintAmount: z.number().min(0).max(1), mist: z.number().min(0).max(1), light: z.number().min(0).max(2) }),
        decor: z.record(z.string(), z.array(z.object({ model: z.string(), count: z.number().int().min(0) }))).default({}),
        trees: z.array(z.object({ kind: z.string(), count: z.number().int().min(0) })).default([]),
        arrive: z.string(),
        ticket: z.string().optional(),
        goal: z.object({
          model: z.string(),
          label: z.string(),
          locked: z.string(),
          story: z.array(z.string()).min(1),
          reward: z.object({ bells: z.number().int().min(0).default(0) }),
        }),
      }),
    )
    const notes = api.createRegistry<NoteDef>(
      'expeditions:notes',
      z.looseObject({ id: z.string(), place: z.string(), order: z.number().default(0), title: z.string(), text: z.string() }),
    )
    const puzzles = api.createRegistry<PuzzleDef>(
      'expeditions:puzzles',
      z.looseObject({
        id: z.string(),
        place: z.string(),
        kind: z.enum(['all', 'order']),
        near: z.enum(['water', 'cover', 'open', 'any']).default('any'),
        name: z.string(),
        count: z.number().int().min(1).default(3),
        model: z.string(),
        doneModel: z.string().optional(),
        label: z.string(),
        colors: z.array(z.object({ name: z.string(), color: z.string().optional(), scale: z.number().optional() })).optional(),
        done: z.string(),
      }),
    )
    const placeList = () => places.all().sort((a, b) => a.order - b.order)
    const puzzlesOf = (place: string) => puzzles.all().filter((p) => p.place === place)
    const notesOf = (place: string) =>
      notes
        .all()
        .filter((n) => n.place === place)
        .sort((a, b) => a.order - b.order)
    const sizeOf = (p: PuzzleDef) => (p.kind === 'order' ? (p.colors?.length ?? p.count) : p.count)
    const catalog = () => api.services.get('collection:catalog')

    // --- progress ------------------------------------------------------------------------------------
    let progress: Progress = freshProgress()
    const version = signal(0)
    const touched = () => void version.value++
    api.services.provide('expeditions:progress', { arrived: () => Object.keys(progress.visits), notes: () => progress.notes, finished: () => progress.goals })
    api.save.register<Progress>({
      version: 2,
      save: () => progress,
      // a broken or partial save loses only what's broken
      load: (d) => void (progress = loadProgress(d)),
      migrations: { 1: migrateProgress },
    })
    api.events.on('session:started', () => {
      if (!api.save.hasData) progress = freshProgress()
      touched()
    })

    // each islet is a place under the sky, defined from its data
    const define = () => {
      for (const p of places.all()) api.interiors.define(p.id, { name: p.name, icon: p.icon, size: { w: cfg.size, d: cfg.size }, echo: p.echo, open: true })
      const named = api.registry('collection:places')
      for (const p of places.all()) if (!named.has(p.id)) named.register({ id: p.id, name: p.name })
    }
    define()
    api.events.on('content:loaded', define)
    const here = (): PlaceDef | undefined => {
      const id = api.interiors.current
      return id ? places.get(id) : undefined
    }

    // the scenes: Ося on arrival, the story at the route's end (scripts made from the places' data)
    const scripts = () => (api.services.find('scenes:play') ? api.findRegistry('scenes:scripts') : null)
    const scriptsFor = (p: PlaceDef) => {
      const reg = scripts()
      if (!reg) return
      const short = p.id.split(':').pop()!
      const cast = {
        osya: { name: 'exp.osya', title: 'exp.osya_title', voice: 520, speed: 0.024 },
        nora: { name: 'exp.nora', title: p.name, voice: 380, speed: 0.03 },
      }
      if (!reg.has(`expeditions:arrive_${short}`)) reg.register({ id: `expeditions:arrive_${short}`, cast, steps: [{ say: 'osya', text: p.arrive }] })
      if (!reg.has(`expeditions:story_${short}`))
        reg.register({ id: `expeditions:story_${short}`, cast, steps: p.goal.story.map((text) => ({ say: 'nora', text })) })
    }
    const play = async (p: PlaceDef, what: 'arrive' | 'story') => {
      scriptsFor(p)
      const id = `expeditions:${what}_${p.id.split(':').pop()}`
      if (!api.services.find('scenes:play') || !api.findRegistry('scenes:scripts')?.has(id)) {
        api.ui.notify(what === 'arrive' ? t(p.arrive) : p.goal.story.map((line) => t(line)).join(' '), { icon: p.icon })
        return
      }
      await api.services.find('scenes:play')?.play(id, { interrupt: true }) // (whatever was asked of them on the island is far off now)
    }

    // --- the islet: blocks and things ----------------------------------------------------------------
    const T = api.render.three
    const group = api.render.add(new T.Group())
    group.visible = false
    let built: { place: PlaceDef; l: Layout; ox: number; oz: number; things: Map<string, Thing>; spots: Spot[]; steps: Map<string, number> } | null = null
    const cellKey = (x: number, z: number) => `${x},${z}`
    /** The surface one stands on at a local cell (y of the block above the top one). */
    const surfaceAt = (l: Layout, x: number, z: number) => {
      const i = x + z * l.w
      return l.top[i] === Top.Water || l.top[i] === Top.Planks ? api.world.ground : api.world.ground + l.height[i]! - 1
    }
    /** Everything that stands on the land, on top of the snow as it lies now. */
    let snowSeen = -1
    const settle = () => {
      snowSeen = api.render.ground.snowVersion
      for (const o of group.children) {
        const land = o.userData.land as number | undefined
        if (land !== undefined) o.position.y = land + api.render.ground.lift(o.position.x, o.position.z)
      }
    }
    /** A model on the land at height `y` (`afloat`: on the water, where no snow lies). */
    const put = (
      model: string,
      x: number,
      y: number,
      z: number,
      opts: { palette?: Record<string, string>; scale?: number; rot?: number; afloat?: boolean } = {},
    ) => {
      const o = api.render.models.voxel(model, { ...(opts.palette ? { palette: opts.palette } : {}) })
      o.position.set(x, opts.afloat ? y : y + api.render.ground.lift(x, z), z)
      if (!opts.afloat) o.userData.land = y
      o.rotation.y = opts.rot ?? 0
      if (opts.scale) o.scale.multiplyScalar(opts.scale)
      group.add(o)
      return o
    }
    // the pier home and the route's end, on the islet's map
    const marks = api.findRegistry('minimap:marks')
    const at = { dock: [{ x: 0, z: 0 }], goal: [{ x: 0, z: 0 }] }
    const spot = (what: 'dock' | 'goal') => () => {
      if (!built) return []
      at[what][0]!.x = built.ox + built.l[what].x + 0.5
      at[what][0]!.z = built.oz + built.l[what].z + 0.5
      return at[what]
    }
    marks?.register({ id: 'expeditions:dock', color: '#4f9fb5', icon: '⛵', label: 'exp.map.dock', order: 10, always: true, places: spot('dock') })
    marks?.register({ id: 'expeditions:goal', color: '#8a6ad0', icon: '🚩', label: 'exp.map.goal', order: 12, places: spot('goal') })
    /** The flat sea beyond the islet's world (meshes of our own: freed with the islet). */
    let backdrop: Array<ReturnType<typeof api.render.blockSurface>> = []
    const clear = () => {
      for (const s of built?.spots ?? []) leave(s)
      group.clear()
      for (const m of backdrop) {
        m.removeFromParent()
        m.geometry.dispose()
      }
      backdrop = []
      built = null
    }

    const build = (place: PlaceDef) => {
      clear()
      const a = api.interiors.area(place.id)
      const l = layout(place.shape, place.seed, Math.min(cfg.size, a.w), Math.min(cfg.size, a.d))
      const ox = a.x + Math.floor((a.w - l.w) / 2)
      const oz = a.z + Math.floor((a.d - l.d) / 2)
      const w = api.world
      const g = w.ground
      const { grass, dirt, sand, stone, water } = cfg.blocks
      // the sea round the islet fills its whole world, and flat sea is drawn on beyond it
      const b = api.interiors.bounds(place.id)
      for (let z = b.z; z < b.z + b.d; z++)
        for (let x = b.x; x < b.x + b.w; x++) {
          if (x >= ox && z >= oz && x < ox + l.w && z < oz + l.d) continue
          for (let y = g - 6; y < g - 3; y++) w.setBlock(x, y, z, sand)
          for (let y = g - 3; y < g; y++) w.setBlock(x, y, z, water)
        }
      for (const tile of seaAround(b, cfg.seaFar, 32)) {
        backdrop.push(api.render.blockSurface(sand, [tile], g - 3, { cull: true, depth: 3 }))
        backdrop.push(api.render.blockSurface(water, [tile], g - 0.125, { cull: true, depth: 3 }))
      }
      // the sea floor two blocks down, the land up to its height, the passage's roof
      for (let z = 0; z < l.d; z++)
        for (let x = 0; x < l.w; x++) {
          const i = x + z * l.w
          const t0 = l.top[i] as Top
          const wx = ox + x
          const wz = oz + z
          const h = l.height[i]!
          if (t0 === Top.Water || t0 === Top.Planks) {
            for (let y = g - 6; y < g - 1 - h; y++) w.setBlock(wx, y, wz, sand)
            for (let y = g - 1 - h; y < g; y++) w.setBlock(wx, y, wz, water)
            if (t0 === Top.Planks) api.services.get('piers:deck').lay(wx, g, wz)
            continue
          }
          const top = g - 2 + h
          for (let y = g - 6; y < top; y++) w.setBlock(wx, y, wz, t0 === Top.Stone ? stone : dirt)
          w.setBlock(wx, top, wz, t0 === Top.Grass ? grass : t0 === Top.Stone ? stone : sand)
          if (l.roof[i]) for (let y = g + 1; y <= g - 2 + l.roof[i]!; y++) w.setBlock(wx, y, wz, stone)
        }
      const things = new Map<string, Thing>()
      const taken: Pt[] = [l.shore, l.goal, l.dock]
      /** What one has to be able to walk to. */
      const keep: Pt[] = [l.goal]
      const at = (p: Pt) => ({ x: ox + p.x + 0.5, y: surfaceAt(l, p.x, p.z), z: oz + p.z + 0.5 })
      const rot = (p: Pt, salt: number) => ((p.x * 7 + p.z * 13 + salt) % 8) * (Math.PI / 4)

      // Ося's boat at the pier: stepping onto the pier takes you home
      const dockAt = at(l.dock)
      put('onboarding:boat', dockAt.x + 1.6, g - 0.35, dockAt.z - 0.2, { afloat: true })
      for (let z = l.shore.z + 1; z <= l.dock.z; z++) things.set(cellKey(ox + l.dock.x, oz + z), { kind: 'dock' })

      // the goal
      const goalAt = at(l.goal)
      put(place.goal.model, goalAt.x, goalAt.y, goalAt.z)
      things.set(cellKey(ox + l.goal.x, oz + l.goal.z), { kind: 'goal' })

      // the puzzles' things where they belong (put-right ones as they are now)
      for (const pz of puzzlesOf(place.id)) {
        const n = sizeOf(pz)
        const spots = spreadAll(landBy(l, pz.near), l.land, n, 3, taken)
        taken.push(...spots)
        keep.push(...spots)
        const solved = progress.solved.includes(pz.id)
        spots.forEach((p, index) => {
          const o = at(p)
          const isDone = solved || (pz.kind === 'all' && (progress.done[pz.id] ?? []).includes(index))
          if (pz.kind === 'all' && isDone) {
            if (pz.doneModel) put(pz.doneModel, o.x, o.y, o.z, { rot: rot(p, index) })
            return
          }
          const c = pz.colors?.[index]
          const obj = put(pz.model, o.x, o.y, o.z, {
            rot: rot(p, index),
            ...(c?.color ? { palette: { c: c.color } } : {}),
            scale: (c?.scale ?? 1) * (pz.kind === 'order' && solved ? cfg.litScale : 1),
          })
          things.set(cellKey(ox + p.x, oz + p.z), { kind: 'puzzle', puzzle: pz, index, obj })
        })
      }
      // the notes not read yet
      for (const [i, p] of spread(l.land, notesOf(place.id).length, 4, taken).entries()) {
        const note = notesOf(place.id)[i]!
        taken.push(p)
        keep.push(p)
        if (progress.notes.includes(note.id)) continue
        const o = at(p)
        things.set(cellKey(ox + p.x, oz + p.z), { kind: 'note', note, obj: put('expeditions:note', o.x, o.y, o.z, { rot: rot(p, 3) }) })
      }
      // its wildlife: fish at the water's edge, bugs on land
      const spots: Spot[] = []
      for (const [kind, list, n] of [
        ['fish', l.water, cfg.fishSpots],
        ['bug', l.land, cfg.bugSpots],
      ] as const) {
        for (const p of spread(list, n, 6, taken)) {
          taken.push(p)
          if (kind === 'bug') keep.push(p)
          const o = at(p)
          const spot: Spot = { ...o, species: null, wait: 0, obj: null, sits: null, t: Math.random() * 10 }
          spots.push(spot)
          things.set(cellKey(ox + p.x, oz + p.z), { kind, spot })
        }
      }
      // its own trees: their cells stay free of decor; put there once, from then on they live and are saved by themselves
      const kinds = place.trees.flatMap((x) => Array.from({ length: x.count }, () => x.kind))
      const sites = treeSites(l, kinds.length, cfg.treeGap, taken, keep)
      taken.push(...sites)
      const trees = api.services.find('nature:trees')
      if (trees && !progress.grown.includes(place.id)) {
        for (const [i, p] of sites.entries()) {
          const x = ox + p.x
          const z = oz + p.z
          const onto = [...players].some((pl) => Math.hypot(pl.transform.x - x - 0.5, pl.transform.z - z - 0.5) < 1)
          if (!onto && !api.world.blockerAt(x, z)) trees.grow(kinds[i]!, { x, y: surfaceAt(l, p.x, p.z), z }, { native: true })
        }
        progress.grown.push(place.id)
      }
      // decor for the season
      const season = api.time.season
      for (const d of [...(place.decor.all ?? []), ...(place.decor[season] ?? [])])
        for (const p of spread(l.land, d.count, 2, taken)) {
          taken.push(p)
          const o = at(p)
          put(d.model, o.x + (((p.x * 5) % 3) - 1) * 0.15, o.y, o.z + (((p.z * 3) % 3) - 1) * 0.15, { rot: rot(p, 1) })
        }
      built = { place, l, ox, oz, things, spots, steps: new Map() }
      group.visible = true
      return { x: ox + l.shore.x + 0.5, y: surfaceAt(l, l.shore.x, l.shore.z), z: oz + l.shore.z + 0.5, rotY: Math.PI }
    }

    const shadowGeo = new T.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
    const shadowMat = new T.MeshBasicMaterial({ color: cfg.shadowColor, transparent: true, opacity: 0.45, depthWrite: false })
    api.onDispose(() => {
      shadowGeo.dispose()
      shadowMat.dispose()
    })

    /** Someone at a spot, or not (after a catch: a while later). */
    const fill = (spot: Spot, kind: 'fish' | 'bug', place: string) => {
      leave(spot)
      const s = catalog().pick(kind, place)
      spot.species = s?.id ?? null
      if (!s) return
      if (kind === 'fish') {
        const m = new T.Mesh(shadowGeo, shadowMat)
        m.scale.setScalar(0.18 + s.size * 0.05)
        m.position.set(spot.x, spot.y - 0.08, spot.z)
        group.add(m)
        spot.obj = m
        return
      }
      if (sit(api, spot, s)) group.add(spot.obj!)
      else spot.obj = put(s.model, spot.x, spot.y, spot.z)
    }

    // the islet's own light and mist on top of the day's weather
    const tint = new T.Color()
    api.hooks.tap('light:adjust', (st) => {
      const p = built?.place
      if (!p || !group.visible) return st
      tint.set(p.look.tint)
      st.sky.lerp(tint, p.look.tintAmount)
      st.background.lerp(tint, Math.min(1, p.look.tintAmount * 1.3))
      st.sunIntensity *= p.look.light
      return st
    })
    api.hooks.tap('weather:mist', (m) => (built && group.visible ? Math.max(m, built.place.look.mist) : m))

    const arrive = async (place: PlaceDef, first: boolean) => {
      for (const s of built?.spots ?? []) fill(s, built!.things.get(`${Math.floor(s.x)},${Math.floor(s.z)}`)?.kind === 'fish' ? 'fish' : 'bug', place.id)
      api.events.emit('expeditions:arrived', { place: place.id })
      if (first) await play(place, 'arrive')
    }
    api.events.on('interior:changed', ({ id }) => {
      const place = id ? places.get(id) : undefined
      if (!place) return clear()
      try {
        build(place)
      } catch (e) {
        // the islet couldn't be laid out (broken data): back home rather than stuck in the void
        api.log.warn(`expedition ${place.id}: ${String(e)}`)
        clear()
        for (const pl of players) api.interiors.exit(pl)
        return
      }
      const first = !progress.visits[place.id]
      progress.visits[place.id] = (progress.visits[place.id] ?? 0) + 1
      touched()
      setTimeout(() => void arrive(place, first), 600)
    })
    // loaded while on an islet: build it again — or, if it's gone (a mod removed it), go home
    api.events.on('session:started', () => {
      const id = api.interiors.current
      if (!id?.startsWith('expeditions:')) return clear()
      const place = places.get(id)
      if (place) {
        try {
          build(place)
          void arrive(place, false)
          return
        } catch (e) {
          api.log.warn(`expedition ${id}: ${String(e)}`)
        }
      }
      clear()
      setTimeout(() => {
        for (const pl of players) api.interiors.exit(pl)
      }, 300)
    })
    api.onDispose(clear)

    const players = api.entities.query('player', 'transform')
    api.systems.add({
      id: 'islet',
      phase: 'render',
      run: ({ dt }) => {
        if (!built || !group.visible) return
        if (snowSeen !== api.render.ground.snowVersion) settle()
        for (const s of built.spots) {
          if (s.species === null) {
            if ((s.wait -= dt) <= 0) fill(s, built.things.get(`${Math.floor(s.x)},${Math.floor(s.z)}`)?.kind === 'fish' ? 'fish' : 'bug', built.place.id)
            continue
          }
          if (!s.obj) continue
          s.t += dt
          // fish shadows circle slowly; bugs sit, look about and turn now and then
          if (s.obj instanceof T.Mesh) s.obj.position.set(s.x + Math.cos(s.t * 0.6) * 0.22, s.y - 0.08, s.z + Math.sin(s.t * 0.6) * 0.22)
          else s.sits?.show(dt, s.x, s.y + api.render.ground.lift(s.x, s.z), s.z)
        }
      },
    })

    // --- doing things on an islet --------------------------------------------------------------------
    const thingAt = (ctx: { x: number; z: number }) => (built && group.visible ? built.things.get(cellKey(ctx.x, ctx.z)) : undefined)
    const of = <K extends Thing['kind']>(ctx: { x: number; z: number }, kind: K) => {
      const th = thingAt(ctx)
      return th?.kind === kind ? (th as Extract<Thing, { kind: K }>) : undefined
    }
    // nothing is dropped or planted on the islet's own things
    api.hooks.tap('place:blocked', (b, c) => {
      if (b) return b
      const kind = thingAt(c)?.kind
      return kind === 'note' || kind === 'puzzle' || kind === 'goal'
    })
    /** The fruit that grow on an islet by themselves. */
    const fruitsOf = (p: PlaceDef) => {
      const trees = api.services.find('nature:trees')
      if (!trees) return []
      return [...new Set(p.trees.map((x) => trees.fruitOf(x.kind)).filter((id): id is string => !!id))]
    }
    api.events.on('items:picked', ({ id }) => {
      const p = here()
      if (!p || progress.fruits.includes(id) || !fruitsOf(p).includes(id)) return
      progress.fruits.push(id)
      touched()
    })
    const sparkle = (o: { x: number; y: number; z: number }) => api.fx.burst('core:sparkle', { x: o.x, y: o.y + 0.6, z: o.z }, { amount: 0.6 })
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'expeditions:home',
      priority: 70,
      anim: 'none',
      sound: 'ui:open',
      label: () => t('exp.home'),
      when: (ctx) => !!of(ctx, 'dock'),
      run: (ctx) => api.interiors.exit(ctx.actor),
    })
    interactions.register({
      id: 'expeditions:read',
      priority: 70,
      anim: 'pickup',
      label: () => t('exp.read'),
      when: (ctx) => !!of(ctx, 'note'),
      run: (ctx) => {
        const th = of(ctx, 'note')!
        built!.things.delete(cellKey(ctx.x, ctx.z))
        th.obj.removeFromParent()
        if (!progress.notes.includes(th.note.id)) progress.notes.push(th.note.id)
        touched()
        api.events.emit('expeditions:note', { note: th.note.id })
        api.ui.notify(t('exp.note_new', { title: t(th.note.title) }), { icon: '📜' })
        reading.value = th.note.id
        api.ui.open('expeditions:note')
      },
    })
    const solve = (pz: PuzzleDef) => {
      touched()
      api.audio.play('ui:pop')
      api.ui.notify(`${t('exp.solved', { name: t(pz.name) })}. ${t(pz.done)}`, { icon: '🌿' })
      api.events.emit('expeditions:solved', { puzzle: pz.id, place: pz.place })
    }
    interactions.register({
      id: 'expeditions:puzzle',
      priority: 70,
      anim: 'pickup',
      label: (ctx) => {
        const th = of(ctx, 'puzzle')!
        const c = th.puzzle.colors?.[th.index]
        const what = t(th.puzzle.label)
        return c ? `${what}: ${t(c.name)}` : what
      },
      when: (ctx) => {
        const th = of(ctx, 'puzzle')
        return !!th && !progress.solved.includes(th.puzzle.id)
      },
      run: (ctx) => {
        const { puzzle: pz, index, obj } = of(ctx, 'puzzle')!
        if (pz.kind === 'all') {
          obj.removeFromParent()
          built!.things.delete(cellKey(ctx.x, ctx.z))
          if (pz.doneModel) put(pz.doneModel, obj.position.x, obj.userData.land as number, obj.position.z, { rot: obj.rotation.y })
          sparkle(obj.position)
          if (putRight(progress, pz.id, index, sizeOf(pz))) solve(pz)
          else touched()
          return
        }
        // order: light it, or put them all out on a wrong one
        const r = touch(built!.steps.get(pz.id) ?? 0, index, sizeOf(pz))
        built!.steps.set(pz.id, r.step)
        const mine = [...built!.things.values()].filter((th): th is Extract<Thing, { kind: 'puzzle' }> => th.kind === 'puzzle' && th.puzzle.id === pz.id)
        if (r.wrong) {
          for (const th of mine) th.obj.scale.setScalar(th.puzzle.colors?.[th.index]?.scale ?? 1)
          api.ui.toast(t('exp.wrong'))
          api.audio.play('ui:close')
          return
        }
        obj.scale.setScalar((pz.colors?.[index]?.scale ?? 1) * cfg.litScale)
        sparkle(obj.position)
        api.audio.play('ui:click')
        if (r.solved && !progress.solved.includes(pz.id)) {
          progress.solved.push(pz.id)
          solve(pz)
        }
      },
    })
    interactions.register({
      id: 'expeditions:goal',
      priority: 70,
      anim: 'none',
      label: () => {
        const p = built!.place
        return progress.goals.includes(p.id) ? t('exp.goal_again') : t(p.goal.label)
      },
      when: (ctx) => !!of(ctx, 'goal'),
      run: () => {
        const p = built!.place
        if (
          !goalOpen(
            progress,
            puzzlesOf(p.id).map((x) => x.id),
          )
        ) {
          api.ui.toast(t(p.goal.locked))
          return false
        }
        const told = progress.goals.includes(p.id) ? undefined : reach(p)
        void play(p, 'story').then(told)
        return true
      },
    })
    /**
     * The goal is reached for the first time: kept and paid for at once, for the game may be closed during the story.
     * What to say of it once the story is told.
     */
    const reach = (p: PlaceDef): (() => void) => {
      progress.goals.push(p.id)
      touched()
      const { bells } = p.goal.reward
      const wallet = api.services.find('economy:wallet')
      if (bells) wallet?.add(bells)
      api.events.emit('expeditions:finished', { place: p.id })
      void api.save.saveNow()
      return () => {
        if (bells && wallet) api.ui.notify(t('exp.reward', { n: formatNumber(bells) }), { icon: p.icon })
      }
    }
    const catchAt = (kind: 'fish' | 'bug') => (ctx: { actor: Entity; x: number; z: number }) => {
      const spot = of(ctx, kind)!.spot
      if (!spot.species) {
        api.ui.toast(t('exp.empty'))
        return false
      }
      catalog().celebrate(ctx.actor, spot.species, spot)
      spot.species = null
      spot.wait = cfg.respawn
      leave(spot)
      return true
    }
    interactions.register({
      id: 'expeditions:fish',
      tool: '#core:rods',
      priority: 72,
      anim: 'swing',
      label: () => t('exp.cast'),
      when: (ctx) => !!of(ctx, 'fish'),
      run: catchAt('fish'),
    })
    interactions.register({
      id: 'expeditions:bug',
      tool: '#core:nets',
      priority: 72,
      anim: 'swing',
      label: () => t('exp.swing'),
      when: (ctx) => !!of(ctx, 'bug'),
      run: catchAt('bug'),
    })

    // --- Ося at the island's pier -------------------------------------------------------------------
    const pier = () => api.services.find('onboarding:pier')?.() ?? null
    /** At the pier — or, on an island without one (made before there were piers), on a beach by the water. */
    const blocks = api.registry('blocks')
    const wet = (x: number, z: number) => blocks.isTagged(api.world.getBlock(x, api.world.surfaceY(x, z), z), '#core:liquid')
    const atPier = (c: { x: number; z: number }) => {
      const p = pier()
      if (p) return p.cells.some((q) => q.x === c.x && q.z === c.z)
      if (wet(c.x, c.z) || !blocks.isTagged(api.world.getBlock(c.x, api.world.surfaceY(c.x, c.z) - 1, c.z), '#core:beach')) return false
      return wet(c.x + 1, c.z) || wet(c.x - 1, c.z) || wet(c.x, c.z + 1) || wet(c.x, c.z - 1)
    }
    const settled = () => (api.services.find('onboarding:stage')?.value ?? 'done') === 'done'
    const callBoat = () => {
      if (!settled()) return void api.ui.toast(t('exp.locked'))
      // Ося knows the way once the lighthouse shines again
      if (api.services.find('lighthouse:story')?.has('ferry') === false) return void api.ui.toast(t('exp.ferry'))
      api.ui.open('expeditions:boat')
    }
    api.services.provide('expeditions:call', callBoat)
    interactions.register({
      id: 'expeditions:call',
      button: 'secondary',
      near: true,
      priority: 60,
      anim: 'none',
      label: () => t('exp.call'),
      when: (ctx) => api.interiors.current === null && atPier(ctx),
      run: callBoat,
    })
    const go = (actor: Entity, id: string) => {
      const place = places.get(id)
      if (!place) return
      const inv = api.services.find('items:inventory')
      const may = boarding(place, (item) => inv?.count(actor, item) ?? 0, api.interiors.changing || api.interiors.current === id)
      if (may === 'busy') return
      if (may === 'none') return void api.ui.toast(t('exp.ticket_none'))
      if (may === 'ticket') inv?.remove(actor, place.ticket!, 1)
      api.ui.close()
      // the islet's layout says where one steps ashore: work it out first
      const a = api.interiors.area(id)
      const l = layout(place.shape, place.seed, Math.min(cfg.size, a.w), Math.min(cfg.size, a.d))
      const ox = a.x + Math.floor((a.w - l.w) / 2)
      const oz = a.z + Math.floor((a.d - l.d) / 2)
      api.interiors.enter(id, actor, { x: ox + l.shore.x + 0.5, y: surfaceAt(l, l.shore.x, l.shore.z), z: oz + l.shore.z + 0.5, rotY: Math.PI })
    }

    // --- the boat window and Нора's notes -------------------------------------------------------------
    const reading = signal<string | null>(null)
    const caught = (place: string) => {
      const c = catalog()
      const all = c.all().filter((s) => s.place.includes(place))
      return { n: all.filter((s) => c.has(s.id)).length, of: all.length }
    }
    api.ui.window({
      id: 'expeditions:boat',
      title: 'exp.title',
      component: () => {
        version.value
        const actor = api.entities.player()
        if (!actor) return null
        const inside = !!here()
        const tickets = (item: string) => api.services.find('items:inventory')?.count(actor, item) ?? 0
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: 'min(560px, 88vw)' }}>
            <div style={{ fontWeight: 800 }}>{inside ? t('exp.places') : t('exp.where')}</div>
            {placeList().map((p) => {
              const ps = puzzlesOf(p.id)
              const ns = notesOf(p.id)
              const sp = caught(p.id)
              const finished = progress.goals.includes(p.id)
              return (
                <div key={p.id} class="cl-card" style={{ display: 'flex', gap: '12px', alignItems: 'center', padding: '10px' }}>
                  <div style={{ fontSize: '28px' }}>{p.icon}</div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px' }}>
                    <b style={{ fontSize: '14px' }}>{t(p.name)}</b>
                    {ns.length > 0 && <span>{t('exp.notes', { n: ns.filter((n) => progress.notes.includes(n.id)).length, of: ns.length })}</span>}
                    {ps.length > 0 && <span>{t('exp.puzzles', { n: ps.filter((x) => progress.solved.includes(x.id)).length, of: ps.length })}</span>}
                    <span>{t('exp.species', { n: sp.n, of: sp.of })}</span>
                    {fruitsOf(p).map((id) => (
                      <span key={id}>{t('exp.fruit', { name: progress.fruits.includes(id) ? t(api.registry('items').get(id)?.name ?? id) : '???' })}</span>
                    ))}
                    <span style={{ color: 'var(--ui-text-soft)' }}>
                      {finished
                        ? `✓ ${t('exp.route')}`
                        : goalOpen(
                              progress,
                              ps.map((x) => x.id),
                            )
                          ? t('exp.route_open')
                          : t('exp.route_closed')}
                    </span>
                  </div>
                  {!inside && (
                    <ui.Button disabled={boarding(p, tickets) === 'none'} onClick={() => go(actor, p.id)}>
                      {t(p.ticket ? 'exp.go_ticket' : 'exp.go')}
                    </ui.Button>
                  )}
                </div>
              )
            })}
            <ui.Button secondary onClick={() => ((reading.value = null), api.ui.open('expeditions:note'))}>
              📜 {t('exp.journal')}
            </ui.Button>
          </div>
        )
      },
    })
    api.ui.window({
      id: 'expeditions:note',
      title: 'exp.journal',
      component: () => {
        version.value
        const id = reading.value
        const one = id ? notes.get(id) : undefined
        if (one)
          return (
            <div style={{ width: 'min(520px, 88vw)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <b>{t(one.title)}</b>
              <div style={{ lineHeight: 1.5, fontStyle: 'italic' }}>{t(one.text)}</div>
              <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)', textAlign: 'right' }}>— {t('exp.nora')}</div>
              <ui.Button secondary onClick={() => void (reading.value = null)}>
                📜 {t('exp.journal')}
              </ui.Button>
            </div>
          )
        const read = placeList().map((p) => ({ p, list: notesOf(p.id).filter((n) => progress.notes.includes(n.id)) }))
        return (
          <div
            style={{ width: 'min(520px, 88vw)', display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: 'calc(60 * var(--ui-vh))', overflowY: 'auto' }}
          >
            {read.every((r) => !r.list.length) && <div style={{ color: 'var(--ui-text-soft)' }}>{t('exp.no_notes')}</div>}
            {read
              .filter((r) => r.list.length)
              .map(({ p, list }) => (
                <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <b>
                    {p.icon} {t(p.name)}
                  </b>
                  {list.map((n) => (
                    <ui.Button key={n.id} secondary onClick={() => void (reading.value = n.id)}>
                      {t(n.title)}
                    </ui.Button>
                  ))}
                </div>
              ))}
          </div>
        )
      },
    })

    api.commands.register({
      name: 'expedition',
      description: 'Экспедиции: expedition (прогресс) · expedition <caves|cape|spring> (поплыть) · expedition home · expedition solve (решить загадки здесь)',
      usage: '[caves | cape | spring | home | solve]',
      run: ([what]) => {
        const pl = api.entities.player()
        if (!pl) return 'нет игрока'
        if (what === 'home') {
          api.interiors.exit(pl)
          return 'домой'
        }
        if (what === 'solve') {
          const p = here()
          if (!p) return 'не на островке'
          for (const pz of puzzlesOf(p.id)) if (!progress.solved.includes(pz.id)) progress.solved.push(pz.id)
          touched()
          return 'загадки решены'
        }
        if (what) {
          const id = what.includes(':') ? what : `expeditions:${what}`
          if (!places.has(id)) return `нет такого островка: ${what}`
          go(pl, id)
          return `плывём: ${places.get(id)!.name}`
        }
        return placeList()
          .map((p) => {
            const ps = puzzlesOf(p.id)
            return `${p.icon} ${p.name}: заметки ${notesOf(p.id).filter((n) => progress.notes.includes(n.id)).length}/${notesOf(p.id).length}, загадки ${ps.filter((x) => progress.solved.includes(x.id)).length}/${ps.length}${progress.goals.includes(p.id) ? ', маршрут ✓' : ''}`
          })
          .join('\n')
      },
    })
  },
})
