/**
 * Neighbours' stories (stage 33): eight villagers have something on their mind. Each story is three
 * chapters — a talk with a choice, one thing to do, a talk that closes it and a letter — with a place
 * of their own on the island after the first and one of two good endings, decided by what was done in
 * the last. The next chapter is open at once; nothing waits for a date, a season or a lucky roll,
 * wrong words cost a little friendship and never a story, and a skipped scene can be seen again in
 * the journal.
 *
 * Stage 37 adds stories of two (`stories:crossovers`: one chapter, open once both arcs are over,
 * whatever their endings), recipes for a thing a neighbour needs (`stories:exchanges`; the day's lucky
 * roll of a conversation may tell the same recipe for nothing), and stories by letter: when whoever
 * tells a story has moved away, its talks are read and answered from the journal.
 *
 * Content is data (content/stories): arcs and chapters; their talks are compiled into scenes
 * (script.ts). The state and its rules are pure (story.ts). Villagers join in through
 * `villagers:bond` and the `villagers:*` hooks, so neither knows the other's insides.
 */
import { definePlugin, type Entity, formatNumber, islandMap, PLACE_KINDS, PlaceFinder, signal, type Signal, t, z } from '@sdk'
import { isArc, type ArcDef, type Cell, type ChapterDef, type CrossDef, type CrossTale, type ExchangeDef, type Reward, type Saved, type Tale } from './defs'
import { Journal } from './journal'
import { closingId, exchangeId, exchangeScenes, openingId, scenesOf } from './script'
import {
  advance,
  anyWayDone,
  begin,
  close,
  freshArc,
  loadArc,
  progressOf,
  talkedWith,
  waysDone,
  type ArcState,
  type Circumstances,
  type Ending,
  type Fit,
  type Way,
} from './story'
import './strings'

export type { ArcDef, ChapterDef, CrossDef, ExchangeDef } from './defs'

declare module '@sdk' {
  interface Registries {
    'stories:arcs': ArcDef
    'stories:chapters': ChapterDef
    'stories:crossovers': CrossDef
    'stories:exchanges': ExchangeDef
  }
  interface Services {
    /** Stories whose tellers are away: they go on by letter, from the journal (the museum's keeper opens it too). */
    'stories:archive': { waiting(): number; open(): void; /** The stories told to the end (arc ids). */ ended(): string[] }
  }
  interface Components {
    storySpot?: { arc: string }
  }
  interface GameEvents {
    /** A chapter / a whole story is over. */
    'stories:chapter': { arc: string; chapter: string }
    'stories:finished': { arc: string; ending: Ending }
    /** A recipe was given for the thing they needed. */
    'stories:exchanged': { id: string; villager: string; recipe: string }
  }
}

const Config = z.object({
  /** Blocks from a place that count as having come to it. */
  near: z.number().min(1).max(10).default(3).meta({ step: 0.1 }),
  /** Places keep at least this far from each other and from the island's middle (blocks). */
  spacing: z.number().min(0).max(40).default(9).meta({ step: 1 }),
  /** From this many hearts a closing talk has a word more. */
  friendHearts: z.number().int().min(0).max(5).default(3).meta({ label: 'friend from (hearts)', step: 1 }),
  /** Finishing a story asks the next one who has one to move in. */
  inviteNext: z.boolean().default(true).meta({ label: 'invite the next' }),
  /** Seconds between glints over a place one is looking for. */
  glint: z.number().min(0.5).max(10).default(2).meta({ step: 0.1 }),
  /** Seconds between looks at whether one has come to a place. */
  checkEvery: z.number().min(0.1).max(2).default(0.5).meta({ label: 'check every (s)', step: 0.1 }),
  /** A place glints when one is closer than this (blocks). */
  glintFrom: z.number().min(1).max(64).default(16).meta({ label: 'glint from', step: 1 }),
  /** Seconds the map keeps who has a story to tell before it looks again (what one carries may change it). */
  peopleEvery: z.number().min(0.1).max(5).default(0.5).meta({ label: 'map people every (s)', step: 0.1 }),
})

const RewardSchema = z.object({
  items: z.array(z.object({ item: z.string(), count: z.number().int().min(1).default(1) })).optional(),
  bells: z.number().int().min(0).optional(),
  recipe: z.string().optional(),
})
const PieceRef = z.object({ piece: z.string(), variant: z.string() })
const EndingSchema = z.object({ title: z.string(), text: z.string(), variant: z.string(), look: z.string() })
const BeatSchema = z.union([
  z.string(),
  z.object({ me: z.string() }),
  z.object({ other: z.string() }),
  z.object({ emote: z.string() }),
  z.object({ act: z.string() }),
])
const FitSchema = z.enum(['good', 'neutral', 'bad'])

