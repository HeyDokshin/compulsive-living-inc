/**
 * The old lighthouse (stage 29): the island's through-story. A dark ruin stands on the cape from the
 * first day; Капа, the old keeper Ефим and the cartographer Мира tell its story in four chapters of
 * main quests, played one at a time — bring wood and stones, look for atlas pages pinned to stakes
 * around the island, mend the lens, light the fire. Each chapter's end changes the island: the way
 * in is cleared (the atlas opens), the neighbours point where pages lie, the tower stands again (the
 * ferry knows the way: `lighthouse:story`.has('ferry')), and at last the light shines every night.
 *
 * Content is data (content/lighthouse): chapters, quests, finds, atlas pages and scenes; every text
 * is a key (strings.ts, ru and en). Places for the lighthouse and the finds are looked for on the
 * generated island (places.ts) and kept with it. Nothing waits for a date or a lucky roll: quests
 * count what the player does, finds stay until found, and a skipped scene loses nothing.
 */
import { definePlugin, signal, t, z, type Entity, type PluginApi, type RegistryEntry, type Signal } from '@sdk'
import { Atlas } from './atlas'
import { PLACE_KINDS, PlaceFinder, jitter, type IslandMap, type PlaceKind } from './places'
import './strings'
import { activeQuest, bump, chapterDone, complete, currentChapter, loadStory, questOrder, settled, type StoryQuest, type StoryState } from './story'

export interface Reward {
  items?: Array<{ item: string; count: number }>
  bells?: number
}
export type Opens = 'atlas' | 'hints' | 'tower' | 'light'
export interface ChapterDef extends RegistryEntry {
  order: number
  title: string
  start?: string
  end?: string
  opens?: Opens
  reward?: Reward
  /** A narrator writes when the chapter is done: `from` and `text` are text keys. */
  letter?: { from: string; text: string; gift?: { item: string; count: number } }
}
export interface QuestDef extends RegistryEntry, StoryQuest {
  title: string
  scene?: string
}
export interface FindDef extends RegistryEntry {
  kind: PlaceKind
  page: string
  title: string
  note: string
}
export interface PageDef extends RegistryEntry {
  order: number
  title: string
  text: string
  reward?: Reward
}

/** What other plugins may ask about the story. */
export interface LighthouseStory {
  /** What the story has opened so far: atlas · hints · tower · light; `ferry` — boats find the island (the tower stands). */
  has(what: Opens | 'ferry'): boolean
  /** The chapter being played (null: the story hasn't begun). */
  chapter(): string | null
}

export interface Cell {
  x: number
  y: number
  z: number
}
export interface Sites {
  lighthouse: Cell | null
  finds: Record<string, Cell>
}
export interface Saved {
  story: StoryState
  sites: Sites
}

declare module '@sdk' {
  interface Registries {
    'lighthouse:chapters': ChapterDef
    'lighthouse:quests': QuestDef
    'lighthouse:finds': FindDef
    'lighthouse:pages': PageDef
  }
  interface Services {
    'lighthouse:story': LighthouseStory
  }
  interface Components {
    lighthouse?: Record<string, never>
    storyFind?: { id: string }
  }
  interface GameEvents {
    /** A main quest / a whole chapter of the lighthouse story is done; an atlas page was found. */
    'lighthouse:quest': { id: string }
    'lighthouse:chapter': { id: string }
    'lighthouse:found': { id: string }
  }
}

