/**
 * Community projects (stage 36): the island builds something together, stage by stage. A sign tells what
 * is wanted; things, whistles and the neighbours' hands all count, in any mix. A filled stage is kept at
 * once, and what it adds appears when the player is out on the island.
 *
 * Projects and stages are data (content/projects); the rules of helping and the choice of a trail's
 * route are pure (logic.ts, route.ts).
 */
import { definePlugin, islandMap, PlaceFinder, signal, t, z, type Entity, type Signal } from '@sdk'
import { setupBuild } from './build'
import { ProjectSchema, StageSchema, type ProjectDef, type StageDef } from './defs'
import { contribute, freshProject, helpedBy, loadProject, nextToShow, portions, type Accept, type ProjectState } from './logic'
import { besides, planRoute, type Shore } from './route'
import './strings'
import { ProjectWindow } from './ui'

declare module '@sdk' {
  interface Registries {
    'projects:projects': ProjectDef
    'projects:stages': StageDef
  }
  interface Components {
    projectProp?: { project: string; part: 'sign' | 'marker' | 'bench' | 'lamp' }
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
  /** Cells of a trail from one stake, lamp or bench to the next. */
  markerEvery: z.number().int().min(1).max(20).default(4).meta({ label: 'stake every (cells)', step: 1 }),
  lampEvery: z.number().int().min(1).max(20).default(6).meta({ label: 'lamp every (cells)', step: 1 }),
  benchEvery: z.number().int().min(1).max(20).default(8).meta({ label: 'bench every (cells)', step: 1 }),
})

const GROUND = ['#core:ground']
const NO_CTX = Object.freeze({}) as Record<string, never>

