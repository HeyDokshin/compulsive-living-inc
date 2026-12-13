/**
 * The island museum: a building (5 × 5 cells) placed on flat grass near the middle of a new island.
 * Step inside (action key at the building) to walk around the hall: fish tanks, terrariums and
 * fossils fill their pedestals as you donate at the reception desk. Unknown fossils dug from dig
 * spots are identified there first. The hall itself is data (content/museum/museum.layouts.json5).
 */
import { definePlugin, signal, z, type Entity, type ReadonlySignal } from '@sdk'
import {
  ArchiveEntrySchema,
  claimArchiveReward,
  freshArchive,
  loadArchive,
  reconcileArchive,
  unlockForSpecies,
  type ArchiveEntryDef,
  type ArchiveState,
} from './archive'
import { Curator, type DialogueDef } from './curator'
import { HALL_ID, HallConfig, setupHall } from './interior'

declare module '@sdk' {
  interface Components {
    museum?: Record<string, never>
  }
  interface Services {
    'museum:donations': Donations
    'museum:archive': MuseumArchive
  }
  interface Registries {
    'museum:dialogue': DialogueDef
    'museum:archive': ArchiveEntryDef
  }
  interface GameEvents {
    'museum:donated': { id: string; kind: string }
    'museum:archive_unlocked': { id: string; speciesId: string }
    'museum:archive_claimed': { id: string; bells: number }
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

const Config = z.object({
  /** Footprint of the building (cells) — matches the model (40 voxels at 1/8). */
  width: z.number().int().min(1).max(12).default(5).meta({ step: 1 }),
  depth: z.number().int().min(1).max(12).default(5).meta({ step: 1 }),
  /** Free walkable rows kept in front of the door. */
  frontRows: z.number().int().min(1).max(6).default(2).meta({ label: 'front rows', step: 1 }),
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
  optionalDependsOn: ['nature', 'garden', 'terrain', 'daily', 'cutscene', 'economy'],

  setup(api) {
    const cfg = api.config.define(Config)
    // its size comes from the hall's layout (once the layout is read)
    let hallSize: { w: number; d: number } | undefined
    const defineHall = () => api.interiors.define(HALL_ID, { name: 'Музей острова', icon: '🏛️', echo: cfg.echo, ...(hallSize ? { size: hallSize } : {}) })
    defineHall()
    api.config.onChange(defineHall)
    const catalog = () => api.services.get('collection:catalog')
    const inventory = () => api.services.get('items:inventory')
    api.components.define('museum', z.object({}))
    const donated = new Map<string, number>() // id → day
    const version = signal(0)
    const archiveReg = api.createRegistry<ArchiveEntryDef>('museum:archive', ArchiveEntrySchema as never)
    let archiveState: ArchiveState = freshArchive()
    const archiveVersion = signal(0)

    const archiveEntries = () => archiveReg.all()
    const isArchiveUnlocked = (id: string) => id in archiveState.unlocked
    const isArchiveClaimed = (id: string) => id in archiveState.claimed
    const claimArchive = (id: string): { claimed: boolean; bells: number } => {
      const res = claimArchiveReward(archiveState, archiveEntries(), id, api.time.dayIndex)
      if (!res.claimed) return res
      if (res.bells > 0 && api.services.has('economy:wallet')) {
        api.services.get('economy:wallet').add(res.bells)
        api.audio.play('economy:coins')
      }
      archiveVersion.value++
      api.events.emit('museum:archive_claimed', { id, bells: res.bells })
      return res
    }

    api.services.provide('museum:donations', { has: (id) => donated.has(id), version })
    api.services.provide('museum:archive', {
      entries: archiveEntries,
      isUnlocked: isArchiveUnlocked,
      isClaimed: isArchiveClaimed,
      claim: claimArchive,
      version: archiveVersion,
    })
    const hall = setupHall(api, cfg.hall, {
      donated: (id) => donated.has(id),
      archiveEntries,
      isArchiveUnlocked,
      onDesk: () => void api.ui.open('museum:desk'),
      size: (w, d) => {
        hallSize = { w, d }
        defineHall()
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

    // --- placing the building ------------------------------------------------------------------
    const museumEntity = () => {
      for (const e of api.entities.world.with('museum', 'transform')) return e
      return undefined
    }
    const place = () => {
      // on the ground level only: buildings never go on raised land
      const spec = { w: cfg.width, d: cfg.depth, front: cfg.frontRows, ground: ['core:grass'], level: api.world.ground }
      const plot = api.placement.find({ x: api.world.sizeX / 2 - cfg.width / 2, z: api.world.sizeZ / 2 - cfg.depth / 2 }, spec)
      if (!plot) {
        api.log.warn('no flat plot for the museum on this island')
        return null
      }
      api.placement.clear(plot, spec)
      const { x: x0, z: z0, y } = plot
      return api.entities.spawn({
        name: 'Музей',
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
        version.value++
        archiveVersion.value++
      } else {
        reconcileArchive(archiveState, archiveEntries(), donated)
      }
      if (!museumEntity()) place()
      if (api.interiors.current === HALL_ID) hall.build() // a save made inside the hall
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
      if (unlocked.length) archiveVersion.value++
      hall.refresh()
      api.events.emit('museum:donated', { id, kind: s.kind })
      for (const entry of unlocked) api.events.emit('museum:archive_unlocked', { id: entry.id, speciesId: id })
      jingle()
      celebrateAt()
      return { ok: true, unlocked }
    }
    /** Turn one unknown fossil into a specific species (prefers ones the museum lacks). */
    const identify = (actor: Entity): string | null => {
      const all = catalog().all('fossil')
      const missing = all.filter((s) => !donated.has(s.id) && !inventory().count(actor, s.id))
      const pool = missing.length && Math.random() < cfg.newFossilChance ? missing : all
      const pick = catalog().weighted(pool)
      if (!pick || inventory().remove(actor, cfg.unknownFossil, 1) < 1) return null
      const t = actor.transform!
      if (inventory().add(actor, pick.id, 1, { quiet: true }) > 0) inventory().spawnDrop(pick.id, 1, t.x, t.y, t.z) // pockets full
      catalog().record(pick.id)
      api.audio.play('ui:pop')
      return pick.id
    }

    try {
      api.registry('daily:sections').register({
        id: 'museum:today',
        order: 40,
        line: () => (museumEntity() ? { icon: '🏛', text: `В музее ${donated.size} из ${catalog().all().length} экспонатов.` } : null),
      })
    } catch {
      // no daily notes
    }

    api.registry('interactions').register({
      id: 'museum:enter',
      entity: 'museum',
      priority: 50,
      label: 'Зайти в музей',
      anim: 'none',
      sound: 'ui:open',
      run: (ctx) => {
        const at = hall.entrance()
        if (!at) return false
        api.interiors.enter(HALL_ID, ctx.actor, at)
      },
    })
    // The curator: her lines are data; whether you've met is saved with the island.
    api.createRegistry<DialogueDef>('museum:dialogue', z.looseObject({ id: z.string(), lines: z.array(z.string()).min(1) }) as never)
    let met = false
    api.save.register<{ met: boolean }>({ version: 1, save: () => ({ met }), load: (d) => void (met = d.met) }, 'curator')
    // talking to Mira is a close-up of the two of you
    if (api.services.has('cutscene:talk')) api.services.get('cutscene:talk').conversation('museum:desk', () => hall.curator())
    api.ui.window({
      id: 'museum:desk',
      title: 'Музей острова',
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
      description: 'Музей: museum (что подарено) · museum place (заново найти место) · museum in / out (зайти, выйти) · museum all (подарить всё)',
      usage: '[place | in | out | all]',
      run: ([what]) => {
        const pl = [...api.entities.world.with('player', 'transform')][0]
        if (what === 'in' && pl) {
          const at = hall.entrance()
          if (at) api.interiors.enter(HALL_ID, pl, at)
          return 'внутри'
        }
        if (what === 'out' && pl) {
          api.interiors.exit(pl)
          return 'снаружи'
        }
        if (what === 'all') {
          for (const s of catalog().all()) donated.set(s.id, api.time.dayIndex)
          version.value++
          hall.refresh()
          return `подарено: ${donated.size}`
        }
        if (what === 'place') {
          const old = museumEntity()
          if (old) api.entities.despawn(old)
          const e = place()
          if (!e) return 'нет места'
          return `музей на ${Math.floor(e.transform!.x)}, ${Math.floor(e.transform!.z)}`
        }
        const counts = HALLS.map(
          (h) =>
            `${h.title}: ${
              catalog()
                .all(h.kind)
                .filter((s) => donated.has(s.id)).length
            }/${catalog().all(h.kind).length}`,
        )
        const m = museumEntity()
        return `${counts.join(' · ')}\nздание: ${m ? `${Math.floor(m.transform!.x)}, ${Math.floor(m.transform!.z)}` : 'нет'}`
      },
    })
  },
})