const Config = z.object({
  /** Seconds of calm on the island (no scene, no window) before Капа starts the story. */
  startDelay: z.number().min(0).max(120).default(6).meta({ label: 'start after (s)', step: 1 }),
  /** Blocks from the lighthouse's middle that count as having come to it. */
  near: z.number().min(1).max(10).default(3.6).meta({ step: 0.1 }),
  /** Finds keep at least this far apart (and from the lighthouse and the island's middle), blocks. */
  spacing: z.number().min(3).max(40).default(11).meta({ step: 1 }),
  /** Radius of the hint circle on the map, blocks. */
  hintRadius: z.number().min(2).max(20).default(7).meta({ label: 'hint radius', step: 0.5 }),
  /** Evening (for the last quest) and when the light shines: from this hour… to this one. */
  eveningFrom: z.number().min(12).max(23).default(18).meta({ step: 1 }),
  eveningTo: z.number().min(0).max(11).default(5).meta({ step: 1 }),
  /** The light: beam turns per second (radians), its length and brightness. */
  beamSpeed: z.number().min(0).max(4).default(0.6).meta({ label: 'beam speed', step: 0.05 }),
  beamLength: z.number().min(4).max(60).default(22).meta({ label: 'beam length', step: 1 }),
  beamOpacity: z.number().min(0).max(1).default(0.22).meta({ label: 'beam opacity', step: 0.01 }),
  /** Height of the lamp above the lighthouse's foot (blocks). */
  lampHeight: z.number().min(1).max(12).default(6.1).meta({ step: 0.05 }),
  /** Seconds between sparkles over a find near the player. */
  sparkle: z.number().min(0.2).max(10).default(2.2).meta({ step: 0.1 }),
})
type Cfg = z.infer<typeof Config>

const RewardSchema = z.object({
  items: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).optional(),
  bells: z.number().int().min(0).optional(),
})