export default definePlugin({
  id: 'projects',
  version: '0.1.0',
  description: 'Общие проекты острова: береговая тропа, которую строят вместе с соседями',
  dependsOn: ['items', 'scenes'],
  // after `stories`: a neighbour's own story has the first word on where they go
  optionalDependsOn: ['villagers', 'stories', 'decor', 'economy', 'terrain', 'minimap', 'daily'],

  setup(api) {
    const cfg = api.config.define(Config)
    const projects = api.createRegistry<ProjectDef>('projects:projects', ProjectSchema as never)
    const stages = api.createRegistry<StageDef>('projects:stages', StageSchema as never)
    api.components.define('projectProp', z.object({ project: z.string(), part: z.enum(['sign', 'marker', 'bench', 'lamp']) }))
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
    const current = (p: ProjectDef): StageDef | undefined => stagesOf(p)[mine(p).stage]
    api.save.register<{ projects: Record<string, ProjectState> }>({
      version: 1,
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
    const player = (): Entity | undefined => {
      for (const e of api.entities.world.with('player', 'transform')) return e
      return undefined
    }
    const outdoors = () => api.interiors.current === null
    const items = api.registry('items')
    const inventory = () => api.services.get('items:inventory')
    const wallet = () => (api.services.has('economy:wallet') ? api.services.get('economy:wallet') : null)
    const isOf = (what: string, id: string) => (what.startsWith('#') ? items.isTagged(id, what) : what === id)
    const slots = (what: string) => {
      const p = player()
      return (p ? (inventory().of(p)?.slots ?? []) : []).flatMap((s) => (s && isOf(what, s.id) ? [s] : []))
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
      const water = api.services.has('terrain:water') ? api.services.get('terrain:water') : null
      return islandMap(api.world, water && ((x, z) => water.kindAt(x, z)), { trees: [], flowers: [] })
    }
    const cell = { x: 0, y: 0, z: 0 }
    /** The island as it is now. People and things lying about don't count: they will not stay there. */
    const shoreNow = (island = map()): Shore => {
      const taken = new Set<string>()
      for (const e of api.entities.world.with('transform')) if (e.decor || e.flower) taken.add(`${Math.floor(e.transform.x)},${Math.floor(e.transform.z)}`)
      return {
        land: island.land,
        sand: island.sand,
        free: (x, z) => {
          const y = island.land(x, z)
          if (y === null || taken.has(`${x},${z}`) || api.world.blockerAt(x, z)) return false
          Object.assign(cell, { x, y, z })
          return !api.hooks.run('movement:blocked', false, cell)
        },
      }
    }
    const build = setupBuild(api, cfg)
    const ours = api.entities.world.with('projectProp')
    const hasSign = (p: ProjectDef) => [...ours].some((e) => e.projectProp.project === p.id && e.projectProp.part === 'sign')
    /** Put what the stages shown so far have brought where it belongs; what stands already is left alone. */
    const layOut = (p: ProjectDef) => {
      const s = mine(p)
      if (!s.shown) return
      const built = stagesOf(p).slice(0, s.shown)
      // a gap where something of the player's stood closes once it is gone
      if (built.some((x) => x.build === 'deck')) build.deck(s.route, shoreNow())
      build.props(p.id, s, shoreNow())
    }
    /** A sign beside the trail: at its start, or at the far end. */
    const spawnSign = (p: ProjectDef, shore: Shore, end = false) => {
      const spec = { ground: GROUND, anywhere: true }
      const { route } = mine(p)
      const free = besides(end ? [...route].reverse() : route, shore).find((c) => api.placement.fits(c.x, c.z, spec) !== null)
      // no beach to speak of: by the notice board, else in the middle of the island
      const [board] = api.entities.world.with('questBoard', 'transform')
      const near = board?.transform ?? { x: api.world.sizeX / 2, z: api.world.sizeZ / 2 }
      const at = free ?? (end ? null : api.placement.find({ x: Math.floor(near.x), z: Math.floor(near.z) }, { ground: GROUND, front: 1 }))
      if (!at) return
      api.entities.spawn({
        name: t(p.title),
        transform: { x: at.x + 0.5, y: api.world.surfaceY(at.x, at.z), z: at.z + 0.5, rotY: 0 },
        model: { shape: 'voxel', ref: 'decor:sign', size: [1, 1, 1], color: '#e2b27f', anchor: 'bottom' },
        blocker: { w: 1, d: 1, h: 2, round: 0.25 },
        blobShadow: { radius: 0.42, opacity: 0.18 },
        projectProp: { project: p.id, part: 'sign' },
      })
    }
    /** Every project has its route and its sign: on a new island and on one older than the projects. */
    const settle = () => {
      if (!outdoors()) return
      for (const p of order) {
        const s = mine(p)
        if (!s.route.length) {
          const island = map()
          const finder = new PlaceFinder(island, api.world.seed | 0, 1 + api.engineConfig.placement.edge)
          s.route = planRoute(shoreNow(island), finder.rank(p.place), p.length)
        }
        if (!hasSign(p)) spawnSign(p, shoreNow())
        layOut(p)
      }
      touch()
    }
    api.events.on('session:started', () => {
      if (!api.save.hasData) state.value = {}
      settle()
    })
    api.events.on('interior:changed', ({ id }) => {
      if (!id) settle()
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
      const n = portions(mine(p), stage, a, available(a))
      if (!n || !pay(a, n * a.per)) return
      api.audio.play('core:drop')
      helped(p, stage, contribute(mine(p), stage, a, n))
    }
    const nameOfNeighbour = (id: string) => (api.services.has('villagers:bond') ? api.services.get('villagers:bond').def(id)?.name : undefined) ?? id
    api.events.on('villagers:talked', ({ id }) => {
      for (const p of order) {
        const stage = current(p)
        const did = stage && helpedBy(mine(p), stage, id)
        if (!stage || !did) continue
        api.ui.toast(t('pr.helped', { name: nameOfNeighbour(id) }), { icon: '🪧' })
        helped(p, stage, did === 'filled')
      }
    })

    // --- a filled stage appears --------------------------------------------------------------------------------
    const chime = (notes: number[]) =>
      notes.forEach((m, i) => api.audio.note({ wave: 'triangle', freq: 440 * 2 ** ((m - 69) / 12), duration: 0.2, gain: 0.08, at: i * 0.1, bus: 'sfx' }))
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
      s.shown = n + 1
      layOut(p)
      const last = s.shown === stagesOf(p).length
      if (last) {
        spawnSign(p, shoreNow(), true)
        if (api.time.claim(`projects:reward:${p.id}`)) reward(p)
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
    api.systems.add({
      id: 'show',
      phase: 'update',
      outdoors: true,
      run: ({ dt }) => {
        if ((wait -= dt) > 0) return
        wait = 0.5
        if (!outdoors()) return
        for (const p of order) {
          const n = nextToShow(mine(p))
          if (n === null) continue
          const busy =
            api.ui.modalOpen.value || api.ui.cinema.value || !!api.services.get('scenes:play').current.value || api.hooks.run('daily:wait', false, NO_CTX)
          if (!busy) show(p, n)
          return
        }
      },
    })

    // --- the sign and its window -----------------------------------------------------------------------------
    const open: Signal<ProjectDef | null> = signal(null)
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
        mine(p).started = true
        touch()
        open.value = p
        api.ui.open('projects:project')
      },
    })
    const rewardText = (p: ProjectDef): string =>
      [
        ...(p.reward.bells ? [`${p.reward.bells.toLocaleString(t('pr.numLocale'))} 🪙`] : []),
        ...p.reward.items.map((it) => `${items.get(it.item)?.name ?? it.item}${it.count > 1 ? ` ×${it.count}` : ''}`),
      ].join(', ')
    api.ui.window({
      id: 'projects:project',
      title: t('pr.title'),
      pattern: 'leaves',
      component: () => (
        <ProjectWindow
          state={state}
          project={open}
          stagesOf={stagesOf}
          available={available}
          nameOf={(a) => (a.label ? t(a.label) : a.do === 'item' ? (items.get(a.item ?? '')?.name ?? a.item ?? '') : t(`pr.${a.do}`))}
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
  },
})
