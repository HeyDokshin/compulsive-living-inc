/**
 * The island museum: a building (5 × 5 cells) placed on flat grass near the middle of a new island.
 * Step inside (action key at the building) to walk around the hall: fish tanks, terrariums and
 * fossils fill their pedestals as you donate at the reception desk. Unknown fossils dug from dig
 * spots are identified there first. The hall itself is data (content/museum/museum.layouts.json5).
 */
import { definePlugin, signal, z, type Entity, type ReadonlySignal, t as tr } from '@sdk'
import {
  ArchiveEntrySchema,
  claimArchiveReward,
  freshArchive,
  loadArchive,
  newestOpened,
  reconcileArchive,
  unlockForSpecies,
  type ArchiveEntryDef,
  type ArchiveState,
} from './archive'
import { Curator, type DialogueDef } from './curator'
import './strings'
import {
  claimExhibitReward,
  EXTRA_HALLS,
  freshExhibitState,
  isExhibitComplete,
  isHallDone,
  loadExhibitState,
  ThematicExhibitSchema,
  type ExhibitRewardState,
  type ThematicExhibitDef,
} from './exhibits'
import { ALL_HALL_IDS, HALL_ID, HallConfig, setupHall } from './interior'
import { claimKeepsake, KeepsakeSchema, loadKeepsakes, type KeepsakeDef, type KeepsakeState } from './keepsakes'
import {
  claimResearchReward,
  freshResearchState,
  isChainComplete,
  loadResearchState,
  migrateResearchState,
  reconcileResearch,
  ResearchChainSchema,
  type ResearchArtifactDef,
  type ResearchChainDef,
  type ResearchState,
} from './research'

declare module '@sdk' {
  interface Components {
    museum?: Record<string, never>
  }
  interface Services {
    'museum:donations': Donations
    'museum:archive': MuseumArchive
    'museum:exhibits': MuseumExhibits
    'museum:research': MuseumResearch
  }
  interface Registries {
    'museum:dialogue': DialogueDef
    'museum:archive': ArchiveEntryDef
    'museum:exhibits': ThematicExhibitDef
    'museum:research': ResearchChainDef
    'museum:keepsakes': KeepsakeDef
  }
  interface GameEvents {
    'museum:donated': { id: string; kind: string }
    'museum:archive_unlocked': { id: string; speciesId: string }
    'museum:archive_claimed': { id: string; bells: number }
    'museum:exhibit_claimed': { id: string; bells: number }
    'museum:research_step': { stepId: string; artifactId?: string }
    'museum:research_claimed': { stepId: string; bells: number }
  }
}

export interface Donations {
  has(id: string): boolean
  readonly version: ReadonlySignal<number>
}

export interface MuseumArchive {
  entries(): ArchiveEntryDef[]
  isUnlocked(id: string): boolean
  isClaimed(id: string): boolean
  claim(id: string): { claimed: boolean; bells: number }
  readonly version: ReadonlySignal<number>
}

export interface MuseumExhibits {
  all(hallId?: string): ThematicExhibitDef[]
  isComplete(id: string): boolean
  isClaimed(id: string): boolean
  claim(id: string): { claimed: boolean; bells: number }
  readonly version: ReadonlySignal<number>
}

export interface MuseumResearch {
  chains(): ResearchChainDef[]
  state(): ResearchState
  isComplete(chainId: string): boolean
  claim(stepId: string): { claimed: boolean; bells: number }
  readonly version: ReadonlySignal<number>
}