export default definePlugin({
  id: 'lighthouse',
  version: '0.1.0',
  description: 'Старый маяк: сквозная история острова, находки и атлас',
  dependsOn: ['items'],
  optionalDependsOn: ['scenes', 'decor', 'terrain', 'economy', 'collection', 'villagers', 'museum', 'crafting', 'minimap', 'daily', 'mail', 'onboarding'],

  setup(api) {
    const cfg: Cfg = api.config.define(Config)
    const chapters = api.createRegistry<ChapterDef>(
      'lighthouse:chapters',
      z.looseObject({
        id: z.string(),
        order: z.number(),
        title: z.string(),
        start: z.string().optional(),
        end: z.string().optional(),
        opens: z.enum(['atlas', 'hints', 'tower', 'light']).optional(),
        reward: RewardSchema.optional(),
        letter: z
          .object({ from: z.string(), text: z.string(), gift: z.object({ item: z.string(), count: z.number().int().min(1) }).optional() })
          .optional(),
      }) as never,
    )
    const quests = api.createRegistry<QuestDef>(
      'lighthouse:quests',
      z.looseObject({
        id: z.string(),
        chapter: z.string(),
        order: z.number(),
        title: z.string(),
        track: z.enum(['visit', 'deliver', 'find', 'catch', 'pick', 'talk', 'gift', 'donate', 'craft', 'sell', 'open', 'interact']),
        params: z.record(z.string(), z.unknown()).optional(),
        count: z.number().int().min(1).default(1),
        scene: z.string().optional(),
      }) as never,
    )
    const finds = api.createRegistry<FindDef>(
      'lighthouse:finds',
      z.looseObject({ id: z.string(), kind: z.enum(PLACE_KINDS), page: z.string(), title: z.string(), note: z.string() }) as never,
    )
    const pages = api.createRegistry<PageDef>(
      'lighthouse:pages',
      z.looseObject({ id: z.string(), order: z.number(), title: z.string(), text: z.string(), reward: RewardSchema.optional() }) as never,
    )
    api.components.define('lighthouse', z.object({}))
    api.components.define('storyFind', z.object({ id: z.string() }))

    // --- state ------------------------------------------------------------------------------------------
    const fresh = (): Saved => ({ story: loadStory(null), sites: { lighthouse: null, finds: {} } })
    const state: Signal<Saved> = signal(fresh())
    const touch = () => (state.value = { ...state.value })
    api.save.register<Saved>({
      version: 1,
      save: () => state.value,
      load: (d) => (state.value = { story: loadStory(d?.story), sites: { lighthouse: d?.sites?.lighthouse ?? null, finds: { ...(d?.sites?.finds ?? {}) } } }),
    })
    let order: QuestDef[] = []
    const reorder = () => (order = questOrder(chapters.all(), quests.all()) as QuestDef[])
    chapters.onChange(reorder)
    quests.onChange(reorder)

    const story = () => state.value.story
    const opened = (what: Opens) => chapters.all().some((c) => c.opens === what && chapterDone(order, c.id, story().done))
    api.services.provide('lighthouse:story', {
      has: (what) => opened(what === 'ferry' ? 'tower' : what),
      chapter: () => currentChapter(order, story()),
    })

    // --- helpers ----------------------------------------------------------------------------------------
    const player = (): Entity | undefined => {
      for (const e of api.entities.world.with('player', 'transform')) return e
      return undefined
    }
    const items = api.registry('items')
    const itemName = (id: string) => items.get(id)?.name ?? id
    const scenes = () => (api.services.has('scenes:play') ? api.services.get('scenes:play') : null)
    const outdoors = () => api.interiors.current === null
    const evening = () => {
      const h = api.time.now().hour
      return h >= cfg.eveningFrom || h < cfg.eveningTo
    }
    const chime = (notes: number[]) =>
      notes.forEach((m, i) => api.audio.note({ wave: 'triangle', freq: 440 * 2 ** ((m - 69) / 12), duration: 0.18, gain: 0.09, at: i * 0.09, bus: 'sfx' }))

    const give = (r: Reward | undefined) => {
      if (!r) return
      const p = player()
      const inv = api.services.get('items:inventory')
      for (const it of r.items ?? []) {
        if (!items.has(it.item)) {
          api.log.warn(`lighthouse: no item "${it.item}" to give`)
          continue
        }
        const left = p ? inv.add(p, it.item, it.count) : it.count
        if (left > 0 && p?.transform) inv.spawnDrop(it.item, left, p.transform.x, p.transform.y, p.transform.z)
      }
      if (r.bells && api.services.has('economy:wallet')) api.services.get('economy:wallet').add(r.bells)
    }
    const rewardText = (r: Reward | undefined): string =>
      [...(r?.items ?? []).map((it) => `${itemName(it.item)}${it.count > 1 ? ` ×${it.count}` : ''}`), ...(r?.bells ? [t('lh.reward.bells', { n: r.bells.toLocaleString(t('lh.numLocale')) })] : [])].join(', ')

    const questTitle = (q: QuestDef) => t(q.title, { count: q.count })

    // --- the story moving on ----------------------------------------------------------------------------
    const queue = (scene: string | undefined) => {
      if (scene && !story().scenes.includes(scene)) story().scenes.push(scene)
    }
    /** A quest is done: its scene, then — when it closed the chapter — the chapter's end and the next one's start. */
    const finish = (q: QuestDef) => {
      const s = story()
      complete(s, q)
      api.events.emit('lighthouse:quest', { id: q.id })
      api.ui.notify(t('lh.quest.done', { title: questTitle(q) }), { icon: '🗼' })
      chime([72, 76, 79])
      queue(q.scene)
      if (chapterDone(order, q.chapter, s.done)) {
        const ch = chapters.get(q.chapter)
        if (ch) {
          queue(ch.end)
          give(ch.reward)
          if (ch.letter && api.services.has('mail:box')) {
            const gift = ch.letter.gift && items.has(ch.letter.gift.item) ? ch.letter.gift : undefined
            api.services.get('mail:box').send({ from: t(ch.letter.from), text: t(ch.letter.text, { player: api.session.player }), ...(gift ? { gift } : {}) })
          }
          api.events.emit('lighthouse:chapter', { id: ch.id })
          api.ui.notify(t('lh.chapter.done', { title: t(ch.title) }), { icon: '📜' })
          if (ch.opens === 'tower' || ch.opens === 'light') refreshTower()
          if (ch.opens === 'hints') touch()
          const next = activeQuest(order, s)
          if (next && next.chapter !== ch.id) queue(chapters.get(next.chapter)?.start)
        }
      }
      // a find quest already met (pages found earlier) is done at once
      const now = settled(order, s)
      if (now) finish(now as QuestDef)
      touch()
    }
    const track = (kind: string, by = 1, match?: (p: Record<string, unknown>) => boolean) => {
      const q = bump(order, story(), kind, by, match)
      if (q) finish(q as QuestDef)
      else if (activeQuest(order, story())?.track === kind) touch()
    }
    const begin = () => {
      const s = story()
      if (s.started || !order.length) return
      s.started = true
      queue(chapters.get(order[0]!.chapter)?.start)
      spawnFinds()
      touch()
    }

    // --- game events ------------------------------------------------------------------------------------
    const isPlayer = (e: Entity) => !!e.player
    api.events.on('collection:caught', ({ actor, id }) => {
      if (!isPlayer(actor)) return
      const kind = api.services.has('collection:catalog') ? api.services.get('collection:catalog').get(id)?.kind : undefined
      track('catch', 1, (p) => !p.kind || p.kind === kind)
    })
    api.events.on('items:picked', ({ actor, id, count }) => isPlayer(actor) && track('pick', count, (p) => typeof p.tag === 'string' && items.isTagged(id, p.tag)))
    api.events.on('interaction:performed', ({ id, ctx }) => isPlayer(ctx.actor) && track('interact', 1, (p) => Array.isArray(p.ids) && p.ids.includes(id)))
    api.events.on('crafting:crafted', () => track('craft'))
    api.events.on('economy:sold', ({ bells }) => track('sell', bells))
    api.events.on('villagers:gifted', () => track('gift'))
    api.events.on('museum:donated', () => track('donate'))
    api.events.on('ui:opened', ({ id }) => track('open', 1, (p) => p.window === id))
    api.events.on('villagers:talked', ({ id }) => {
      const s = story()
      if (activeQuest(order, s)?.track !== 'talk' || s.talked.includes(id)) return
      s.talked.push(id)
      track('talk')
    })

    // --- places: the lighthouse on the cape, the finds around the island ---------------------------------
    const islandMap = (): IslandMap => {
      const w = api.world
      const water = api.services.has('terrain:water') ? api.services.get('terrain:water') : null
      const cells = (component: 'tree' | 'flower') => {
        const set = new Set<number>()
        for (const e of api.entities.world.with(component, 'transform')) set.add(Math.floor(e.transform.z) * w.sizeX + Math.floor(e.transform.x))
        return set
      }
      const trees = cells('tree')
      const flowers = cells('flower')
      const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < w.sizeX && z < w.sizeZ
      const kind = (x: number, z: number) => (inside(x, z) ? (water?.kindAt(x, z) ?? null) : 'sea')
      return {
        sizeX: w.sizeX,
        sizeZ: w.sizeZ,
        water: kind,
        land: (x, z) => {
          if (!inside(x, z) || kind(x, z)) return null
          const y = w.surfaceY(x, z)
          return y > 0 ? y : null
        },
        sand: (x, z) => inside(x, z) && w.getBlock(x, w.surfaceY(x, z) - 1, z) === 'core:sand',
        tree: (x, z) => trees.has(z * w.sizeX + x),
        flower: (x, z) => flowers.has(z * w.sizeX + x),
      }
    }
    const decor = () => (api.services.has('decor:pieces') ? api.services.get('decor:pieces') : null)
    const freeAt = (x: number, z: number): number | null => {
      const d = decor()
      if (d) return d.freeCell(x, z)
      const y = api.world.surfaceY(x, z)
      return y > 0 && !api.world.blockerAt(x, z) ? y : null
    }
    let finder: PlaceFinder | null = null
    const placeFinder = () => (finder ??= new PlaceFinder(islandMap(), api.world.seed | 0))
    api.events.on('world:generated', () => (finder = null))

    const siteLighthouse = (): Cell | null => {
      for (const p of placeFinder().rank('cape')) {
        const y = freeAt(p.x, p.z)
        if (y === null) continue
        let ok = true
        for (let k = 0; k < 9 && ok; k++) ok = freeAt(p.x - 1 + (k % 3), p.z - 1 + Math.floor(k / 3)) === y
        if (ok) return { x: p.x, y, z: p.z }
      }
      return null
    }
    const siteFinds = (): Record<string, Cell> => {
      const s = state.value.sites
      const wishes = finds.all().filter((f) => !s.finds[f.id])
      const avoid = [{ x: api.world.sizeX / 2, z: api.world.sizeZ / 2 }, ...Object.values(s.finds)]
      if (s.lighthouse) avoid.push(s.lighthouse)
      const got = placeFinder().pick(
        wishes.map((f) => ({ id: f.id, kind: f.kind })),
        { spacing: cfg.spacing, avoid, fits: (x, z) => freeAt(x, z) !== null },
      )
      const out: Record<string, Cell> = {}
      for (const [id, p] of Object.entries(got)) out[id] = { x: p.x, y: freeAt(p.x, p.z) ?? api.world.surfaceY(p.x, p.z), z: p.z }
      return out
    }

    // --- entities ----------------------------------------------------------------------------------------
    const towers = () => [...api.entities.world.with('lighthouse', 'transform')]
    const markers = () => [...api.entities.world.with('storyFind', 'transform')]
    const towerModel = () => (opened('tower') ? 'lighthouse:tower' : 'lighthouse:ruin')
    const spawnTower = () => {
      const c = state.value.sites.lighthouse
      if (!c) return
      api.entities.spawn({
        name: t('lh.name'),
        transform: { x: c.x + 0.5, y: c.y, z: c.z + 0.5, rotY: 0 },
        model: { shape: 'voxel', ref: towerModel(), size: [3, opened('tower') ? 8 : 5, 3], color: '#e4ddd0', anchor: 'bottom' },
        blocker: { w: 3, d: 3, h: 6 },
        blobShadow: { radius: 1.8, opacity: 0.25 },
        lighthouse: {},
      })
    }
    const refreshTower = () => {
      for (const e of towers()) api.entities.despawn(e)
      spawnTower()
    }
    const spawnFinds = () => {
      if (!story().started || !outdoors()) return
      const s = state.value.sites
      if (finds.all().some((f) => !s.finds[f.id])) Object.assign(s.finds, siteFinds())
      const have = new Set(markers().map((e) => e.storyFind!.id))
      for (const f of finds.all()) {
        const c = s.finds[f.id]
        if (!c || have.has(f.id) || story().finds.includes(f.id)) continue
        api.entities.spawn({
          name: t(f.title),
          transform: { x: c.x + 0.5, y: c.y, z: c.z + 0.5, rotY: jitter(c.x, c.z, 3) * Math.PI * 2 },
          model: { shape: 'voxel', ref: 'lighthouse:marker', size: [1, 1, 1], color: '#fff4d8', anchor: 'bottom' },
          blobShadow: { radius: 0.35, opacity: 0.2 },
          storyFind: { id: f.id },
        })
      }
    }
    /** Lay the story out on the island: once the island is the world, after a load or a new island. */
    const layOut = () => {
      if (!outdoors()) return
      const s = state.value.sites
      if (!s.lighthouse) s.lighthouse = siteLighthouse()
      if (!s.lighthouse) api.log.warn('lighthouse: no cape with room for the lighthouse')
      // what the save brought is respawned from the story's state (the model follows the chapter)
      for (const e of [...towers(), ...markers()]) api.entities.despawn(e)
      spawnTower()
      spawnFinds()
      touch()
    }
    api.events.on('session:started', layOut)
    api.events.on('interior:changed', ({ id }) => {
      if (!id && (!towers().length || (story().started && !markers().length && story().finds.length < finds.all().length))) layOut()
    })

    const found = (e: Entity) => {
      const id = e.storyFind?.id
      if (!id) return
      api.entities.despawn(e)
      const s = story()
      if (s.finds.includes(id)) return
      s.finds.push(id)
      const f = finds.get(id)
      api.events.emit('lighthouse:found', { id })
      api.ui.notify(t('lh.find.found', { title: f ? t(f.title) : id }), { icon: '🗺️' })
      chime([67, 72, 76, 79])
      if (e.transform) api.fx.burst('core:sparkle', { x: e.transform.x, y: e.transform.y + 0.6, z: e.transform.z })
      // a whole page: its reward
      const page = f && pages.get(f.page)
      if (page && !s.pages.includes(page.id) && finds.all().every((x) => x.page !== page.id || s.finds.includes(x.id))) {
        s.pages.push(page.id)
        give(page.reward)
        api.ui.notify(t('lh.page.done', { title: t(page.title) }), { icon: '📖' })
      }
      track('find')
      touch()
    }
    api.registry('interactions').register({
      id: 'lighthouse:find',
      entity: 'storyFind',
      priority: 60,
      anim: 'pickup',
      sound: 'ui:open',
      label: () => t('lh.find.label'),
      run: (ctx) => {
        if (!isPlayer(ctx.actor) || !ctx.target) return false
        found(ctx.target)
      },
    })

    /** At the lighthouse: hand over what's asked, or open the atlas, or say what's next. */
    const deliverNeed = (q: QuestDef | null, p: Entity | undefined) => {
      if (!q || q.track !== 'deliver' || !p) return null
      const item = String(q.params?.item ?? '')
      const left = q.count - (story().progress[q.id] ?? 0)
      return { item, left, have: api.services.get('items:inventory').count(p, item) }
    }
    api.registry('interactions').register({
      id: 'lighthouse:talk',
      entity: 'lighthouse',
      priority: 55,
      anim: 'none',
      label: (ctx) => {
        const need = deliverNeed(activeQuest(order, story()) as QuestDef | null, ctx.actor)
        if (need) return t('lh.deliver.label', { item: itemName(need.item), count: need.left })
        return opened('atlas') ? t('lh.atlas') : t('lh.talk.label')
      },
      run: (ctx) => {
        if (!isPlayer(ctx.actor)) return false
        if (!story().started) {
          begin()
          return
        }
        track('visit', 1, (p) => !p.evening || evening())
        const q = activeQuest(order, story()) as QuestDef | null
        const need = deliverNeed(q, ctx.actor)
        if (need && q) {
          const n = Math.min(need.left, need.have)
          if (n <= 0) {
            api.ui.toast(t('lh.deliver.short', { item: itemName(need.item), count: need.left }))
            return
          }
          api.services.get('items:inventory').remove(ctx.actor, need.item, n)
          api.ui.toast(t('lh.deliver.done', { item: itemName(need.item), count: n }))
          track('deliver', n)
          return
        }
        if (opened('atlas')) api.ui.open('lighthouse:atlas')
        else if (q) api.ui.toast(questTitle(q))
      },
    })

    // --- every so often: coming to the lighthouse, starting the story, scenes, sparkles -------------------
    let calm = 0
    let look = 0
    let shine = 0
    let playing = false
    api.systems.add({
      id: 'story',
      phase: 'render',
      run: ({ dt }) => {
        const sc = scenes()
        const busy = api.ui.modalOpen.value || api.ui.cinema.value || !!sc?.current.value || api.hooks.run('daily:wait', false, NO_CTX)
        // Капа begins the story after a little calm on the island (not in automated tests)
        if (!story().started && !api.testing && outdoors() && !busy && order.length) {
          if ((calm += dt) >= cfg.startDelay) begin()
        } else calm = 0
        // the next story scene, when nothing else is going on
        const next = story().scenes[0]
        if (next && !playing && !busy && outdoors()) {
          if (!sc || !api.registry('scenes:scripts').has(next)) story().scenes.shift()
          else {
            playing = true
            void sc
              .play(next, { actions: actionsFor(next) })
              .catch((e) => api.log.warn(`lighthouse scene ${next}:`, e))
              .finally(() => {
                playing = false
                const i = story().scenes.indexOf(next)
                if (i >= 0) story().scenes.splice(i, 1)
                touch()
              })
          }
        }
        if ((look -= dt) > 0 || !outdoors()) return
        look = 0.5
        const p = player()
        const c = state.value.sites.lighthouse
        if (p?.transform && c && Math.hypot(p.transform.x - c.x - 0.5, p.transform.z - c.z - 0.5) <= cfg.near) {
          const q = activeQuest(order, story())
          if (q?.track === 'visit') track('visit', 1, (pp) => !pp.evening || evening())
        }
        // a glint over the finds near the player, so a stake catches the eye
        if ((shine -= 0.5) <= 0 && p?.transform) {
          shine = cfg.sparkle
          for (const e of markers()) {
            const d = Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z)
            if (d < 16) api.fx.burst('core:glint', { x: e.transform.x, y: e.transform.y + 0.9, z: e.transform.z })
          }
        }
      },
    })
    /** What a scene's `run` steps do: remember answers, light the lamp. */
    const actionsFor = (scene: string): Record<string, () => void> => {
      const out: Record<string, () => void> = {}
      for (const step of api.registry('scenes:scripts').get(scene)?.steps ?? []) {
        const run = step.run
        if (!run) continue
        const [what, key, value] = run.split(':')
        if (what === 'choose' && key && value) out[run] = () => ((story().choices[key] = value), touch())
        if (what === 'light')
          out[run] = () => {
            const c = state.value.sites.lighthouse
            if (c) api.fx.burst('core:sparkle', { x: c.x + 0.5, y: c.y + cfg.lampHeight, z: c.z + 0.5 }, { amount: 3, scale: 2 })
            chime([60, 64, 67, 72, 76])
          }
      }
      return out
    }

    // --- the light ---------------------------------------------------------------------------------------
    lightBeam(api, cfg, () => (opened('light') ? state.value.sites.lighthouse : null), evening)

    // --- the atlas, the map, the morning narrator --------------------------------------------------------
    api.ui.window({
      id: 'lighthouse:atlas',
      title: t('lh.atlas'),
      pattern: 'leaves',
      component: () => (
        <Atlas
          api={api}
          cfg={cfg}
          state={state}
          order={() => order}
          chapters={chapters}
          finds={finds}
          pages={pages}
          opened={opened}
          rewardText={rewardText}
          questTitle={questTitle}
        />
      ),
    })
    try {
      api.registry('minimap:marks').register({
        id: 'lighthouse:tower',
        color: '#e46a5c',
        places: () => {
          const c = state.value.sites.lighthouse
          return c ? [{ x: c.x + 0.5, z: c.z + 0.5 }] : []
        },
      })
      api.registry('minimap:marks').register({
        id: 'lighthouse:hints',
        color: '#5a7a9a',
        places: () => (opened('hints') ? hintCircles(state.value, cfg.hintRadius) : []),
      })
    } catch {
      // no map
    }
    try {
      api.registry('daily:sections').register({
        id: 'lighthouse:story',
        order: 12,
        line: () => {
          const q = activeQuest(order, story()) as QuestDef | null
          return q ? { icon: '🗼', text: t('lh.daily', { quest: questTitle(q) }) } : null
        },
      })
    } catch {
      // no morning narrator
    }

    api.commands.register({
      name: 'lighthouse',
      description: 'Маяк: lighthouse · start · next (выполнить задание) · chapter (всю главу) · find [all] · go (к маяку) · reset',
      usage: '[start | next | chapter | find [all] | go | reset]',
      run: ([what, arg]) => {
        const s = story()
        if (what === 'start') begin()
        if (what === 'next' || what === 'chapter') {
          const ch = activeQuest(order, s)?.chapter
          do {
            const q = activeQuest(order, s) as QuestDef | null
            if (!q) break
            if (q.track === 'find') for (const e of markers().slice(0, Math.max(0, q.count - s.finds.length))) found(e)
            else finish(q)
          } while (what === 'chapter' && activeQuest(order, s)?.chapter === ch)
        }
        if (what === 'find') for (const e of markers().slice(0, arg === 'all' ? undefined : 1)) found(e)
        if (what === 'go') {
          const c = state.value.sites.lighthouse
          const p = player()
          if (!c || !p?.transform) throw new Error('no lighthouse')
          p.transform.x = c.x + 0.5
          p.transform.z = c.z + 2.5
          p.transform.y = api.world.surfaceY(c.x, c.z + 2)
        }
        if (what === 'reset') {
          state.value = { story: loadStory(null), sites: state.value.sites }
          layOut()
        }
        const q = activeQuest(order, story()) as QuestDef | null
        return [
          `${s.started ? currentChapter(order, s) : 'not started'} · done ${s.done.length}/${order.length} · finds ${s.finds.length}/${finds.all().length}`,
          q ? `now: ${questTitle(q)}` : '',
          `lighthouse at ${JSON.stringify(state.value.sites.lighthouse)}`,
        ]
          .filter(Boolean)
          .join('\n')
      },
    })
  },
})

