/**
 * Quests: five tasks every day, Pubbles 💠 for doing them, achievements, rewards bought with
 * points, the island rating and island projects. It all lives on the island board near the plaza.
 * Tasks, achievements, rewards and projects are data (content/quests/*.json5); what counts for a
 * task is a tracker fed by game events (catching, watering, selling, talking…).
 */
import { definePlugin, type Entity, formatNumber, pickDaily, type RegistryEntry, signal, type Signal, t, ui, z, registerStrings } from '@sdk'
import { playTune } from '@shared/tune'
import { Board } from './board'
import { milestonesWindow } from './milestones'
import { setupDays } from './days'
import { advance, pickTasks, tierOf, type DailyTask, type TaskTemplate } from './logic'
import { boardPalette, setupNotices } from './notices'
import english from './quests.en.json'
import './strings'

// English under the Russian text: achievements, daily tasks and island projects
registerStrings('en', english)

export interface TaskDef extends TaskTemplate, RegistryEntry {
  /** Its paper on the island board (`drawings`). */
  note: string
}
export interface AchievementDef extends RegistryEntry {
  name: string
  text: string
  stat: string
  tiers: number[]
  points: number[]
  /** The thing whose picture it has; without one its `icon` stands on a field of its `color`. */
  item?: string
  icon: string
  color?: string
}
export interface RewardDef extends RegistryEntry {
  item: string
  count: number
  /** Whistles instead of a thing. */
  bells?: number
  cost: number
  /** Special things of the day: `pick` of the things with this tag, new each day (instead of `item`). */
  tag?: string
  pick?: number
}
export interface ProjectDef extends RegistryEntry {
  name: string
  description: string
  stars: number
  bells: number
  items: Array<{ item: string; count: number }>
  build: 'fountain' | 'pier'
}

export interface QuestState {
  day: number
  tasks: DailyTask[]
  talked: string[]
  bonus: boolean
  points: number
  stats: Record<string, number>
  achievements: Record<string, number>
  projects: Record<string, { state: 'funded' | 'built'; day: number }>
}

/** A milestone track: an achievement's tiers and how far along it is. */
export interface Milestone {
  id: string
  name: string
  text: string
  item?: string
  icon: string
  color?: string
  /** Stat thresholds of the tiers. */
  tiers: number[]
  /** Leaf points each tier gives. */
  points: number[]
  /** Tiers reached. */
  tier: number
  /** The stat now. */
  value: number
}

export interface QuestProgress {
  /** Leaf points to spend (live). */
  readonly points: Signal<number>
  /** Every achievement as a milestone track. */
  milestones(): Milestone[]
}

declare module '@sdk' {
  interface Services {
    'quests:progress': QuestProgress
  }
  interface Components {
    questBoard?: Record<string, never>
    fountain?: Record<string, never>
  }
  interface Registries {
    'quests:tasks': TaskDef
    'quests:achievements': AchievementDef
    'quests:rewards': RewardDef
    'quests:projects': ProjectDef
  }
}

const Config = z.object({
  /** Where the board stands, from the island middle (cells) — off the spot where the player arrives. */
  boardX: z.number().int().min(-20).max(20).default(-5).meta({ label: 'board x', step: 1 }),
  boardZ: z.number().int().min(-20).max(20).default(3).meta({ label: 'board z', step: 1 }),
  daily: z.number().int().min(1).max(10).default(5).meta({ label: 'tasks per day', step: 1 }),
  /** Bonus for finishing every task of the day. */
  bonus: z.number().int().min(0).max(2000).default(150).meta({ step: 10 }),
  pierLength: z.number().int().min(2).max(12).default(6).meta({ label: 'pier length', step: 1 }),
})
export type QuestsConfig = z.infer<typeof Config>