export default definePlugin({
  id: 'stories',
  version: '0.1.0',
  description: 'Истории соседей: главы, выбор, дела, личные места и две развязки',
  dependsOn: ['items', 'villagers', 'scenes'],
  optionalDependsOn: ['decor', 'crafting', 'economy', 'mail', 'terrain', 'minimap', 'daily', 'phone', 'events'],

  setup(api) {
    const cfg = api.config.define(Config)
    const arcs = api.createRegistry<ArcDef>(
      'stories:arcs',
      z.looseObject({
        id: z.string(),
        villager: z.string(),
        order: z.number(),
        title: z.string(),
        about: z.string(),
        place: z.object({
          kind: z.enum(PLACE_KINDS),
          name: z.string(),
          look: z.string(),
          big: PieceRef,
          small: PieceRef,
          hours: z.tuple([z.number(), z.number()]),
        }),
        keepsake: z.string(),
        recipe: z.string(),
        endings: z.object({ a: EndingSchema, b: EndingSchema }),
      }),
    )
    const chapterShape = {
      id: z.string(),
      title: z.string(),
      opening: z.object({
        lines: z.array(BeatSchema),
        ask: z.string(),
        answers: z.array(z.object({ text: z.string(), fit: FitSchema, reply: z.string() })).length(3),
        after: z.array(BeatSchema),
      }),
      task: z.object({
        title: z.string(),
        ways: z
          .array(
            z.object({
              do: z.enum(['bring', 'visit', 'act', 'talk']),
              item: z.string().optional(),
              place: z.string().optional(),
              ids: z.array(z.string()).optional(),
              deed: z.string().optional(),
              params: z.record(z.string(), z.unknown()).optional(),
              count: z.number().int().min(1).default(1),
              minHearts: z.number().int().min(0).max(5).optional(),
              ending: z.enum(['a', 'b']).optional(),
              label: z.string(),
              hand: z.string(),
              hint: z.string().optional(),
            }),
          )
          .min(1),
      }),
      closing: z.object({
        lines: z.array(BeatSchema),
        byEnding: z.object({ a: z.array(BeatSchema).optional(), b: z.array(BeatSchema).optional() }).optional(),
        friend: z.string().optional(),
      }),
      letter: z.string(),
      reward: RewardSchema,
    }
    const chapters = api.createRegistry<ChapterDef>('stories:chapters', z.looseObject({ ...chapterShape, arc: z.string(), order: z.number() }))
    const crossovers = api.createRegistry<CrossDef>(
      'stories:crossovers',
      z.looseObject({
        id: z.string(),
        host: z.string(),
        guest: z.string(),
        needs: z.array(z.string()).min(1),
        order: z.number(),
        title: z.string(),
        about: z.string(),
        hours: z.tuple([z.number(), z.number()]),
        chapter: z.object(chapterShape),
      }),
    )
    const exchanges = api.createRegistry<ExchangeDef>(
      'stories:exchanges',
      z.looseObject({
        id: z.string(),
        villager: z.string(),
        recipe: z.string(),
        wants: z.string(),
        count: z.number().int().min(1).default(1),
        after: z.number().int().min(0).default(2),
        offer: z.string(),
        need: z.string(),
        thanks: z.string(),
      }),
    )
    api.components.define('storySpot', z.object({ arc: z.string() }))
    api.placement.mark('storySpot', 'building')

    const bond = () => api.services.get('villagers:bond')
    const items = api.registry('items')
    const scripts = api.registry('scenes:scripts')

    // --- what there is to tell (kept sorted: asked for every tick) -----------------------------------------
    /** Every story: the neighbours' own first, then the stories of two. */
    let order: Tale[] = []
    let own: ArcDef[] = []
    let crosses: CrossTale[] = []
    const byVillager = new Map<string, ArcDef>()
    /** Stories a neighbour has a part in: their own and those of two. */
    const partIn = new Map<string, Tale[]>()
    const tradesOf = new Map<string, ExchangeDef[]>()
    const ofArc = new Map<string, ChapterDef[]>()
    const index = () => {
      own = [...arcs.all()].sort((a, b) => a.order - b.order)
      const twos = [...crossovers.all()].sort((a, b) => a.order - b.order)
      crosses = twos.map(({ id, host, guest, needs, order: n, title, about, hours }) => ({ id, villager: host, guest, needs, order: n, title, about, hours }))
      order = [...own, ...crosses]
      byVillager.clear()
      partIn.clear()
      tradesOf.clear()
      ofArc.clear()
      const part = (id: string, tale: Tale) => void partIn.set(id, [...(partIn.get(id) ?? []), tale])
      for (const a of own) {
        byVillager.set(a.villager, a)
        part(a.villager, a)
        ofArc.set(
          a.id,
          chapters
            .all()
            .filter((c) => c.arc === a.id)
            .sort((x, y) => x.order - y.order),
        )
      }
      twos.forEach((x, i) => {
        part(x.host, crosses[i]!)
        part(x.guest, crosses[i]!)
        ofArc.set(x.id, [{ ...x.chapter, arc: x.id, order: 1 }])
      })
      for (const x of exchanges.all()) tradesOf.set(x.villager, [...(tradesOf.get(x.villager) ?? []), x])
    }
    arcs.onChange(index)
    chapters.onChange(index)
    crossovers.onChange(index)
    exchanges.onChange(index)
    const chaptersOf = (a: Tale) => ofArc.get(a.id) ?? []
    /** Chapters' talks join the scenes once there are voices to say them with. */
    const compile = () => {
      index()
      for (const a of order) {
        const def = bond().def(a.villager)
        if (!def) {
          api.log.warn(`story ${a.id}: nobody called "${a.villager}"`)
          continue
        }
        const guest = isArc(a) ? undefined : bond().def(a.guest)
        if (!isArc(a) && !guest) {
          api.log.warn(`story ${a.id}: nobody called "${a.guest}"`)
          continue
        }
        const second = guest && !isArc(a) ? { name: guest.name, ...bond().voice(a.guest) } : undefined
        for (const ch of chaptersOf(a))
          for (const s of scenesOf(ch, { name: def.name, ...bond().voice(a.villager) }, second)) if (!scripts.has(s.id)) scripts.register(s)
      }
      for (const x of exchanges.all()) {
        const def = bond().def(x.villager)
        if (def) for (const s of exchangeScenes(x, { name: def.name, ...bond().voice(x.villager) })) if (!scripts.has(s.id)) scripts.register(s)
      }
    }
    api.events.on('content:loaded', compile)
    compile()

    // --- state ---------------------------------------------------------------------------------------------
    const fresh = (): Saved => ({ arcs: {}, spots: {}, goals: {} })
    const state: Signal<Saved> = signal(fresh())
    const touch = () => (state.value = { ...state.value })
    api.save.register<Saved>({
      version: 1,
      save: () => state.value,
      load: (d) => {
        const out = fresh()
        for (const a of order) if (d?.arcs?.[a.id]) out.arcs[a.id] = loadArc(d.arcs[a.id], chaptersOf(a).length)
        Object.assign(out.spots, d?.spots)
        Object.assign(out.goals, d?.goals)
        state.value = out
      },
    })
    const FRESH: Readonly<ArcState> = Object.freeze(freshArc())
    /** To look at (never to change). */
    const peek = (a: Tale): Readonly<ArcState> => state.value.arcs[a.id] ?? FRESH
    const mine = (a: Tale): ArcState => (state.value.arcs[a.id] ??= freshArc())
    const over = (a: Tale) => peek(a).done >= chaptersOf(a).length
    /** A story of two waits for both their own to be over (however they ended). */
    const open2 = (a: Tale) => {
      if (isArc(a)) return true
      for (let i = 0; i < a.needs.length; i++) {
        const need = arcs.get(a.needs[i]!)
        if (!need || !over(need)) return false
      }
      return true
    }
    /** The chapter there is to tell or to do now (null: over, or not open yet). */
    const current = (a: Tale): ChapterDef | null => (open2(a) ? (chaptersOf(a)[peek(a).done] ?? null) : null)
    /** Is anyone who tells it on the island? (If not, it goes on by letter.) */
    const here = (a: Tale) => !!bond().get(a.villager) || (!isArc(a) && !!bond().get(a.guest))

    // --- helpers -------------------------------------------------------------------------------------------
    const player = (): Entity | undefined => api.entities.player()
    const outdoors = () => api.interiors.current === null
    const rawName = (a: Tale) => bond().def(a.villager)?.name ?? a.villager
    const nameOf = (a: Tale) => t(rawName(a))
    const inventory = () => api.services.get('items:inventory')
    const isOf = (what: string, id: string) => (what.startsWith('#') ? items.isTagged(id, what) : what === id)
    const have = (what: string): number => {
      const p = player()
      if (!p) return 0
      const slots = inventory().of(p)?.slots
      if (!slots) return 0
      let n = 0
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i]
        if (s && isOf(what, s.id)) n += s.count
      }
      return n
    }
    const take = (what: string, count: number) => {
      const p = player()
      if (!p) return
      for (const id of new Set((inventory().of(p)?.slots ?? []).flatMap((s) => (s && isOf(what, s.id) ? [s.id] : [])))) {
        if (count <= 0) return
        count -= inventory().remove(p, id, count)
      }
    }
    const circumstances = (a: Tale): Circumstances => ({
      hearts: bond().get(a.villager)?.hearts ?? 0,
      have,
      neighbours: bond()
        .ids()
        .filter((id) => id !== a.villager && (isArc(a) || id !== a.guest)).length,
      reachable: (place) =>
        place === 'spot' ? !!state.value.spots[a.id] : Object.keys(state.value.goals[a.id] ?? {}).some((i) => current(a)?.task.ways[+i]?.place === place),
    })
    const done = (a: Tale): number[] => {
      const ch = current(a)
      return ch ? waysDone(peek(a) as ArcState, ch.task.ways, circumstances(a)) : []
    }
    /** `circumstances` for the per-frame check, reused: what it is about is `liveArc`. */
    let liveArc: Tale | null = null
    const live: Circumstances = {
      hearts: 0,
      have,
      get neighbours() {
        const a = liveArc!
        const guest = isArc(a) ? '' : a.guest
        const ids = bond().ids()
        let n = 0
        for (let i = 0; i < ids.length; i++) if (ids[i] !== a.villager && ids[i] !== guest) n++
        return n
      },
      reachable: (place) => {
        const a = liveArc!
        if (place === 'spot') return !!state.value.spots[a.id]
        const goals = state.value.goals[a.id]
        if (goals) for (const i in goals) if (current(a)?.task.ways[+i]?.place === place) return true
        return false
      },
    }
    /** Is any way of the chapter done? (`done(a).length > 0` without making anything.) */
    const anyDone = (a: Tale): boolean => {
      const ch = current(a)
      if (!ch) return false
      liveArc = a
      live.hearts = bond().get(a.villager)?.hearts ?? 0
      const yes = anyWayDone(peek(a) as ArcState, ch.task.ways, live)
      liveArc = null
      return yes
    }
    const chime = (notes: number[]) =>
      notes.forEach((m, i) => api.audio.note({ wave: 'triangle', freq: 440 * 2 ** ((m - 69) / 12), duration: 0.2, gain: 0.08, at: i * 0.1, bus: 'sfx' }))

    const recipeName = (id: string) => {
      const r = api.services.find('crafting:book') ? api.findRegistry('crafting:recipes')?.get(id) : undefined
      if (!r) return id
      return t((r.piece ? api.findRegistry('decor:pieces')?.get(r.piece)?.name : items.get(r.item ?? '')?.name) ?? id)
    }
    /** Everything a chapter gives; the last one gives the big piece as it stands in their place now, and the keepsake. */
    const rewardOf = (a: Tale, ch: ChapterDef, ending?: Ending): Reward => {
      if (!isArc(a) || ch !== chaptersOf(a)[chaptersOf(a).length - 1]) return ch.reward
      const last = [{ item: a.keepsake, count: 1 }]
      if (ending) last.push({ item: `${a.place.big.piece}_${a.endings[ending].variant}`, count: 1 })
      return { ...ch.reward, items: [...(ch.reward.items ?? []), ...last] }
    }
    const rewardText = (r: Reward): string =>
      [
        ...(r.items ?? []).map((it) => `${t(items.get(it.item)?.name ?? it.item)}${it.count > 1 ? ` ×${it.count}` : ''}`),
        ...(r.recipe ? [t('st.recipe', { name: recipeName(r.recipe) })] : []),
        ...(r.bells ? [`${formatNumber(r.bells)} 🪙`] : []),
      ].join(', ')
    const give = (r: Reward) => {
      const p = player()
      for (const it of r.items ?? []) {
        if (!items.has(it.item)) {
          api.log.warn(`stories: no item "${it.item}" to give`)
          continue
        }
        // pockets full: it lies at the player's feet
        const left = p ? inventory().add(p, it.item, it.count) : it.count
        if (left > 0 && p?.transform) inventory().spawnDrop(it.item, left, p.transform.x, p.transform.y, p.transform.z)
      }
      if (r.bells) api.services.find('economy:wallet')?.add(r.bells)
      if (r.recipe && api.services.find('crafting:book')?.learn(r.recipe)) api.ui.notify(t('st.recipe_new', { name: recipeName(r.recipe) }), { icon: '📜' })
    }

    // --- places: where a story sends one, and the neighbours' own ------------------------------------------
    const GROUND = ['#core:ground']
    let finder: PlaceFinder | null = null
    const placeFinder = () => {
      if (finder) return finder
      const water = api.services.find('terrain:water') ?? null
      const spots = (c: 'tree' | 'flower') => [...api.entities.query(c, 'transform')].map((e) => e.transform)
      const blocks = api.registry('blocks')
      const map = islandMap(api.world, water && ((x, z) => water.kindAt(x, z)), { trees: spots('tree'), flowers: spots('flower') }, (b) =>
        blocks.isTagged(b, '#core:beach'),
      )
      return (finder = new PlaceFinder(map, api.world.seed | 0, 1 + api.engineConfig.placement.edge))
    }
    // the island changes under our hands: looked at anew for each search
    const look = () => ((finder = null), placeFinder())
    const apart = (x: number, z: number) => {
      const mid = Math.hypot(api.world.sizeX / 2 - x, api.world.sizeZ / 2 - z)
      return mid >= cfg.spacing && Object.values(state.value.spots).every((s) => Math.hypot(s.x - x, s.z - z) >= cfg.spacing)
    }
    // A missing landmark must not grant a finale. Keep its substitute outside the
    // other marker's trigger radius, even on an island without trees or water.
    const goalAt = (map: PlaceFinder, kind: (typeof PLACE_KINDS)[number], goals: Saved['goals'][string]) => {
      const spec = { ground: GROUND, anywhere: true }
      const taken = Object.values(goals)
      const find = (target: (typeof PLACE_KINDS)[number]) => {
        const all = map.rank(target)
        return api.placement.relax((fits) => {
          const p = all.find((c) => taken.every((g) => Math.hypot(g.x - c.x, g.z - c.z) > 2 * cfg.near) && fits(c.x, c.z, spec) !== null)
          return p ? { x: p.x, z: p.z } : null
        })
      }
      const exact = find(kind)
      if (exact) return exact
      const other = kind !== 'far' && find('far')
      return other ? { ...other, fallback: true } : null
    }
    const spec = { w: 2, d: 1, front: 1, ground: GROUND }
    /** Room for a neighbour's place: of its kind, else anywhere quiet; null — nowhere, and the story does without. */
    const siteSpot = (a: ArcDef): Cell | null => {
      const f = look()
      const all = [...f.rank(a.place.kind), ...f.rank('far')]
      const cell = api.placement.relax<Cell>((fits) => {
        for (const p of all) {
          if (!apart(p.x, p.z)) continue
          const y = fits(p.x, p.z, spec)
          if (y !== null) return { x: p.x, y, z: p.z }
        }
        return null
      })
      if (cell) api.placement.clear({ x: cell.x, z: cell.z }, spec)
      return cell
    }
    const spotEntities = () => [...api.entities.query('storySpot', 'transform')]
    const spawnSpot = (a: ArcDef) => {
      const c = state.value.spots[a.id]
      const pieces = api.services.find('decor:pieces')
      if (!c || !pieces) return
      const ending = peek(a).ending
      const big = ending ? { ...a.place.big, variant: a.endings[ending].variant } : a.place.big
      ;[big, a.place.small].forEach((ref, i) => {
        const piece = pieces.get(ref.piece)
        if (!piece) return
        api.entities.spawn({
          name: a.place.name,
          transform: { x: c.x + 0.5 + i, y: c.y, z: c.z + 0.5, rotY: 0 },
          model: {
            shape: 'voxel',
            ref: piece.model,
            size: [1, 1, 1],
            color: '#e4ddd0',
            anchor: 'bottom',
            palette: piece.variants.find((v) => v.id === ref.variant)?.palette,
          },
          blocker: { w: 1, d: 1, h: 1 },
          blobShadow: { radius: 0.5, opacity: 0.22 },
          storySpot: { arc: a.id },
        })
      })
    }
    const refreshSpots = () => {
      for (const e of spotEntities()) api.entities.despawn(e)
      for (const a of own) spawnSpot(a)
    }
    /** The places as the story has them: after a load, and for stories that had no room before. */
    const layOut = () => {
      if (!outdoors()) return
      for (const a of own) {
        if (peek(a).done < 1 || state.value.spots[a.id]) continue
        const c = siteSpot(a)
        if (c) state.value.spots[a.id] = c
      }
      refreshSpots()
      touch()
    }
    // Append new routes to chapters already in progress without moving saved destinations.
    const ensureGoals = (a: Tale, ch: ChapterDef) => {
      const goals = state.value.goals[a.id] ?? {}
      let map: PlaceFinder | undefined
      ch.task.ways.forEach((w, i) => {
        if (goals[i] || w.do !== 'visit' || !w.place) return
        const spot = state.value.spots[a.id]
        const c = w.place === 'spot' ? spot && { x: spot.x, z: spot.z + 1 } : goalAt((map ??= look()), w.place as (typeof PLACE_KINDS)[number], goals)
        if (c) goals[i] = c
      })
      state.value.goals[a.id] = goals
    }
    api.events.on('world:generated', () => (finder = null))
    api.events.on('session:started', () => {
      if (!api.save.hasData) state.value = fresh()
      layOut()
      for (const a of order) {
        const ch = current(a)
        if (ch && peek(a).started) ensureGoals(a, ch)
      }
    })
    api.events.on('interior:changed', ({ id }) => {
      if (!id && !spotEntities().length && Object.keys(state.value.spots).length) layOut()
    })
    api.registry('interactions').register({
      id: 'stories:spot',
      entity: 'storySpot',
      priority: 40,
      anim: 'none',
      label: () => t('st.look'),
      run: (ctx) => {
        const a = arcs.get(ctx.target?.storySpot?.arc ?? '')
        if (!a) return false
        const { ending } = peek(a)
        api.ui.toast(`${t(a.place.name)}. ${t(ending ? a.endings[ending].look : a.place.look)}`)
      },
    })

    // --- the talks -----------------------------------------------------------------------------------------
    const scenes = () => api.services.get('scenes:play')
    let playing = false
    /** Play a talk with them; resolves to how the question was answered (a skipped one: neither here nor there). */
    const talk = async (a: Tale, scene: string, friend = ''): Promise<Fit> => {
      let fit: Fit = 'neutral'
      const npc = bond().body(a.villager)
      const second = isArc(a) ? undefined : bond().body(a.guest)
      // whoever is away is read as a letter: the scene plays without them
      const actors: Record<string, Entity> = {}
      if (npc) actors.who = npc
      if (second) actors.other = second
      playing = true
      bond().hold(a.villager, true)
      if (!isArc(a)) bond().hold(a.guest, true)
      try {
        await scenes().play(scene, {
          actors,
          vars: { friend },
          actions: { 'fit:good': () => void (fit = 'good'), 'fit:neutral': () => void (fit = 'neutral'), 'fit:bad': () => void (fit = 'bad') },
        })
      } finally {
        bond().hold(a.villager, false)
        if (!isArc(a)) bond().hold(a.guest, false)
        playing = false
      }
      return fit
    }
    const friendLine = (a: Tale, ch: ChapterDef) => ((bond().get(a.villager)?.hearts ?? 0) >= cfg.friendHearts ? t(ch.closing.friend ?? '') : '')

    /** Stories that go on by letter: there is a chapter to hear or to answer, and nobody on the island to tell it. */
    // (a neighbour's own story that has not begun waits for them to move in)
    const byLetter = (a: Tale) => !!current(a) && !here(a) && (!isArc(a) || peek(a).done > 0 || peek(a).started)
    const waiting = () => {
      let n = 0
      for (let i = 0; i < order.length; i++) if (byLetter(order[i]!)) n++
      return n
    }
    /** Whoever is away writes once for each chapter that waits: it can be read and answered from the journal. */
    const nudge = () => {
      if (!api.services.find('mail:box')) return
      for (const a of order) {
        const ch = byLetter(a) && !peek(a).started ? current(a) : null
        if (!ch || !api.time.claim(`stories:away:${ch.id}`)) continue
        api.services.find('mail:box')?.send({
          from: rawName(a),
          fromId: a.villager,
          text: t('st.away_letter', { player: api.session.player || t('st.neighbour'), title: t(ch.title), name: nameOf(a) }),
        })
      }
    }
    api.events.on('time:day', nudge)
    api.events.on('villagers:movedOut', nudge)
    api.services.provide('stories:archive', {
      waiting,
      ended: () => order.filter((x) => !!peek(x).ending).map((x) => x.id),
      open: () => {
        const a = order.find(byLetter)
        if (a) picked.value = a.id
        api.ui.open('stories:journal')
      },
    })

    /** The chapter's first talk: their trouble, the choice, what there is to do. */
    const open = async (a: Tale) => {
      const ch = current(a)
      if (!ch || playing || peek(a).started) return
      const fit = await talk(a, openingId(ch.id))
      if (current(a) !== ch || peek(a).started) return
      start(a, ch, fit)
    }
    const start = (a: Tale, ch: ChapterDef, fit: Fit) => {
      const counted = begin(mine(a), ch.id, fit)
      if (counted) {
        bond().respond(a.villager, counted)
        if (!isArc(a)) bond().respond(a.guest, counted)
      }
      ensureGoals(a, ch)
      api.ui.notify(t('st.task_new', { name: nameOf(a), task: t(ch.task.title) }), { icon: '📖' })
      touch()
      void api.save.saveNow()
    }

    /** The chapter is over, by this way: kept and paid for first, then talked about. */
    const finish = async (a: Tale, way: number) => {
      const list = chaptersOf(a)
      const ch = current(a)
      const w = ch?.task.ways[way]
      if (!ch || !w || playing || !done(a).includes(way)) return
      if (w.do === 'bring') take(w.item ?? '', w.count)
      const friend = friendLine(a, ch)
      const closed = close(mine(a), list.length, w)
      // a story of two has no endings: it is simply over
      const ending = isArc(a) ? closed : null
      delete state.value.goals[a.id]
      if (api.time.claim(`stories:${ch.id}`)) give(rewardOf(a, ch, ending ?? undefined))
      if (api.services.find('mail:box'))
        api.services
          .find('mail:box')
          ?.send({ from: rawName(a), fromId: a.villager, text: ch.letter.replaceAll('{player}', () => api.session.player || 'сосед') })
      api.events.emit('stories:chapter', { arc: a.id, chapter: ch.id })
      if (ending) api.events.emit('stories:finished', { arc: a.id, ending })
      nudge()
      layOut()
      void api.save.saveNow()
      chime(ending ? [67, 71, 74, 79, 83] : [72, 76, 79])
      await talk(a, closingId(ch.id, ending ?? undefined), friend)
      api.ui.notify(t(closed ? 'st.arc_done' : 'st.chapter_done', { title: t(closed ? a.title : ch.title) }), { icon: '📖' })
      if (ending && cfg.inviteNext) {
        const next = own.find((x) => !over(x) && !bond().get(x.villager))
        if (next) bond().invite(next.villager)
      }
      touch()
    }

    // --- in an ordinary conversation, and through the day ----------------------------------------------------
    const arcOf = (id: string) => byVillager.get(id)
    const then = (f: () => void) => () => {
      api.ui.close()
      f()
    }
    /** What a story adds to a talk with one of its tellers: the chapter to begin, a reminder, or what is done. */
    const choicesOf = (a: Tale): Array<[string, () => void]> => {
      const ch = current(a)
      if (!ch) return []
      if (!peek(a).started) return [[`📖 ${t(ch.title)}`, then(() => void open(a))]]
      // A completed visit takes precedence over spending supplies for the same ending.
      const ready = done(a).filter((i, _, all) => {
        const w = ch.task.ways[i]!
        return w.do !== 'bring' || !w.ending || !all.some((j) => ch.task.ways[j]!.do === 'visit' && ch.task.ways[j]!.ending === w.ending)
      })
      if (!ready.length) return [[`📖 ${t('st.reminder')}`, then(() => journal(a))]]
      return ready.map((i): [string, () => void] => [`📖 ${t(ch.task.ways[i]!.hand)}`, then(() => void finish(a, i))])
    }
    // --- a recipe for a thing they need (and, for nothing, by the day's lucky roll) --------------------------
    const book = () => api.services.find('crafting:book') ?? null
    /** Their recipes not told yet, from the chapter that opens them on. */
    const toTell = (id: string): ExchangeDef[] => {
      const b = book()
      const a = arcOf(id)
      return b ? (tradesOf.get(id) ?? []).filter((x) => !b.knows(x.recipe) && (a ? peek(a).done : 0) >= x.after) : []
    }
    const tell = (x: ExchangeDef) => {
      if (!book()?.learn(x.recipe)) return false
      api.ui.notify(t('st.recipe_new', { name: recipeName(x.recipe) }), { icon: '📜' })
      api.events.emit('stories:exchanged', { id: x.id, villager: x.villager, recipe: x.recipe })
      void api.save.saveNow()
      return true
    }
    const say = async (id: string, scene: string) => {
      const npc = bond().body(id)
      playing = true
      bond().hold(id, true)
      try {
        await scenes().play(scene, { actors: npc ? { who: npc } : {} })
      } finally {
        bond().hold(id, false)
        playing = false
      }
    }
    const exchange = (x: ExchangeDef) => {
      if (playing) return
      if (have(x.wants) < x.count) return void say(x.villager, exchangeId(x.id, false))
      take(x.wants, x.count)
      if (tell(x)) void say(x.villager, exchangeId(x.id, true))
    }
    api.hooks.tap('villagers:recipe', (told, { id }) => {
      if (told) return told
      const x = toTell(id)[0]
      return x && tell(x) ? recipeName(x.recipe) : null
    })
    api.hooks.tap('villagers:choices', (list, { id }) => {
      const tales = partIn.get(id)
      const trades = toTell(id)
      if (!tales && !trades.length) return list
      const out = [...list]
      for (const a of tales ?? []) out.push(...choicesOf(a))
      for (const x of trades) out.push([`🔁 ${t(x.offer)}${have(x.wants) >= x.count ? ' ✓' : ''}`, then(() => exchange(x))])
      return out
    })
    // someone with a story to tell comes first, stays till it's told, and gets up for a knock at night
    api.hooks.tap('villagers:first', (list) => [...list, ...own.filter((a) => !over(a)).map((a) => a.villager)])
    api.hooks.tap('villagers:mayLeave', (may, { id }) => {
      const a = arcOf(id)
      return may && (!a || over(a))
    })
    api.hooks.tap('villagers:mayWake', (may, { id }) => {
      const a = arcOf(id)
      return may || (!!a && !over(a))
    })
    /** Is a festival on today? (Those who had a story together are there together.) */
    const festive = () => api.services.find('events:now')?.phase() === 'on'
    api.hooks.tap('villagers:flags', (flags, { id }) => {
      const a = arcOf(id)
      const s = a && peek(a)
      let out = flags
      if (a && s?.done) out = [...out, s.ending ? `${a.id}_${s.ending}` : `${a.id}_${s.done}`]
      for (let i = 0; i < crosses.length; i++) {
        const x = crosses[i]!
        if ((x.villager !== id && x.guest !== id) || !over(x)) continue
        out = [...out, x.id]
        if (festive()) out.push(`${x.id}_festival`)
      }
      return out
    })
    /** The story of two that brings them to the other's place at this hour (after it is over). */
    const visiting = (id: string, hour: number): CrossTale | undefined => {
      for (let i = 0; i < crosses.length; i++) {
        const x = crosses[i]!
        if (x.guest !== id || !over(x) || !inHours(x.hours, hour)) continue
        const host = arcOf(x.villager)
        if (host && state.value.spots[host.id] && bond().get(x.villager)) return x
      }
      return undefined
    }
    const inHours = ([from, to]: [number, number], h: number) => (from <= to ? h >= from && h < to : h >= from || h < to)
    api.hooks.tap('villagers:activity', (what, { id, hour }) => {
      if (what === 'sleep' || what === 'home') return what
      if (visiting(id, hour)) return 'own'
      const a = arcOf(id)
      return a && state.value.spots[a.id] && inHours(a.place.hours, hour) ? 'own' : what
    })
    api.hooks.tap('villagers:spot', (spot, { id }) => {
      // a guest stands beside the host, at the host's place
      const x = visiting(id, api.time.hour)
      const a = x ? arcOf(x.villager) : arcOf(id)
      const c = a && state.value.spots[a.id]
      return c ? { x: c.x + (x ? 1.5 : 0.5), z: c.z + 1.5, face: { x: c.x + 1, z: c.z + 0.5 } } : spot
    })

    // --- doing what was asked ------------------------------------------------------------------------------
    // A way to `act` is a deed of the player's: an interaction by default (`ids`), or any other by name (`deed`).
    const acts = api.registry('interactions')
    api.deeds.on((deed) => {
      if (!api.deeds.byPlayer(deed)) return
      const id = deed.id
      for (const a of order) {
        if (!peek(a).started) continue
        if (deed.kind === 'talk') {
          const ch = id && a.villager !== id && (isArc(a) || a.guest !== id) ? current(a) : null
          if (ch && talkedWith(mine(a), ch.task.ways, id!)) touch()
          continue
        }
        const ch = current(a)
        const fits = (w: Way) =>
          (w.deed ?? 'interact') === deed.kind && (!w.ids || (!!id && w.ids.some((ref) => acts.matches(id, ref)))) && api.deeds.fits(deed, w.params)
        if (ch && advance(mine(a), ch.task.ways, 'act', deed.count, fits)) touch()
      }
    })
    let wait = 0
    let shine = 0
    api.systems.add({
      id: 'visits',
      phase: 'frame',
      outdoors: true,
      run: ({ dt }) => {
        if ((wait -= dt) > 0) return
        wait = cfg.checkEvery
        const p = player()?.transform
        if (!p) return
        const glint = (shine -= cfg.checkEvery) <= 0
        if (glint) shine = cfg.glint
        for (const a of order) {
          const goals = state.value.goals[a.id]
          const s = peek(a)
          if (!goals || !s.started) continue
          const ways = current(a)?.task.ways ?? []
          for (const i in goals) {
            const c = goals[i]!
            if ((s.progress[+i] ?? 0) > 0) continue
            const d = Math.hypot(p.x - c.x - 0.5, p.z - c.z - 0.5)
            if (d <= cfg.near) {
              advance(mine(a), ways, 'visit', 1, (w) => w === ways[+i])
              api.ui.notify(t('st.arrived', { name: nameOf(a) }), { icon: '📖' })
              api.fx.burst('core:sparkle', { x: c.x + 0.5, y: p.y + 0.6, z: c.z + 0.5 })
              chime([67, 72])
              touch()
            } else if (glint && d < cfg.glintFrom) api.fx.burst('core:glint', { x: c.x + 0.5, y: api.world.surfaceY(c.x, c.z) + 0.8, z: c.z + 0.5 })
          }
        }
      },
    })

    // --- the journal, the map, the morning ------------------------------------------------------------------
    const picked = signal<string | null>(null)
    const journal = (a?: Tale) => {
      if (a) picked.value = a.id
      api.ui.open('stories:journal')
    }
    api.ui.window({
      id: 'stories:journal',
      get title() {
        return t('st.title')
      },
      pattern: 'leaves',
      component: () => (
        <Journal
          state={state}
          picked={picked}
          arcs={() => order.filter((a) => peek(a).done || peek(a).started || (isArc(a) ? bond().get(a.villager)?.met : open2(a)))}
          chaptersOf={chaptersOf}
          person={(a) => ({
            def: bond().def(a.villager),
            guest: isArc(a) ? undefined : bond().def(a.guest),
            here: here(a),
            hearts: bond().get(a.villager)?.hearts ?? 0,
          })}
          byLetter={byLetter}
          read={(a) => {
            api.ui.close()
            void open(a)
          }}
          answer={(a, way) => {
            api.ui.close()
            void finish(a, way)
          }}
          progress={(a, i) => progressOf(peek(a) as ArcState, current(a)!.task.ways[i]!, i, circumstances(a))}
          done={done}
          rewardText={(a, ch) => rewardText(rewardOf(a, ch, peek(a).ending))}
          replay={(a, ch, which) => {
            api.ui.close()
            const { ending } = peek(a)
            const last = ch === chaptersOf(a)[chaptersOf(a).length - 1]
            void talk(a, which === 'open' ? openingId(ch.id) : closingId(ch.id, last ? ending : undefined), which === 'close' ? friendLine(a, ch) : '')
          }}
        />
      ),
    })
    const marks: Array<{ x: number; z: number }> = []
    const markPool: Array<{ x: number; z: number }> = []
    api.findRegistry('minimap:marks')?.register({
      id: 'stories:goals',
      color: '#8a6ad0',
      icon: '⭐',
      get label() {
        return t('Место из истории')
      },
      order: 5,
      always: true,
      places: () => {
        marks.length = 0
        let n = 0
        for (let k = 0; k < order.length; k++) {
          const a = order[k]!
          const s = peek(a)
          const goals = state.value.goals[a.id]
          if (s.started && goals)
            for (const i in goals)
              if (!s.progress[+i]) {
                const m = (markPool[n++] ??= { x: 0, z: 0 })
                m.x = goals[i]!.x + 0.5
                m.z = goals[i]!.z + 0.5
                marks.push(m)
              }
        }
        return marks
      },
    })
    // who has something to tell: asked as the map is drawn, worked out again only every `peopleEvery`
    const people: Array<{ x: number; z: number }> = []
    let peopleAt = -Infinity
    api.findRegistry('minimap:marks')?.register({
      id: 'stories:people',
      color: '#f2b84a',
      icon: '💬',
      get label() {
        return t('Сосед с историей')
      },
      quiet: true,
      order: 6,
      places: () => {
        const now = performance.now()
        if (now - peopleAt < cfg.peopleEvery * 1000) return people
        peopleAt = now
        people.length = 0
        for (let k = 0; k < order.length; k++) {
          const a = order[k]!
          if (over(a) || (peek(a).started && !anyDone(a))) continue
          if (!current(a)) continue
          const at = (bond().get(a.villager) && bond().body(a.villager)?.transform) || (!isArc(a) && bond().get(a.guest) && bond().body(a.guest)?.transform)
          if (at) people.push(at)
        }
        return people
      },
    })
    api.findRegistry('daily:sections')?.register({
      id: 'stories:today',
      order: 26,
      line: () => {
        const here = order.filter((a) => current(a) && bond().get(a.villager))
        const busy = here.find((a) => peek(a).started)
        if (busy) return { icon: '📖', text: t('st.daily_task', { task: t(current(busy)!.task.title) }) }
        const next = here[0]
        return next ? { icon: '📖', text: t('st.daily_new', { name: nameOf(next), title: t(current(next)!.title) }) } : null
      },
    })

    api.commands.register({
      name: 'stories',
      description: t('st.command'),
      usage: '[open | do | next | go | trade | reset] <id> [way | a | b]',
      run: ([what, id, arg]) => {
        const a = id ? order.find((x) => x.id === id || x.id === `stories:${id}` || (isArc(x) && x.villager === `villagers:${id}`)) : undefined
        if (what && what !== 'reset' && !a) throw new Error(`no story "${id}"`)
        if (what === 'open' && a) void open(a)
        if (what === 'next' && a) {
          // straight through the talk and the deed: the closing scene plays
          const ch = current(a)
          if (!ch) throw new Error(over(a) ? 'it is over' : 'their own stories come first')
          if (!peek(a).started) start(a, ch, 'neutral')
          const i = Math.max(
            0,
            ch.task.ways.findIndex((w) => w.ending === arg),
          )
          const w = ch.task.ways[i]!
          const p = player()
          if (w.do === 'bring' && p)
            inventory().give(p, w.item!.startsWith('#') ? items.tagged(w.item!)[0]!.id : w.item!, w.count - have(w.item!), { quiet: true })
          else advance(mine(a), ch.task.ways, w.do, w.count, (x) => x === w)
          void finish(a, i)
        }
        if (what === 'do' && a) void finish(a, Number(arg ?? done(a)[0] ?? 0))
        if (what === 'trade' && a) {
          const x = toTell(a.villager)[0]
          if (!x) throw new Error('nothing to exchange')
          exchange(x)
        }
        if (what === 'go' && a) {
          const c = Object.values(state.value.goals[a.id] ?? {})[0] ?? state.value.spots[a.id]
          const p = player()
          if (!c || !p?.transform) throw new Error('nowhere to go')
          const z1 = c === state.value.spots[a.id] ? c.z + 2 : c.z
          Object.assign(p.transform, { x: c.x + 0.5, z: z1 + 0.5, y: api.world.surfaceY(c.x, z1) })
        }
        if (what === 'reset') {
          for (const x of a ? [a] : order) {
            delete state.value.arcs[x.id]
            delete state.value.goals[x.id]
            delete state.value.spots[x.id]
          }
          layOut()
        }
        return order
          .map((x) => {
            const s = peek(x)
            const ch = current(x)
            const end = !isArc(x) ? (over(x) ? 'told' : open2(x) ? '' : '(waits)') : s.ending ? `ending ${s.ending}` : ''
            return `${x.id.padEnd(26)} ${s.done}/${chaptersOf(x).length} ${end || (s.started && ch ? `· ${ch.task.title}` : '')}${here(x) ? '' : ' (away)'}`
          })
          .join('\n')
      },
    })
  },
})