const Config = z.object({
  /** Footprint of the building (cells) — matches the model (40 voxels at 1/8). */
  width: z.number().int().min(1).max(12).default(5).meta({ step: 1 }),
  depth: z.number().int().min(1).max(12).default(5).meta({ step: 1 }),
  /** Free walkable rows kept in front of the door. */
  frontRows: z.number().int().min(1).max(6).default(2).meta({ label: 'front rows', step: 1 }),
  /** Keep this far from other big buildings (cells): it never stands before the shop's door. */
  clearance: z.number().int().min(0).max(10).default(3).meta({ step: 1 }),
  /** Chance that an identified fossil is one the museum doesn't have yet. */
  newFossilChance: z.number().min(0).max(1).default(0.7).meta({ label: 'new fossil chance', step: 0.05 }),
  /** Item that is identified into a fossil species. */
  unknownFossil: z.string().default('nature:fossil'),
  hall: HallConfig,
  /** Curator's text: seconds per character, and the pitch of her babble (Hz). */
  typeSpeed: z.number().min(0.005).max(0.2).default(0.028).meta({ label: 'type speed (s)', step: 0.002 }),
  voicePitch: z.number().min(80).max(1200).default(330).meta({ label: 'voice pitch', step: 10 }),
  /** The hall is tall and bare: steps ring in it. */
  echo: z.number().min(0).max(1).default(0.5).meta({ step: 0.01 }),
})

const HALLS = [
  { kind: 'fish', title: 'Рыбы', icon: '🐟' },
  { kind: 'bug', title: 'Насекомые', icon: '🦋' },
  { kind: 'fossil', title: 'Окаменелости', icon: '🦴' },
  { kind: 'mineral', title: 'Минералы', icon: '💎' },
] as const