export default definePlugin({
  id: 'quests',
  version: '0.1.0',
  description: 'Задания дня, пабблы, достижения, рейтинг острова и проекты',
  dependsOn: ['items', 'piers', 'rating'],
  optionalDependsOn: [
    'collection',
    'economy',
    'crafting',
    'villagers',
    'museum',
    'shop',
    'house',
    'decor',
    'landscaping',
    'terrain',
    'daily',
    'minimap',
    'calendar',
  ],

  setup(api) {
    const cfg = api.config.define(Config)
    const tasks = api.createRegistry<TaskDef>(
      'quests:tasks',
      z.looseObject({
        id: z.string(),
        text: z.string(),
        track: z.string(),
        params: z.record(z.string(), z.unknown()).optional(),
        count: z.tuple([z.number().int(), z.number().int()]),
        step: z.number().int().min(1).optional(),
        points: z.number().int().min(0),
        weight: z.number().min(0).default(1),
        note: z.string().default('quests:note_task'),
      }),
    )
    const achievements = api.createRegistry<AchievementDef>(
      'quests:achievements',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        text: z.string(),
        stat: z.string(),
        tiers: z.array(z.number()),
        points: z.array(z.number()),
        item: z.string().optional(),
        icon: z.string().default('star'),
        color: z.string().optional(),
      }),
    )
    const rewards = api.createRegistry<RewardDef>(
      'quests:rewards',
      z.looseObject({
        id: z.string(),
        item: z.string().default(''),
        count: z.number().int().min(1).default(1),
        bells: z.number().int().optional(),
        cost: z.number().int().min(0),
        tag: z.string().optional(),
        pick: z.number().int().min(1).default(1),
      }),
    )
    const projects = api.createRegistry<ProjectDef>(
      'quests:projects',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        description: z.string().default(''),
        stars: z.number().int().min(1).max(10),
        bells: z.number().int().min(0),
        items: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).default([]),
        build: z.enum(['fountain', 'pier']),
      }),
    )
    api.components.define('questBoard', z.object({}))
    api.components.define('fountain', z.object({}))

    /** The Pubbles catalogue: the fixed rewards, and today's special things in place of each tag. */
    const catalog = (): RewardDef[] =>
      rewards.all().flatMap((r) => {
        if (!r.tag) return [r]
        const pool = items
          .tagged(r.tag)
          .map((i) => i.id)
          .sort()
        return pickDaily(pool, r.pick ?? 1, api.world.seed, api.time.dayIndex, r.id).map((id) => ({ ...r, id: `${r.id}:${id}`, item: id }))
      })
    const fresh = (): QuestState => ({ day: -1, tasks: [], talked: [], bonus: false, points: 0, stats: {}, achievements: {}, projects: {} })
    const state: Signal<QuestState> = signal(fresh())
    const touch = () => (state.value = { ...state.value })
    api.save.register<QuestState>({ version: 1, save: () => state.value, load: (d) => (state.value = { ...fresh(), ...d }) })

    const roll = () => {
      const day = api.time.dayIndex
      if (state.value.day === day) return
      state.value.day = day
      // (a full museum takes no more gifts: nobody is asked for one)
      const full = api.services.find('museum:donations')?.full()
      const able = full ? tasks.all().filter((d) => d.track !== 'donate') : tasks.all()
      state.value.tasks = pickTasks(able, cfg.daily, api.world.seed, day)
      // back on a date already played: what was paid for then stays done (and isn't paid again)
      for (const t of state.value.tasks) if (api.time.claimed(taskKey(day, t.id))) ((t.done = true), (t.progress = t.goal))
      state.value.talked = []
      state.value.bonus = api.time.claimed(`quests:bonus:${day}`)
      touch()
    }
    const taskKey = (day: number, id: string) => `quests:task:${day}:${id}`
    api.events.on('session:started', roll)
    api.events.on('time:day', roll)

    const jingle = () => playTune(api.audio, [72, 76, 79], { wave: 'triangle', duration: 0.14, gain: 0.1, step: 0.08 })
    const addPoints = (n: number) => {
      state.value.points += n
      touch()
    }

    // --- tracking ------------------------------------------------------------------------------------
    const bump = (track: string, amount: number, match: (params: Record<string, unknown>) => boolean = () => true) => {
      roll()
      for (const task of state.value.tasks) {
        const def = tasks.get(task.id)
        if (!def || def.track !== track || !match(def.params ?? {})) continue
        if (advance(task, amount) && api.time.claim(taskKey(state.value.day, task.id))) {
          state.value.stats.tasks = (state.value.stats.tasks ?? 0) + 1
          addPoints(def.points)
          jingle()
          api.ui.notify(t('Задание выполнено: {v} +{points} 💠', { v: t(def.text, { count: task.goal }), points: def.points }), { icon: '✅' })
          checkAchievements()
          if (!state.value.bonus && state.value.tasks.every((x) => x.done) && api.time.claim(`quests:bonus:${state.value.day}`)) {
            state.value.bonus = true
            addPoints(cfg.bonus)
            api.ui.notify(t('Все задания дня выполнены! Бонус +{bonus} 💠', { bonus: cfg.bonus }), { icon: '🎉' })
          }
        }
      }
      touch()
    }
    const stat = (key: string, by = 1) => {
      state.value.stats[key] = (state.value.stats[key] ?? 0) + by
      checkAchievements()
      touch()
    }
    const checkAchievements = () => {
      for (const a of achievements.all()) {
        const have = state.value.achievements[a.id] ?? 0
        const tier = tierOf(state.value.stats[a.stat] ?? 0, a.tiers)
        if (tier <= have) continue
        let pts = 0
        for (let i = have; i < tier; i++) pts += a.points[i] ?? 0
        state.value.achievements[a.id] = tier
        state.value.points += pts
        api.ui.notify(t('Достижение «{name}» — ступень {tier}! +{pts} 💠', { name: t(a.name), tier, pts }), { icon: a.icon })
      }
    }
    const points = signal(0)
    api.systems.add({ id: 'points', phase: 'postUpdate', run: () => void (points.value = state.value.points) })
    const progress: QuestProgress = {
      points,
      milestones: () =>
        achievements.all().map((a) => ({
          id: a.id,
          name: a.name,
          text: a.text,
          item: a.item,
          icon: a.icon,
          color: a.color,
          tiers: a.tiers,
          points: a.points,
          tier: state.value.achievements[a.id] ?? 0,
          value: state.value.stats[a.stat] ?? 0,
        })),
    }
    api.services.provide('quests:progress', progress)
    const items = api.registry('items')
    /** What a deed adds to the lifetime numbers the achievements go by. */
    const STATS: Record<string, string> = {
      craft: 'crafted',
      talk: 'talks',
      gift: 'gifts',
      help: 'helped',
      donate: 'donations',
      harvest: 'harvested',
      cook: 'cooked',
      sell: 'bells_earned',
    }
    const CAUGHT: Record<string, string> = { fish: 'fish', bug: 'bugs' }
    /** Actions that are a number of their own, and those a task asks for by a name of its own: by tag, so a mod's count too. */
    const ACTS: ReadonlyArray<{ tag: string; stat?: string; track?: string }> = [
      { tag: '#core:flower_watering', stat: 'watered' },
      { tag: '#core:tree_shakes', stat: 'shaken' },
      { tag: '#core:placing', stat: 'decor_placed', track: 'place' },
      { tag: '#core:paving', stat: 'paved', track: 'pave' },
    ]
    const acts = api.registry('interactions')
    // Whatever the player did, whoever's plugin it was: a task of that kind moves on, if the deed is what it asks for
    // (`kind: 'fish'`, `tag: '#core:fruits'`, `ids: ['#core:digs']`). A mod's deed counts like the game's own.
    api.deeds.on((deed) => {
      if (!api.deeds.byPlayer(deed)) return
      const known = STATS[deed.kind] ?? (deed.kind === 'catch' ? CAUGHT[deed.facts?.kind ?? ''] : undefined)
      if (known) stat(known, deed.count)
      if (deed.kind === 'talk') {
        roll()
        // a word with each neighbour counts once a day
        if (!deed.id || state.value.talked.includes(deed.id)) return
        state.value.talked = [...state.value.talked, deed.id]
      }
      bump(deed.kind, deed.count, (p) => api.deeds.fits(deed, p))
      if (deed.kind !== 'interact' || !deed.id) return
      for (const act of ACTS) {
        if (!acts.isTagged(deed.id, act.tag)) continue
        if (act.track) bump(act.track, 1)
        if (act.stat) stat(act.stat)
      }
    })

    // --- the island board ------------------------------------------------------------------------------
    api
      .findRegistry('minimap:marks')
      ?.register({ id: 'quests:board', color: '#a9744f', icon: '📋', label: 'Доска острова', order: 24, minor: true, of: 'questBoard' })
    const { pin } = setupNotices(api, cfg, () =>
      boardPalette(
        state.value.tasks,
        (id) => tasks.get(id)?.note ?? 'quests:note_task',
        Object.values(state.value.projects).filter((p) => p.state === 'funded').length,
      ),
    )
    api.events.on('session:started', pin)
    state.subscribe(pin)
    api.registry('interactions').register({
      id: 'quests:board',
      entity: 'questBoard',
      priority: 50,
      anim: 'none',
      sound: 'ui:open',
      label: 'Доска острова',
      run: () => void api.ui.open('quests:board'),
    })

    // under the pockets, beside the wallet: the Pubbles
    api.registry('items:pocket-info').register({
      id: 'quests:points',
      component: () => (
        <ui.GlassPill title={t('Пабблы')}>
          <span>{formatNumber(state.value.points)}</span>
          <ui.Icon name="leaf" size={22} />
        </ui.GlassPill>
      ),
    })
    api.ui.slot(
      'hud.topRight',
      () => (
        <ui.Quiet watch={state.value.points}>
          <Leaves state={state} />
        </ui.Quiet>
      ),
      { order: 21 },
    )

    // --- rating and projects -------------------------------------------------------------------------------
    const rating = () => api.services.get('rating:island')
    const fund = (p: ProjectDef, actor: Entity): string | null => {
      if (state.value.projects[p.id]) return t('Уже в работе.')
      if (rating().now().stars < p.stars) return t('Нужен рейтинг острова {stars}.', { stars: '★'.repeat(p.stars) })
      const inv = api.services.get('items:inventory')
      const wallet = api.services.find('economy:wallet') ?? null
      if (!wallet || wallet.bells.value < p.bells) return t('Не хватает свистулек.')
      for (const it of p.items)
        if (inv.count(actor, it.item) < it.count)
          return t('Нужно ещё: {v} ×{v2}.', { v: t(items.get(it.item)?.name ?? it.item), v2: it.count - inv.count(actor, it.item) })
      wallet.spend(p.bells)
      for (const it of p.items) inv.remove(actor, it.item, it.count)
      state.value.projects[p.id] = { state: 'funded', day: api.time.dayIndex + 1 }
      touch()
      return null
    }
    /** What is paid for goes up in the morning; what could not be built then is tried again on coming out of a room. */
    const buildDue = () => {
      for (const [id, p] of Object.entries(state.value.projects)) {
        if (p.state !== 'funded') continue
        const today = api.time.dayIndex
        p.day = Math.min(p.day, today + 1) // (the date was set back: overnight all the same)
        if (today < p.day) continue
        const def = projects.get(id)
        if (def && build(def)) {
          p.state = 'built'
          api.ui.notify(t('Построено: {name}!', { name: t(def.name) }), { icon: '🏗️' })
        }
      }
      touch()
    }
    api.events.on('time:day', buildDue)
    api.events.on('interior:changed', ({ id }) => id === null && buildDue())
    const build = (p: ProjectDef): boolean => (p.build === 'fountain' ? buildFountain() : buildPier())
    const buildFountain = () => {
      const spec = { w: 3, d: 3, ground: ['#core:ground'] }
      const at = api.placement.find({ x: Math.floor(api.placement.sizeX / 2), z: Math.floor(api.placement.sizeZ / 2) + 6 }, spec)
      if (!at) return false
      api.placement.clear(at, spec)
      api.entities.spawn({
        name: 'Фонтан',
        transform: { x: at.x + 1.5, y: at.y, z: at.z + 1.5, rotY: 0 },
        model: { shape: 'voxel', ref: 'quests:fountain', size: [3, 2, 3], color: '#d8d2c8', anchor: 'bottom' },
        blocker: { w: 3, d: 3, h: 2 },
        fountain: {},
      })
      return true
    }
    const buildPier = () => {
      const water = api.services.find('terrain:water') ?? null
      // read from the island's beaches and laid in its water: in a room `api.world` is the room's
      if (!water || api.interiors.current !== null) return false
      const cx = api.placement.sizeX / 2
      const cz = api.placement.sizeZ / 2
      const blocks = api.registry('blocks')
      let best: { x: number; z: number; dx: number; dz: number; y: number; d: number } | null = null
      for (let z = 2; z < api.world.sizeZ - 2; z++)
        for (let x = 2; x < api.world.sizeX - 2; x++) {
          const y = api.world.surfaceY(x, z)
          if (y <= 0 || !blocks.isTagged(api.world.getBlock(x, y - 1, z), '#core:beach') || water.kindAt(x, z)) continue
          for (const [dx, dz] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            // straight out to sea, two cells wide, from beach nothing stands on
            let ok = !api.world.blockerAt(x, z) && !api.world.blockerAt(x + dz, z + dx)
            for (let k = 1; k <= cfg.pierLength && ok; k++)
              ok = water.kindAt(x + dx * k, z + dz * k) === 'sea' && water.kindAt(x + dx * k + dz, z + dz * k + dx) === 'sea'
            const d = Math.hypot(x - cx, z - cz)
            if (ok && (!best || d < best.d)) best = { x, z, dx, dz, y, d }
          }
        }
      if (!best) return false
      const { x, z, dx, dz, y } = best
      for (let k = 1; k <= cfg.pierLength; k++) for (const side of [0, 1]) api.services.get('piers:deck').lay(x + dx * k + dz * side, y, z + dz * k + dx * side)
      return true
    }
    // a little sparkle over fountains near the player
    let sparkle = 0
    api.systems.add({
      id: 'fountain',
      outdoors: true, // the island waits while you're in a room
      phase: 'frame',
      run: ({ dt }) => {
        if ((sparkle -= dt) > 0) return
        sparkle = 0.5
        for (const f of api.entities.query('fountain', 'transform'))
          api.fx.burst('core:splash', { x: f.transform.x, y: f.transform.y + 1.8, z: f.transform.z }, { amount: 0.35, scale: 0.6 })
      },
    })

    api.ui.window({
      id: 'quests:board',
      title: 'Доска острова',
      sheet: 'full',
      component: () => (
        <Board api={api} cfg={cfg} state={state} touch={touch} tasks={tasks} catalog={catalog} projects={projects} rating={rating} fund={fund} roll={roll} />
      ),
    })

    api.ui.window(milestonesWindow(api, progress))
    setupDays(api, projects, state)
    api.findRegistry('daily:sections')?.register({
      id: 'quests:today',
      order: 15,
      line: () => {
        roll()
        const names = state.value.tasks.flatMap((q) => t(tasks.get(q.id)?.text ?? '', { count: q.goal }).toLowerCase() || [])
        return names.length ? { icon: '📋', text: t('Задания дня: {v}. Подробности — на доске острова.', { v: names.join(', ') }) } : null
      },
    })

    api.commands.register({
      name: 'quests',
      description: t('Задания: quests · quests points 500 · quests done (выполнить все) · quests build fountain|pier · quests rating'),
      usage: '[points N | done | build id | rating]',
      run: ([what, n]) => {
        roll()
        if (what === 'points') addPoints(Number(n))
        if (what === 'rating') {
          const r = rating().now()
          return `${r.stars}/10 ★ (${r.score})`
        }
        if (what === 'build') {
          const def = projects.get(n?.includes(':') ? n : `quests:${n}`)
          if (!def) throw new Error(t('нет проекта "{n}": {v}', { n: n ?? '', v: projects.ids().join(', ') }))
          if (!build(def)) throw new Error(t('не нашлось места'))
          state.value.projects[def.id] = { state: 'built', day: api.time.dayIndex }
          touch()
          return t('построено: {name}', { name: def.name })
        }
        if (what === 'done') for (const t of state.value.tasks) bump(tasks.get(t.id)?.track ?? '', t.goal)
        return `${state.value.points} 💠\n${state.value.tasks.map((t) => `${t.done ? '✓' : '·'} ${tasks.get(t.id)?.text.replace('{count}', String(t.goal))} (${t.progress}/${t.goal})`).join('\n')}`
      },
    })
  },
})

function Leaves({ state }: { state: Signal<QuestState> }) {
  const s = state.value
  const done = s.tasks.filter((t) => t.done).length
  return (
    <ui.Pill title={t('Пабблы за задания дня')}>
      <ui.Icon name="leaf" size={22} />
      <span>{formatNumber(s.points)}</span>
      {s.tasks.length > 0 && (
        <span style={{ color: 'var(--ui-text-soft)', fontSize: '12px' }}>
          · {done}/{s.tasks.length}
        </span>
      )}
    </ui.Pill>
  )
}
