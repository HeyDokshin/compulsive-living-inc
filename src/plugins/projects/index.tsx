/**
 * Community projects (stage 36): the island builds something together, stage by stage. A sign tells what
 * is wanted; things, whistles and the neighbours' hands all count, in any mix. A filled stage is kept at
 * once, and what it adds appears when the player is out on the island.
 *
 * Projects and stages are data (content/projects); the rules of helping and the choice of a trail's
 * route are pure (logic.ts, route.ts).
 */
import { definePlugin, islandMap, pickDaily, PlaceFinder, signal, t, z, type Entity, type Signal } from '@sdk'
import { playTune } from '@shared/tune'
import { setupDeckTrim } from './trim'
import { setupBuild } from './build'
import { setupLift } from './lift'
import { setupLookout } from './lookout'
import { ProjectSchema, StageSchema, type ProjectDef, type StageDef } from './defs'
import { contribute, freshProject, helpedBy, loadProject, nextToShow, noneLifted, portions, type Accept, type ProjectState } from './logic'
import { besides, planRoute, widen, type Shore } from './route'
import { buildGreenhouse, GREENHOUSE, setupGreenhouse } from './greenhouse'
import { BEACH, construct, DECK, landSite, planSite, restore, type Site } from './site'
import './strings'
import { ProjectWindow } from './ui'

/** How far each project is, for those that wait for it. */
export interface Progress {
  all(): ReadonlyArray<{ id: string; stage: number; stages: number; done: boolean }>
}

declare module '@sdk' {
  interface Services {
    'projects:progress': Progress
  }
  interface Registries {
    'projects:projects': ProjectDef
    'projects:stages': StageDef
  }
  interface Components {
    projectProp?: { project: string; part: 'sign' | 'marker' | 'bench' | 'lamp' | 'glasshouse' | 'wall' | 'landmark' }
  }
  interface GameEvents {
    /** Help was given to a stage: things, whistles or a neighbour's hands. */
    'projects:given': { project: string; stage: string }
    /** What a stage adds has appeared / the whole project is done. */
    'projects:stage': { project: string; stage: string }
    'projects:finished': { project: string }
  }
}

const Config = z.object({
  retrySeconds: z.number().min(1).max(60).default(5),
  /** Cells of a trail from one stake, lamp or bench to the next. */
  markerEvery: z.number().int().min(1).max(20).default(4).meta({ label: 'stake every (cells)', step: 1 }),
  lampEvery: z.number().int().min(1).max(20).default(6).meta({ label: 'lamp every (cells)', step: 1 }),
  benchEvery: z.number().int().min(1).max(20).default(8).meta({ label: 'bench every (cells)', step: 1 }),
  /** At which cell the first lamp and the first bench stand. */
  lampFirst: z.number().int().min(0).max(20).default(1).meta({ label: 'first lamp (cell)', step: 1 }),
  benchFirst: z.number().int().min(0).max(20).default(3).meta({ label: 'first bench (cell)', step: 1 }),
  /** What a shovel gets for a cell of a trail's planks. */
  plank: z.string().default('landscaping:wood'),
  /** Neighbours who come for a walk on a finished trail each day, and between which hours. */
  strollers: z.number().int().min(0).max(10).default(2).meta({ step: 1 }),
  strollFrom: z.number().min(0).max(24).default(17).meta({ label: 'stroll from (hour)', step: 0.5 }),
  strollTo: z.number().min(0).max(24).default(20).meta({ label: 'stroll to (hour)', step: 0.5 }),
  /** A walk goes so many cells on, then they stand for a while: minutes from one leg to the next. */
  strollCells: z.number().int().min(1).max(40).default(7).meta({ label: 'stroll leg (cells)', step: 1 }),
  strollMinutes: z.number().min(0.2).max(60).default(1).meta({ label: 'stroll leg (min)', step: 0.1 }),
  /** The telescope while one looks through it: how far it rises (degrees), how far to either side it seeks, in how long (s). */
  scopeRise: z.number().min(0).max(50).default(24).meta({ label: 'telescope rises (deg)', step: 1 }),
  scopeSeek: z.number().min(0).max(60).default(16).meta({ label: 'telescope seeks (deg)', step: 1 }),
  scopeRound: z.number().min(4).max(120).default(22).meta({ label: 'telescope seeks, there and back (s)', step: 1 }),
  /** The greenhouse: the lamps at its door (how bright, how many blocks they reach), and how long the walls take to go when one comes in (s). */
  glassLamp: z.number().min(0).max(4).default(1.1).meta({ label: 'greenhouse lamps', step: 0.1 }),
  glassReach: z.number().min(1).max(12).default(4.5).meta({ label: 'greenhouse lamps reach', step: 0.5 }),
  glassFade: z.number().min(0.01).max(2).default(0.22).meta({ label: 'greenhouse walls go (s)', step: 0.02 }),
})
export type ProjectsConfig = z.infer<typeof Config>