export default definePlugin({
  id: 'museum',
  version: '0.1.0',
  description: 'Музей: залы рыб, насекомых и окаменелостей, пожертвования, оценка окаменелостей',
  dependsOn: ['items', 'collection', 'rooms'],
  // load after the plugins that put things on a new island, so the museum can clear its plot
  optionalDependsOn: ['nature', 'garden', 'terrain', 'daily', 'cutscene', 'economy', 'minimap', 'stories', 'festivals', 'expeditions'],

  setup(api) {
    const cfg = api.config.define(Config)
    // each hall's size comes from its layout (once the layout is read)
    const hallSizes = new Map<string, { w: number; d: number }>()
    const hallMeta = new Map<string, { name: string; icon: string }>([
      [HALL_ID, { name: tr('Музей острова'), icon: '🏛️' }],
      ...EXTRA_HALLS.map((h) => [h.id, { name: h.name, icon: h.icon }] as const),
    ])
    const defineHall = (id: string) => {
      const m = hallMeta.get(id) ?? { name: tr('Музей острова'), icon: '🏛️' }
      const size = hallSizes.get(id)
      api.interiors.define(id, { name: m.name, icon: m.icon, echo: cfg.echo, ...(size ? { size } : {}) })
    }
    const defineAllHalls = () => {
      for (const id of ALL_HALL_IDS) defineHall(id)
    }
    defineAllHalls()
    api.config.onChange(defineAllHalls)
    const catalog = () => api.services.get('collection:catalog')
    const inventory = () => api.services.get('items:inventory')
    api.components.define('museum', z.object({}))
    const donated = new Map<string, number>() // id → day
    const version = signal(0)
    const archiveReg = api.createRegistry<ArchiveEntryDef>('museum:archive', ArchiveEntrySchema)
    const exhibitsReg = api.createRegistry<ThematicExhibitDef>('museum:exhibits', ThematicExhibitSchema)
    const researchReg = api.createRegistry<ResearchChainDef>('museum:research', ResearchChainSchema)
    const keepsakesReg = api.createRegistry<KeepsakeDef>('museum:keepsakes', KeepsakeSchema)
    let keepsakes: KeepsakeState = {}
    let archiveState: ArchiveState = freshArchive()
    let exhibitState: ExhibitRewardState = freshExhibitState()
    let researchState: ResearchState = freshResearchState()
    const archiveVersion = signal(0)
    const exhibitVersion = signal(0)
    const researchVersion = signal(0)

    const archiveEntries = () => archiveReg.all()
    // the archive showcase: opened entries, newest first, worked out again only when the archive changes
    const shownArchive: ArchiveEntryDef[] = []
    let shownAt = -1
    const archiveShown = () => {
      if (shownAt !== archiveVersion.value) newestOpened(archiveState, archiveEntries(), shownArchive)
      shownAt = archiveVersion.value
      return shownArchive
    }
    const isArchiveUnlocked = (id: string) => id in archiveState.unlocked
    const isArchiveClaimed = (id: string) => id in archiveState.claimed
    const claimArchive = (id: string): { claimed: boolean; bells: number } => {
      const res = claimArchiveReward(archiveState, archiveEntries(), id, api.time.dayIndex)
      if (!res.claimed) return res
      if (res.bells > 0 && api.services.find('economy:wallet')) {
        api.services.find('economy:wallet')?.add(res.bells)
        api.audio.play('economy:coins')
      }
      archiveVersion.value++
      api.events.emit('museum:archive_claimed', { id, bells: res.bells })
      return res
    }

    // exhibits by hall, kept until the content changes: the hall asks as the cursor moves over a showcase
    const exhibitsOf = new Map<string, ThematicExhibitDef[]>()
    exhibitsReg.onChange(() => exhibitsOf.clear())
    const allExhibits = (hallId?: string) => {
      if (!hallId) return exhibitsReg.all()
      let list = exhibitsOf.get(hallId)
      if (!list) exhibitsOf.set(hallId, (list = exhibitsReg.all().filter((e) => e.hallId === hallId)))
      return list
    }
    const isExhibitDone = (id: string) => {
      const ex = exhibitsReg.get(id)
      return !!ex && isExhibitComplete(ex, (sid) => donated.has(sid))
    }
    const isExhibitClaimed = (id: string) => id in exhibitState.claimed
    const claimExhibit = (id: string): { claimed: boolean; bells: number } => {
      const res = claimExhibitReward(exhibitState, exhibitsReg.all(), id, (sid) => donated.has(sid), api.time.dayIndex)
      if (!res.claimed) return res
      if (res.bells > 0 && api.services.find('economy:wallet')) {
        api.services.find('economy:wallet')?.add(res.bells)
        api.audio.play('economy:coins')
      }
      exhibitVersion.value++
      api.events.emit('museum:exhibit_claimed', { id, bells: res.bells })
      return res
    }

    const allChains = () => researchReg.all()
    // the artifacts on their pedestals, worked out again only when the research changes
    let artifactsAt = -1
    let artifactList: Array<{ def: ResearchArtifactDef; chain: string; found: boolean }> = []
    researchReg.onChange(() => (artifactsAt = -1))
    const shownArtifacts = () => {
      if (artifactsAt !== researchVersion.value)
        artifactList = allChains().flatMap((c) => c.artifacts.map((def) => ({ def, chain: c.title, found: def.id in researchState.unlockedArtifacts })))
      artifactsAt = researchVersion.value
      return artifactList
    }
    /** Take the chains as far as what's been done on the island allows (old saves too: see reconcileResearch). */
    const advanceResearch = () => {
      const exp = api.services.find('expeditions:progress') ?? null
      const completed = reconcileResearch(
        researchState,
        allChains(),
        {
          donated: [...donated.keys()].map((id) => ({ id, kind: catalog().get(id)?.kind ?? '' })),
          arrived: exp?.arrived() ?? [],
          notes: (exp?.notes() ?? []).map((id) => ({ id, place: api.findRegistry('expeditions:notes')?.get(id)?.place ?? '' })),
          finished: exp?.finished() ?? [],
        },
        api.time.dayIndex,
      )
      if (!completed.length) return
      researchVersion.value++
      hall.refresh()
      for (const step of completed) api.events.emit('museum:research_step', { stepId: step.id, artifactId: step.artifactId })
    }
    /** Is a keepsake's goal reached: the whole hall (see `isHallDone`), or the whole chain? */
    const isGoalDone = (goal: string) => {
      const chain = researchReg.get(goal)
      if (chain) return isChainComplete(researchState, chain)
      return isHallDone(allExhibits(goal), isExhibitDone)
    }
    const claimKeep = (actor: Entity, k: KeepsakeDef) => {
      if (!api.registry('items').has(k.item)) return 'locked'
      const res = claimKeepsake(keepsakes, k, isGoalDone(k.goal), () => inventory().add(actor, k.item, 1) === 0, api.time.dayIndex)
      if (res === 'given') {
        exhibitVersion.value++
        jingle()
      }
      return res
    }
    const claimResearch = (stepId: string): { claimed: boolean; bells: number } => {
      const res = claimResearchReward(researchState, allChains(), stepId, api.time.dayIndex)
      if (!res.claimed) return res
      if (res.bells > 0 && api.services.find('economy:wallet')) {
        api.services.find('economy:wallet')?.add(res.bells)
        api.audio.play('economy:coins')
      }
      researchVersion.value++
      api.events.emit('museum:research_claimed', { stepId, bells: res.bells })
      return res
    }
    api.events.on('museum:donated', advanceResearch)
    api.events.on('expeditions:arrived', advanceResearch)
    api.events.on('expeditions:note', advanceResearch)
    api.events.on('expeditions:finished', advanceResearch)

    api.services.provide('museum:donations', { has: (id) => donated.has(id), version })
    api.services.provide('museum:archive', {
      entries: archiveEntries,
      isUnlocked: isArchiveUnlocked,
      isClaimed: isArchiveClaimed,
      claim: claimArchive,
      version: archiveVersion,
    })
    api.services.provide('museum:exhibits', {
      all: allExhibits,
      isComplete: isExhibitDone,
      isClaimed: isExhibitClaimed,
      claim: claimExhibit,
      version: exhibitVersion,
    })
    api.services.provide('museum:research', {
      chains: allChains,
      state: () => researchState,
      isComplete: (chainId) => {
        const c = researchReg.get(chainId)
        return !!c && isChainComplete(researchState, c)
      },
      claim: claimResearch,
      version: researchVersion,
    })
    const hall = setupHall(api, cfg.hall, {
      donated: (id) => donated.has(id),
      archiveShown,
      thematicExhibits: allExhibits,
      artifacts: shownArtifacts,
      onDesk: () => void api.ui.open('museum:desk'),
      size: (hallId, w, d) => {
        hallSizes.set(hallId, { w, d })
        defineHall(hallId)
      },
    })
    api.save.register<Record<string, number>>({
      version: 1,
      save: () => Object.fromEntries(donated),
      load: (data) => {
        donated.clear()
        for (const [id, day] of Object.entries(data)) donated.set(id, day)
        reconcileArchive(archiveState, archiveEntries(), donated)
        version.value++
        archiveVersion.value++
        exhibitVersion.value++
        hall.refresh()
      },
    })
    api.save.register<ArchiveState>(
      {
        version: 1,
        save: () => archiveState,
        load: (data) => {
          archiveState = loadArchive(data)
          reconcileArchive(archiveState, archiveEntries(), donated)
          archiveVersion.value++
          hall.refresh()
        },
      },
      'archive',
    )
    api.save.register<ExhibitRewardState>(
      {
        version: 1,
        save: () => exhibitState,
        load: (data) => {
          exhibitState = loadExhibitState(data)
          exhibitVersion.value++
          hall.refresh()
        },
      },
      'exhibits',
    )
    api.save.register<ResearchState>(
      {
        version: 2,
        save: () => researchState,
        migrations: { 1: migrateResearchState },
        load: (data) => {
          researchState = loadResearchState(data)
          researchVersion.value++
          hall.refresh()
        },
      },
      'research',
    )
    api.save.register<KeepsakeState>({ version: 1, save: () => keepsakes, load: (data) => void (keepsakes = loadKeepsakes(data)) }, 'keepsakes')

    // --- placing the building ------------------------------------------------------------------
    const museumEntity = () => {
      for (const e of api.entities.query('museum', 'transform')) return e
      return undefined
    }
    api.findRegistry('minimap:marks')?.register({ id: 'museum:building', color: '#6f8fc0', icon: '🏛️', label: tr('Музей'), order: 13, of: 'museum' })
    const place = () => {
      // on the ground level only: buildings never go on raised land
      const spec = { w: cfg.width, d: cfg.depth, front: cfg.frontRows, ground: ['#core:grassland'], level: api.world.ground, apart: cfg.clearance }
      const plot = api.placement.find({ x: api.placement.sizeX / 2 - cfg.width / 2, z: api.placement.sizeZ / 2 - cfg.depth / 2 }, spec)
      if (!plot) {
        api.log.warn('no flat plot for the museum on this island')
        return null
      }
      api.placement.clear(plot, spec)
      const { x: x0, z: z0, y } = plot
      return api.entities.spawn({
        name: tr('Музей'),
        transform: { x: x0 + cfg.width / 2, y, z: z0 + cfg.depth / 2, rotY: 0 },
        model: { shape: 'voxel', ref: 'museum:building', size: [cfg.width, 5, cfg.depth], color: '#f7ecd6', anchor: 'bottom' },
        blocker: { w: cfg.width, d: cfg.depth, h: 6 },
        museum: {},
      })
    }
    api.events.on('session:started', () => {
      if (!api.save.hasData) {
        donated.clear()
        archiveState = freshArchive()
        exhibitState = freshExhibitState()
        researchState = freshResearchState()
        keepsakes = {}
        version.value++
        archiveVersion.value++
        exhibitVersion.value++
        researchVersion.value++
      } else {
        if (reconcileArchive(archiveState, archiveEntries(), donated).length) archiveVersion.value++
        advanceResearch()
      }
      if (!museumEntity()) place()
      if (api.interiors.current && ALL_HALL_IDS.includes(api.interiors.current)) {
        hall.build() // a save made inside any hall
        // the hall may have been laid out anew since: nobody stays walled in
        for (const p of api.entities.query('player', 'transform')) {
          const at = hall.freeSpot(p.transform.x, p.transform.z)
          if (at) Object.assign(p.transform, at)
        }
      }
    })

    // --- donating ------------------------------------------------------------------------------
    const jingle = () =>
      [67, 72, 76, 79].forEach((m, i) =>
        api.audio.note({ wave: 'sine', freq: 440 * 2 ** ((m - 69) / 12), duration: 0.22, gain: 0.1, at: i * 0.11, bus: 'sfx' }),
      )
    const celebrateAt = () => {
      const m = museumEntity()
      if (m) api.fx.burst('core:sparkle', { x: m.transform!.x, y: m.transform!.y + 3.2, z: m.transform!.z + 2.5 }, { amount: 2 })
    }
    const donate = (actor: Entity, id: string): { ok: boolean; unlocked: ArchiveEntryDef[] } => {
      const s = catalog().get(id)
      if (!s || donated.has(id) || inventory().remove(actor, id, 1) < 1) return { ok: false, unlocked: [] }
      donated.set(id, api.time.dayIndex)
      catalog().record(id)
      const unlocked = unlockForSpecies(archiveState, archiveEntries(), id, api.time.dayIndex)
      version.value++
      exhibitVersion.value++
      if (unlocked.length) archiveVersion.value++
      hall.refresh()
      api.events.emit('museum:donated', { id, kind: s.kind })
      api.deeds.did('donate', { id, of: 'items', facts: { kind: s.kind } })
      for (const entry of unlocked) api.events.emit('museum:archive_unlocked', { id: entry.id, speciesId: id })
      jingle()
      celebrateAt()
      return { ok: true, unlocked }
    }
    /** Turn one unknown fossil into a specific species (prefers ones the museum lacks). */
    const identify = (actor: Entity): string | null => {
      const all = catalog().all('fossil')
      const missing = all.filter((s) => !donated.has(s.id) && !inventory().count(actor, s.id))
      const pool = missing.length && api.random() < cfg.newFossilChance ? missing : all
      const pick = catalog().weighted(pool)
      if (!pick || inventory().remove(actor, cfg.unknownFossil, 1) < 1) return null
      const t = actor.transform!
      if (inventory().add(actor, pick.id, 1, { quiet: true }) > 0) inventory().spawnDrop(pick.id, 1, t.x, t.y, t.z) // pockets full
      catalog().record(pick.id)
      api.audio.play('ui:pop')
      return pick.id
    }

    api.findRegistry('daily:sections')?.register({
      id: 'museum:today',
      order: 40,
      line: () =>
        museumEntity() ? { icon: '🏛', text: tr('В музее {size} из {length} экспонатов.', { size: donated.size, length: catalog().all().length }) } : null,
    })

    api.registry('interactions').register({
      id: 'museum:enter',
      entity: 'museum',
      priority: 50,
      label: tr('Зайти в музей'),
      anim: 'none',
      sound: 'ui:open',
      run: (ctx) => {
        const at = hall.entrance(HALL_ID)
        if (!at) return false
        api.interiors.enter(HALL_ID, ctx.actor, at)
      },
    })
    // The curator: her lines are data; whether you've met is saved with the island.
    api.createRegistry<DialogueDef>('museum:dialogue', z.looseObject({ id: z.string(), lines: z.array(z.string()).min(1) }))
    let met = false
    api.save.register<{ met: boolean }>({ version: 1, save: () => ({ met }), load: (d) => void (met = d.met) }, 'curator')
    // talking to Mira is a close-up of the two of you
    api.services.find('cutscene:talk')?.conversation('museum:desk', () => hall.curator())
    const enterHall = (actor: Entity, hallId: string) => {
      const at = hall.entrance(hallId)
      if (!at) return
      api.ui.close()
      api.interiors.enter(hallId, actor, at)
    }
    api.ui.window({
      id: 'museum:desk',
      title: tr('Музей острова'),
      backdrop: 'clear',
      align: 'bottom', // like a conversation: the curator stays in view
      component: () => (
        <Curator
          deps={{
            api,
            met: () => met,
            meet: () => void (met = true),
            donated: (id) => donated.has(id),
            donatedCount: () => donated.size,
            donate,
            identify,
            archiveEntries,
            isArchiveUnlocked,
            isArchiveClaimed,
            claimArchive,
            archiveVersion: () => archiveVersion.value,
            thematicExhibits: () => allExhibits(),
            isExhibitComplete: isExhibitDone,
            isExhibitClaimed,
            claimExhibit,
            exhibitVersion: () => exhibitVersion.value,
            researchChains: allChains,
            researchState: () => researchState,
            claimResearch,
            keepsakes: () => keepsakesReg.all().filter((k) => isGoalDone(k.goal) || k.id in keepsakes),
            hasKeepsake: (id) => id in keepsakes,
            claimKeepsake: claimKeep,
            researchVersion: () => researchVersion.value,
            enterHall,
            unknownFossil: cfg.unknownFossil,
            setTalking: hall.setTalking,
            typeSpeed: cfg.typeSpeed,
            voicePitch: cfg.voicePitch,
          }}
        />
      ),
    })

    api.commands.register({
      name: 'museum',
      description: tr('Музей: museum (что подарено) · museum place · museum in [expeditions|memory] / out · museum all'),
      usage: '[place | in [expeditions|memory] | out | all]',
      run: ([what, sub]) => {
        const pl = api.entities.player()
        if (what === 'in' && pl) {
          const target = sub === 'expeditions' ? 'museum:hall_expeditions' : sub === 'memory' ? 'museum:hall_memory' : HALL_ID
          const at = hall.entrance(target)
          if (at) api.interiors.enter(target, pl, at)
          return tr('внутри ({target})', { target })
        }
        if (what === 'out' && pl) {
          api.interiors.exit(pl)
          return tr('снаружи')
        }
        if (what === 'all') {
          for (const s of catalog().all()) donated.set(s.id, api.time.dayIndex)
          reconcileArchive(archiveState, archiveEntries(), donated)
          advanceResearch()
          archiveVersion.value++
          version.value++
          hall.refresh()
          return tr('подарено: {size}', { size: donated.size })
        }
        if (what === 'place') {
          const old = museumEntity()
          if (old) api.entities.despawn(old)
          const e = place()
          if (!e) return tr('нет места')
          return tr('музей на {x}, {z}', { x: Math.floor(e.transform!.x), z: Math.floor(e.transform!.z) })
        }
        const counts = HALLS.map(
          (h) =>
            `${tr(h.title)}: ${
              catalog()
                .all(h.kind)
                .filter((s) => donated.has(s.id)).length
            }/${catalog().all(h.kind).length}`,
        )
        const m = museumEntity()
        return counts.join(' · ') + '\n' + tr('здание: {at}', { at: m ? `${Math.floor(m.transform!.x)}, ${Math.floor(m.transform!.z)}` : tr('нет') })
      },
    })
  },
})