/** The `daily:wait` hook's (empty) context, asked every frame: made once. */
const NO_CTX = {}

/** Where the pages not yet found lie, roughly: a circle around each, not centred on it. */
export function hintCircles(saved: Saved, radius: number): Array<{ x: number; z: number; ring: number }> {
  const out: Array<{ x: number; z: number; ring: number }> = []
  for (const [id, c] of Object.entries(saved.sites.finds)) {
    if (saved.story.finds.includes(id)) continue
    const a = jitter(c.x, c.z, 11) * Math.PI * 2
    const r = jitter(c.z, c.x, 13) * radius * 0.6
    out.push({ x: c.x + 0.5 + Math.cos(a) * r, z: c.z + 0.5 + Math.sin(a) * r, ring: radius })
  }
  return out
}

/** Two beams turning over the sea from the lamp at night, and the lamp's glow; nothing until it's lit. */
function lightBeam(api: PluginApi, cfg: Cfg, where: () => Cell | null, night: () => boolean): void {
  const THREE = api.render.three
  let group: InstanceType<typeof THREE.Group> | null = null
  const mats: Array<InstanceType<typeof THREE.MeshBasicMaterial>> = []
  let fade = 0
  let angle = 0
  const build = () => {
    group = new THREE.Group()
    group.name = 'lighthouse:light'
    const beam = (rot: number) => {
      const geo = new THREE.ConeGeometry(2.4, cfg.beamLength, 24, 1, true)
      geo.translate(0, -cfg.beamLength / 2, 0)
      geo.rotateZ(Math.PI / 2 + rot)
      // brightest at the lamp, gone at the far end (additive: darker is fainter)
      const pos = geo.getAttribute('position')
      const col = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const k = (1 - Math.min(1, Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i)) / cfg.beamLength)) ** 1.6
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
      const mat = api.render.stylize(
        new THREE.MeshBasicMaterial({
          color: '#fff2c0',
          vertexColors: true,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      )
      mats.push(mat)
      group!.add(new THREE.Mesh(geo, mat))
    }
    beam(0)
    beam(Math.PI)
    const lampMat = api.render.stylize(new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0 }))
    lampMat.toneMapped = false
    mats.push(lampMat)
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), lampMat))
    api.render.add(group)
  }
  api.systems.add({
    id: 'light',
    phase: 'render',
    outdoors: true,
    run: ({ dt }) => {
      const c = where()
      const want = c && night() ? 1 : 0
      fade += (want - fade) * Math.min(1, dt * 1.5)
      if (!c || fade < 0.005) {
        if (group) group.visible = false
        return
      }
      if (!group) build()
      group!.visible = true
      group!.position.set(c.x + 0.5, c.y + cfg.lampHeight, c.z + 0.5)
      angle = (angle + dt * cfg.beamSpeed) % (Math.PI * 2)
      group!.rotation.y = angle
      for (let i = 0; i < mats.length; i++) mats[i]!.opacity = i === mats.length - 1 ? fade : fade * cfg.beamOpacity
    },
  })
}