const GROUND = ['#core:ground']
const isGreenhouse = (p: ProjectDef) => p.id === GREENHOUSE

export default definePlugin({
  id: 'projects',
  version: '0.1.0',
  description: 'Общие проекты острова: тропа, оранжерея, звёздная площадка и пристань',
  dependsOn: ['items', 'scenes'],
  // after `stories`: a neighbour's own story has the first word on where they go
  optionalDependsOn: ['villagers', 'stories', 'decor', 'economy', 'terrain', 'minimap', 'daily', 'snow', 'meadow', 'sky', 'expeditions'],

  setup(api) {
    const cfg = api.config.define(Config)
    const projects = api.createRegistry<ProjectDef>('projects:projects', ProjectSchema)
    const stages = api.createRegistry<StageDef>('projects:stages', StageSchema)
    api.components.define('projectProp', z.object({ project: z.string(), part: z.enum(['sign', 'marker', 'bench', 'lamp', 'glasshouse', 'wall', 'landmark']) }))
    api.placement.mark('projectProp', 'building')

    // --- what there is to build (kept sorted) ----------------------------------------------------------------
    let order: ProjectDef[] = []
    const ofProject = new Map<string, StageDef[]>()
    const index = () => {
      order = [...projects.all()].sort((a, b) => a.order - b.order)
      ofProject.clear()
      for (const p of order)
        ofProject.set(
          p.id,
          stages
            .all()
            .filter((s) => s.project === p.id)
            .sort((a, b) => a.order - b.order),
        )
    }
    projects.onChange(index)
    stages.onChange(index)
    index()
    const stagesOf = (p: ProjectDef) => ofProject.get(p.id) ?? []

    // --- state -----------------------------------------------------------------------------------------------
    const state: Signal<Record<string, ProjectState>> = signal({})
    const touch = () => (state.value = { ...state.value })
    const mine = (p: ProjectDef): ProjectState => (state.value[p.id] ??= freshProject())
    const over = (p: ProjectDef) => !mine(p).blocked && mine(p).shown >= stagesOf(p).length
    const current = (p: ProjectDef): StageDef | undefined => stagesOf(p)[mine(p).stage]
    api.save.register<{ projects: Record<string, ProjectState> }>({
      version: 2,
      // 2: a trail's planks may be taken up (`lifted`)
      migrations: { 1: (old) => ({ projects: noneLifted((old as { projects?: Record<string, ProjectState> }).projects ?? {}) }) },
      save: () => ({ projects: state.value }),
      load: (d) => {
        const out: Record<string, ProjectState> = {}
        for (const p of projects.all()) {
          const saved = d?.projects?.[p.id]
          if (saved)
            out[p.id] = loadProject(
              saved,
              stagesOf(p).map((s) => s.need),
            )
        }
        state.value = out
      },
    })

    // --- helpers ---------------------------------------------------------------------------------------------
    const player = (): Entity | undefined => api.entities.player()
    const outdoors = () => api.interiors.current === null
    const items = api.registry('items')
    const inventory = () => api.services.get('items:inventory')
    const wallet = () => api.services.find('economy:wallet') ?? null
    const slots = (what: string) => {
      const p = player()
      return (p ? (inventory().of(p)?.slots ?? []) : []).flatMap((s) => (s && items.matches(s.id, what) ? [s] : []))
    }
    const available = (a: Accept): number =>
      a.do === 'bells' ? (wallet()?.bells.value ?? 0) : a.do === 'item' ? slots(a.item ?? '').reduce((n, s) => n + s.count, 0) : 0
    const pay = (a: Accept, n: number): boolean => {
      if (a.do === 'bells') return wallet()?.spend(n) ?? false
      const p = player()
      if (!p) return false
      for (const id of new Set(slots(a.item ?? '').map((s) => s.id))) if (n > 0) n -= inventory().remove(p, id, n)
      return true
    }

    // --- where it goes ---------------------------------------------------------------------------------------
    const map = () => {
      const water = api.services.find('terrain:water') ?? null
      const blocks = api.registry('blocks')
      return islandMap(api.world, water && ((x, z) => water.kindAt(x, z)), { trees: [], flowers: [] }, (b) => blocks.isTagged(b, '#core:beach'))
    }
    const cell = { x: 0, y: 0, z: 0 }
    /** The island as it is now. People and things lying about don't count: they will not stay there. */
    const shoreNow = (island = map(), ground = BEACH): Shore => {
      const taken = new Set<string>()
      // Stakes and lighting are placed by the project itself, outside the
      // normal furniture placement path. Respect reserved doorways here too.
      for (const p of order) {
        const site = mine(p).site
        if (site) for (const c of [...site.cells, site.entrance]) taken.add(c.x + ',' + c.z)
      }
      for (const e of api.entities.query('transform')) if (e.decor || e.flower) taken.add(`${Math.floor(e.transform.x)},${Math.floor(e.transform.z)}`)
      return {
        land: island.land,
        suitable: (x, z) => api.registry('blocks').matches(api.world.getBlock(x, api.world.surfaceY(x, z) - 1, z), ground),
        free: (x, z) => {
          const y = island.land(x, z)
          if (y === null || taken.has(`${x},${z}`) || api.world.blockerAt(x, z)) return false
          Object.assign(cell, { x, y, z })
          return !api.hooks.run('movement:blocked', false, cell)
        },
      }
    }
    const build = setupBuild(api, cfg)
    setupLift(api, cfg, () => Object.values(state.value), touch)
    const { anchor: greenhouse, shelter } = setupGreenhouse(
      api,
      cfg,
      () => {
        const p = order.find(isGreenhouse)
        return p && stagesOf(p)[mine(p).shown - 1]?.build
      },
      () => state.value[GREENHOUSE]?.site,
    )
    setupDeckTrim(
      api,
      () => order,
      (p) => mine(p).site,
    )
    const ours = api.entities.query('projectProp')
    const hasSign = (p: ProjectDef) => [...ours].some((e) => e.projectProp.project === p.id && e.projectProp.part === 'sign')
    const landmark = (id: string) => [...ours].find((e) => e.projectProp.project === id && e.projectProp.part === 'landmark')
    const reserveSite = (p: ProjectDef) => {
      const s = mine(p)
      if (!p.site) return s.route.length > 0
      if (s.site?.built) return true
      const near = [...ours].find((e) => e.projectProp.project === p.id && e.projectProp.part === 'sign')?.transform ?? s.route[0]
      const actor = player()?.transform
      if (!near || !actor || !outdoors()) return false
      const reserved = new Set<string>()
      for (const other of order) {
        const state = mine(other)
        if (p.site.kind !== 'dock') for (const c of widen(state.route)) reserved.add(c.x + ',' + c.z)
        if (other.id !== p.id && state.site) for (const c of [...state.site.cells, state.site.entrance]) reserved.add(c.x + ',' + c.z)
      }
      const from = { x: Math.floor(actor.x), z: Math.floor(actor.z) }
      const site = planSite(api, p, s.site?.entrance ?? near, from, reserved)
      if (site) s.site = site
      return !!site
    }
    // Keep a paid building footprint and its approach open to pedestrians (also from what grows while one is in a room).
    api.hooks.tap('place:blocked', (busy, { x, z }) => {
      if (busy) return busy
      return order.some((p) => {
        const site = mine(p).site
        if (!site) return false
        if (site.entrance.x === x && site.entrance.z === z) return true
        return site.cells.some((c) => c.x === x && c.z === z && (!site.built || c.after !== 'projects:bed'))
      })
    })
    const blocked = (p: ProjectDef) => {
      const s = mine(p)
      if (!s.blocked) {
        s.blocked = true
        api.ui.notify(t(p.id === GREENHOUSE ? 'pr.greenhouse.space' : 'pr.space'))
        touch()
      }
      return false
    }
    const furnish = (p: ProjectDef, site: Site) => {
      const origin = site.cells[0]!
      if (p.id === GREENHOUSE) {
        buildGreenhouse(api, { ...origin, y: origin.y + 1 })
        shelter()
      } else if (p.landmark && !landmark(p.id)) {
        const c = p.site?.kind === 'dock' ? site.cells.at(-1)! : site.cells[2]!
        api.entities.spawn({
          name: p.title,
          transform: { x: c.x + 0.5, y: c.y + 1, z: c.z + 0.5, rotY: 0 },
          model: { shape: 'voxel', ref: p.landmark, size: [1, 1, 1], color: '#e2b27f', anchor: 'bottom' },
          blocker: { w: 1, d: 1, h: 2 },
          projectProp: { project: p.id, part: 'landmark' },
        })
      }
      const sign = [...ours].find((e) => e.projectProp.project === p.id && e.projectProp.part === 'sign')
      if (sign?.transform && sign.model?.ref === p.id) {
        const { x, z } = sign.transform
        api.entities.despawn(sign)
        putSign(p, Math.floor(x), Math.floor(z), 'decor:sign')
      }
    }
    const layOut = (p: ProjectDef, count = mine(p).shown) => {
      if (!count) return true
      const s = mine(p)
      const built = stagesOf(p).slice(0, count)
      // (it is pegged out where it is going to stand; no room yet: that is told when it is to be built)
      if (isGreenhouse(p) && !s.site) reserveSite(p)
      if (p.site && built.some((x) => x.build === 'furnish')) {
        const old = p.id === GREENHOUSE && greenhouse()
        if (old && !s.site && p.site.kind === 'house') {
          s.site = landSite(p.site, Math.floor(old.x - p.site.w / 2), old.y, Math.floor(old.z), () => 'core:grass')
          s.site.built = true
        }
        if (!reserveSite(p) || !s.site || !construct(api, s.site)) return blocked(p)
        furnish(p, s.site)
      }
      if (built.some((x) => x.build === 'deck')) {
        build.deck(s, shoreNow(map(), p.ground), p.ground ?? BEACH)
        if (!p.site && !s.deck?.some((c) => c.lifted) && !s.route.some(({ x, z }) => api.world.getBlock(x, api.world.surfaceY(x, z) - 1, z) === DECK))
          return blocked(p)
      }
      delete s.blocked
      build.props(p.id, built, s.route, shoreNow(), p.bench)
      return true
    }
    /** A sign beside the trail: at its start, or at the far end. */
    const spawnSign = (p: ProjectDef, shore: Shore, end = false) => {
      const { route } = mine(p)
      const free = besides(widen(end ? [...route].reverse() : route), shore).find((c) => build.roomAt(c, shore))
      // no beach to speak of: by the notice board, else in the middle of the island
      const [board] = api.entities.query('questBoard', 'transform')
      const near = board?.transform ?? { x: api.placement.sizeX / 2, z: api.placement.sizeZ / 2 }
      const at = free ?? (end ? null : api.placement.find({ x: Math.floor(near.x), z: Math.floor(near.z) }, { ground: GROUND, front: 1 }))
      if (!at) return
      putSign(p, at.x, at.z, 'decor:sign')
    }
    const putSign = (p: ProjectDef, x: number, z: number, ref: string) => {
      api.entities.spawn({
        name: p.title,
        transform: { x: x + 0.5, y: api.world.surfaceY(x, z), z: z + 0.5, rotY: 0 },
        model: { shape: 'voxel', ref, size: [1, 1, 1], color: '#e2b27f', anchor: 'bottom' },
        blocker: { w: 1, d: 1, h: 2, round: 0.25 },
        blobShadow: { radius: 0.42, opacity: 0.18 },
        projectProp: { project: p.id, part: 'sign' },
      })
    }
    /** Every project has its route and its sign: on a new island and on one older than the projects. */
    const settle = () => {
      if (!outdoors()) return
      const island = map()
      let finder: PlaceFinder | undefined
      const reserved = new Set<number>()
      const reserve = (s: ProjectState) => {
        for (const c of widen(s.route)) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) reserved.add(c.x + dx + (c.z + dz) * island.sizeX)
      }
      for (const p of order) reserve(mine(p))
      for (const p of order) {
        const s = mine(p)
        if (!s.route.length) {
          finder ??= new PlaceFinder(island, api.world.seed | 0, 1 + api.engineConfig.placement.edge)
          const shore = shoreNow(island, p.ground)
          const free = shore.free
          shore.free = (x, z) => !reserved.has(x + z * island.sizeX) && free(x, z)
          const ranked = finder.rank(p.place)
          const spec = { ground: GROUND, anywhere: true }
          // Stop checking placement as soon as a full route fits, especially on large inland areas.
          s.route =
            api.placement.relax((fits) => {
              function* starts() {
                for (const c of ranked) {
                  if (shore.suitable(c.x, c.z) && fits(c.x, c.z, spec) !== null) yield c
                }
              }
              return planRoute(shore, starts(), p.length)
            }) ?? []
          reserve(s)
        }
        if (!hasSign(p)) spawnSign(p, shoreNow())
        layOut(p)
      }
      touch()
    }
    api.events.on('session:started', () => {
      if (!api.save.hasData) state.value = {}
      settle()
      invite()
    })
    api.events.on('interior:changed', ({ id }) => {
      if (!id) settle()
    })

    // --- walks on a finished trail ---------------------------------------------------------------------------
    /** Who comes today: their turn (apart from each other along the trail) and which trail. */
    const strollers = new Map<string, { turn: number; project: ProjectDef }>()
    /** Those we sent: a neighbour with a place of their own (`stories`) is not ours to place. */
    const sent = new Set<string>()
    const invite = () => {
      strollers.clear()
      const open = order.filter((p) => over(p) && mine(p).route.length)
      const bond = api.services.find('villagers:bond')
      if (!open.length || !bond) return
      pickDaily(bond.ids(), cfg.strollers, api.world.seed | 0, api.time.dayIndex, 'projects:stroll').forEach((id, turn) =>
        strollers.set(id, { turn, project: open[((api.time.dayIndex % open.length) + open.length + turn) % open.length]! }),
      )
    }
    api.events.on('time:day', invite)
    api.hooks.tap('villagers:activity', (what, { id, hour }) => {
      // in at home but awake: they come out, unless the player may be in there with them
      const free = what !== 'sleep' && what !== 'own' && (what !== 'home' || sent.has(id) || outdoors())
      const go = free && strollers.has(id) && hour >= cfg.strollFrom && hour < cfg.strollTo
      if (!go) {
        sent.delete(id)
        return what
      }
      sent.add(id)
      return 'own'
    })
    api.hooks.tap('villagers:spot', (spot, { id }) => {
      const who = sent.has(id) ? strollers.get(id) : undefined
      if (!who) return spot
      const { route } = mine(who.project)
      const leg = Math.floor((api.time.hour * 60) / cfg.strollMinutes)
      const house = who.project.id === GREENHOUSE && greenhouse()
      if (house && (leg + who.turn) % 2 === 0 && !api.world.blockerAt(Math.floor(house.x), Math.floor(house.z) + 2))
        return { x: house.x, z: house.z + 2, face: { x: house.x + 1, z: house.z + 2 } }
      const from = leg * cfg.strollCells + who.turn * Math.floor(route.length / Math.max(1, strollers.size))
      for (let i = 0; i < route.length; i++) {
        const c = route[(from + i) % route.length]!
        if (api.world.blockerAt(c.x, c.z)) continue
        const next = route[(from + i + 1) % route.length]!
        return { x: c.x + 0.5, z: c.z + 0.5, face: { x: next.x + 0.5, z: next.z + 0.5 } }
      }
      return spot
    })

    // --- helping ---------------------------------------------------------------------------------------------
    /** After help of any kind: told, kept, saved. */
    const helped = (p: ProjectDef, stage: StageDef, filled: boolean) => {
      api.events.emit('projects:given', { project: p.id, stage: stage.id })
      if (filled) api.ui.notify(t('pr.filled', { stage: t(stage.title) }), { icon: '🪧' })
      touch()
      void api.save.saveNow()
    }
    const give = (id: string, accept: number) => {
      const p = projects.get(id)
      const stage = p && current(p)
      const a = stage?.accepts[accept]
      if (!p || !stage || !a || a.do === 'talk') return
      if (!reserveSite(p)) return void blocked(p)
      delete mine(p).blocked
      const n = portions(mine(p), stage, a, available(a))
      if (!n || !pay(a, n * a.per)) return
      api.audio.play('core:drop')
      helped(p, stage, contribute(mine(p), stage, a, n))
    }
    const open: Signal<ProjectDef | null> = signal(null)
    const nameOfNeighbour = (id: string) => t(api.services.find('villagers:bond')?.def(id)?.name ?? id)
    api.deeds.on(({ kind, id }) => {
      if (kind !== 'talk' || !id) return
      // One conversation helps one project. Prefer the board most recently read.
      const selected = open.value
      for (const p of selected ? [selected, ...order.filter((p) => p !== selected)] : order) {
        const stage = current(p)
        if (!mine(p).started || !stage || !stage.accepts.some((a) => a.do === 'talk') || mine(p).helpers.includes(id)) continue
        // (in a neighbour's home there is no ground to look at: that is done before anything is built)
        if (outdoors()) {
          if (!reserveSite(p)) {
            blocked(p)
            continue
          }
          delete mine(p).blocked
        }
        const did = stage && helpedBy(mine(p), stage, id)
        if (!stage || !did) continue
        api.ui.toast(t('pr.helped', { name: nameOfNeighbour(id) }), { icon: '🪧' })
        helped(p, stage, did === 'filled')
        break
      }
    })

    // --- a filled stage appears --------------------------------------------------------------------------------
    const chime = (notes: number[]) => playTune(api.audio, notes, { wave: 'triangle', duration: 0.2, gain: 0.08, step: 0.1 })
    const reward = (p: ProjectDef) => {
      const who = player()
      for (const it of p.reward.items) {
        if (!items.has(it.item)) {
          api.log.warn(`projects: no item "${it.item}" to give`)
          continue
        }
        // pockets full: it lies at the player's feet
        const left = who ? inventory().add(who, it.item, it.count) : it.count
        if (left > 0 && who?.transform) inventory().spawnDrop(it.item, left, who.transform.x, who.transform.y, who.transform.z)
      }
      if (p.reward.bells) wallet()?.add(p.reward.bells)
    }
    /** Built, paid for and saved first, then talked about: closing the game in the scene loses nothing. */
    const show = (p: ProjectDef, n: number) => {
      const s = mine(p)
      const stage = stagesOf(p)[n]!
      if (!layOut(p, n + 1)) return false
      s.shown = n + 1
      if (stage.build === 'open' && !p.site) spawnSign(p, shoreNow(), true)
      const last = over(p)
      if (last) {
        if (api.time.claim(`projects:reward:${p.id}`)) reward(p)
        invite()
      }
      api.events.emit('projects:stage', { project: p.id, stage: stage.id })
      if (last) api.events.emit('projects:finished', { project: p.id })
      touch()
      void api.save.saveNow()
      chime(last ? [67, 71, 74, 79, 83] : [72, 76, 79])
      api.services
        .get('scenes:play')
        .play(stage.scene)
        .catch((e: unknown) => api.log.warn(`projects: scene ${stage.scene}`, e))
    }
    let wait = 0
    let elapsed = 0
    const retryAt = new Map<string, number>()
    api.events.on('session:started', () => {
      retryAt.clear()
      open.value = null
    })
    api.systems.add({
      id: 'show',
      phase: 'update',
      outdoors: true,
      run: ({ dt }) => {
        elapsed += dt
        if ((wait -= dt) > 0) return
        wait = 0.5
        if (!outdoors()) return
        for (const p of order) {
          if (mine(p).blocked) {
            if ((retryAt.get(p.id) ?? 0) > elapsed) continue
            retryAt.set(p.id, elapsed + cfg.retrySeconds)
          }
          const n = nextToShow(mine(p))
          if (n === null) {
            if (mine(p).blocked && mine(p).shown === stagesOf(p).length && layOut(p)) {
              touch()
              invite()
              void api.save.saveNow()
            }
            continue
          }
          if (api.control.free && show(p, n) === false) continue
          return
        }
      },
    })

    // --- the sign and its window -----------------------------------------------------------------------------
    const select = (p: ProjectDef) => {
      mine(p).started = true
      touch()
      open.value = p
    }
    api.registry('interactions').register({
      id: 'projects:sign',
      entity: 'projectProp',
      priority: 50,
      anim: 'none',
      label: () => t('pr.sign'),
      when: (ctx) => ctx.target?.projectProp?.part === 'sign',
      run: (ctx) => {
        const p = projects.get(ctx.target?.projectProp?.project ?? '')
        if (!p) return false
        select(p)
        api.ui.open('projects:project')
      },
    })
    const lookout = setupLookout(api, cfg, ours)
    for (const kind of ['dock', 'lookout'] as const)
      api.registry('interactions').register({
        id: 'projects:' + kind,
        button: 'secondary',
        near: true,
        priority: 61,
        anim: 'none',
        label: () => t(kind === 'dock' ? 'exp.call' : lookout.observing ? 'pr.leave' : 'pr.observe'),
        when: (ctx) =>
          outdoors() &&
          order.some((p) => p.site?.kind === kind && over(p) && mine(p).site?.built && mine(p).site?.cells.some((c) => c.x === ctx.x && c.z === ctx.z)) &&
          !!(kind === 'dock' ? api.services.find('expeditions:call') : api.services.find('sky:observation')),
        run: (ctx) => {
          if (kind === 'dock') return api.services.find('expeditions:call')?.()
          lookout.look(ctx.actor)
        },
      })
    const rewardText = (p: ProjectDef): string =>
      [
        ...(p.reward.bells ? [`${p.reward.bells.toLocaleString(t('pr.numLocale'))} 🪙`] : []),
        ...p.reward.items.map((it) => `${t(items.get(it.item)?.name ?? it.item)}${it.count > 1 ? ` ×${it.count}` : ''}`),
      ].join(', ')
    api.ui.window({
      id: 'projects:project',
      title: 'pr.title',
      pattern: 'tools',
      component: () => (
        <ProjectWindow
          state={state}
          project={open}
          choices={order}
          select={select}
          stagesOf={stagesOf}
          available={available}
          nameOf={(a) => (a.label ? t(a.label) : a.do === 'item' ? t(items.get(a.item ?? '')?.name ?? a.item ?? '') : t(`pr.${a.do}`))}
          portions={(p, a) => {
            const stage = current(p)
            return stage ? portions(mine(p), stage, a, available(a)) : 0
          }}
          give={give}
          helpers={(p) => mine(p).helpers.map(nameOfNeighbour)}
          rewardText={rewardText}
        />
      ),
    })

    // --- the map, the morning, other plugins, the console ------------------------------------------------------
    const signs: Array<{ x: number; z: number }> = []
    api.findRegistry('minimap:marks')?.register({
      id: 'projects:sign',
      color: '#e2b27f',
      icon: '🪧',
      label: 'pr.title',
      order: 7,
      always: true,
      places: () => {
        signs.length = 0
        for (const e of ours) {
          const p = e.projectProp.part === 'sign' ? projects.get(e.projectProp.project) : undefined
          if (p && e.transform && !over(p)) signs.push(e.transform)
        }
        return signs
      },
    })
    for (const kind of ['dock', 'lookout'] as const)
      api.findRegistry('minimap:marks')?.register({
        id: 'projects:' + kind,
        color: '#4785a7',
        icon: kind === 'dock' ? '⛵' : '🔭',
        label: kind === 'dock' ? 'pr.pier.title' : 'pr.stars.title',
        order: 8,
        always: true,
        places: () => order.flatMap((p) => (p.site?.kind === kind && over(p) && landmark(p.id)?.transform ? [landmark(p.id)!.transform!] : [])),
      })
    api.findRegistry('minimap:marks')?.register({
      id: 'projects:glasshouse',
      color: '#47a78d',
      icon: '🌱',
      label: 'pr.greenhouse.title',
      order: 8,
      always: true,
      places: () => {
        const at = greenhouse()
        return at ? [at] : []
      },
    })
    api.findRegistry('daily:sections')?.register({
      id: 'projects:today',
      order: 27,
      line: () => {
        const p = order.find((x) => mine(x).started && current(x)) ?? order.find((x) => current(x))
        const stage = p && current(p)
        if (!p || !stage) return null
        return {
          icon: '🪧',
          text: mine(p).started ? t('pr.daily_now', { title: t(p.title), stage: t(stage.title) }) : t('pr.daily_new', { title: t(p.title) }),
        }
      },
    })
    api.services.provide('projects:progress', {
      all: () => order.map((p) => ({ id: p.id, stage: mine(p).stage, stages: stagesOf(p).length, done: over(p) })),
    })

    api.commands.register({
      name: 'projects',
      description: t('pr.command'),
      usage: '[fill | go | reset] [id]',
      run: ([what, id]) => {
        const p = id ? order.find((x) => x.id === id || x.id === `projects:${id}`) : (order.find((x) => !over(x)) ?? order[0])
        if (!p) throw new Error(`no project "${id ?? ''}"`)
        const s = mine(p)
        if (what === 'fill') {
          const stage = current(p)
          if (!stage) throw new Error('it is over')
          s.started = true
          helped(p, stage, contribute(s, stage, { do: 'talk', per: 1, worth: stage.need }, 1))
        }
        if (what === 'go') {
          const sign = [...ours].find((e) => e.projectProp.project === p.id && e.projectProp.part === 'sign')?.transform
          const at = player()?.transform
          if (!sign || !at) throw new Error('nowhere to go')
          const house = p.id === GREENHOUSE && greenhouse()
          if (house) {
            Object.assign(at, { x: house.x, y: house.y, z: house.z + 5 })
            return t(p.title)
          }
          const x = Math.floor(sign.x)
          const z = Math.floor(sign.z)
          const c = s.route.find((r) => Math.abs(r.x - x) + Math.abs(r.z - z) <= 2) ?? { x, z: z + 1 }
          Object.assign(at, { x: c.x + 0.5, y: api.world.surfaceY(c.x, c.z), z: c.z + 0.5 })
        }
        if (what === 'reset') {
          if (
            s.site?.built &&
            [...api.entities.query('crop', 'transform')].some((e) =>
              s.site!.cells.some((c) => c.x === Math.floor(e.transform.x) && c.z === Math.floor(e.transform.z)),
            )
          )
            throw new Error('Harvest the greenhouse before resetting it')
          restore(api, s)
          state.value[p.id] = { ...freshProject(), route: s.route }
          for (const e of [...ours]) if (e.projectProp.project === p.id) api.entities.despawn(e)
          settle()
          shelter()
          invite()
        }
        return order.map((x) => `${x.id.padEnd(24)} ${mine(x).stage}/${stagesOf(x).length} +${mine(x).given}`).join('\n')
      },
    })
  },
})
