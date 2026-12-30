/**
 * The morning: the first time you play on a new day — after midnight, after loading, or when the
 * date was moved either way — Капа comes up and tells what today brings in a short, skippable scene
 * (`daily:morning`, content/daily; indoors, where she can't come, the day's card opens instead).
 * Not on an island's first day: one has only just arrived. She tells: weather, who can be caught, dig spots, letters…
 * Eight lines at most: on a fuller day what is so every day (the museum's count, the wallet) gives way to what is
 * `today`'s (letters, ripe beds, news of the house); the card shows every line.
 * It plays after the day has started, so the calendar, weather, events and daily tasks are already
 * those of the new date. Without the `scenes` plugin the old card shows instead. Each line comes
 * from the plugin that knows it, through the `daily:sections` registry:
 *
 *   api.registry('daily:sections').register({ id: 'my:line', order: 50, line: (api) => ({ icon: '🌷', text: '…' }) })
 *
 * A section returns null when it has nothing to say today, and `today: true` with a line that shouldn't be missed.
 */
import { definePlugin, registerStrings, signal, t, z, type PluginApi, type RegistryEntry, type Signal } from '@sdk'
import { Card } from './card'
import { dateLabel, greeting, pick } from './words'

/** How many lines the narrator script has room for (`{line1}`…`{line8}` in content/daily). */
const NARRATOR_LINES = 8
const SCRIPT = 'daily:morning'

registerStrings('ru', {
  'daily.greeting.night': 'Доброй ночи',
  'daily.greeting.morning': 'Доброе утро',
  'daily.greeting.day': 'Добрый день',
  'daily.greeting.evening': 'Добрый вечер',
  'daily.intro': '{greeting}, {player}! Сегодня {date}, на дворе {season}.',
  'daily.bye': 'Вот и всё на сегодня. Хорошего дня!',
  'daily.title': 'Новый день',
  'daily.season.spring': 'весна',
  'daily.season.summer': 'лето',
  'daily.season.autumn': 'осень',
  'daily.season.winter': 'зима',
  'daily.dateLocale': 'ru-RU',
  'daily.hello': '{greeting}, {player}!',
  'daily.hello.nobody': '{greeting}!',
  'daily.go': 'Хорошего дня!',
  'daily.more': 'Всё за день',
  'daily.less': 'Коротко',
})
registerStrings('en', {
  'daily.greeting.night': 'Good night',
  'daily.greeting.morning': 'Good morning',
  'daily.greeting.day': 'Good afternoon',
  'daily.greeting.evening': 'Good evening',
  'daily.intro': '{greeting}, {player}! Today is {date}, and it is {season}.',
  'daily.bye': "That's all for today. Have a lovely day!",
  'daily.title': 'A new day',
  'daily.season.spring': 'spring',
  'daily.season.summer': 'summer',
  'daily.season.autumn': 'autumn',
  'daily.season.winter': 'winter',
  'daily.dateLocale': 'en-GB',
  'daily.hello': '{greeting}, {player}!',
  'daily.hello.nobody': '{greeting}!',
  'daily.go': 'Have a lovely day!',
  'daily.more': 'The whole day',
  'daily.less': 'In short',
})

export interface DailyLine {
  icon: string
  text: string
  /** News of today, or something that waits for the player: told before what is so every day when there is no room for all. */
  today?: boolean
}

export interface DailySection extends RegistryEntry {
  order: number
  line(api: PluginApi): DailyLine | null
}

declare module '@sdk' {
  interface Registries {
    'daily:sections': DailySection
  }
}

const Config = z.object({
  enabled: z.boolean().default(true),
  /** Seconds after the island appears before the card opens. */
  delay: z.number().min(0).max(10).default(1.2).meta({ step: 0.1 }),
  /** So many lines stand on the card at first (what is today's before the rest); all of them on being asked. */
  cardLines: z.number().int().min(1).max(20).default(4).meta({ label: 'lines on the card', step: 1 }),
  /** So many lines of the day are told when there is other news as well (the rest is left out like on a fuller day). */
  linesWithNews: z.number().int().min(1).max(NARRATOR_LINES).default(3).meta({ label: 'lines beside other news', step: 1 }),
})

export default definePlugin({
  id: 'daily',
  version: '0.1.0',
  description: 'Утро с рассказчицей: погода, кого можно поймать, раскопки, музей',
  optionalDependsOn: ['scenes'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.createRegistry<DailySection>('daily:sections')
    let lastDay = -1
    api.save.register<{ lastDay: number }>({ version: 1, save: () => ({ lastDay }), load: (d) => void (lastDay = d.lastDay) })

    // Lines are computed when the card opens (not on every render).
    const lines: Signal<DailyLine[]> = signal([])
    const collect = () => {
      const out: DailyLine[] = []
      for (const s of api
        .registry('daily:sections')
        .all()
        .sort((a, b) => a.order - b.order)) {
        try {
          const l = s.line(api)
          if (l) out.push(l)
        } catch (e) {
          api.log.warn(`daily section "${s.id}" failed:`, e)
        }
      }
      return out
    }
    let openIn = -1
    /** The storyteller, where she can come. */
    const teller = () => (api.interiors.current === null && api.findRegistry('scenes:scripts')?.has(SCRIPT) ? api.services.find('scenes:play') : undefined)
    /** The day's lines are taken, and the day is told, when its turn comes. */
    const today = () => {
      lastDay = api.time.dayIndex
      return (lines.value = collect())
    }
    const card = () => {
      today()
      api.ui.open('daily:summary')
    }
    let telling = false
    const tell = (scenes: NonNullable<ReturnType<typeof teller>>) => {
      if (telling) return
      telling = true
      void scenes
        .tell({
          topic: 'morning',
          teller: 'kapa',
          script: SCRIPT,
          vars: (others) => narration(api, today(), others ? cfg.linesWithNews : NARRATOR_LINES),
          stage: () => (lastDay === api.time.dayIndex ? null : {}),
        })
        .finally(() => (telling = false))
    }
    api.ui.window({ id: 'daily:summary', title: 'daily.title', component: () => <Card api={api} lines={lines.value} short={cfg.cardLines} /> })

    // not in automated tests: the card would stand in front of everything they look at (`daily` opens it)
    api.events.on('session:started', () => {
      if (cfg.enabled && !api.testing && lastDay !== api.time.dayIndex) openIn = cfg.delay
    })
    // the first day: one has only just sailed in, there is nothing to tell yet
    api.events.on('session:created', () => {
      lastDay = api.time.dayIndex
      openIn = -1
    })
    // A new day while playing: midnight, or the date moved (not the catch-up of the days in between).
    api.events.on('time:day', ({ catchUp }) => {
      if (!catchUp && cfg.enabled && !api.testing && lastDay !== api.time.dayIndex) openIn = cfg.delay
    })
    api.systems.add({
      id: 'open',
      phase: 'frame',
      run: ({ dt }) => {
        if (openIn < 0) return
        // outdoors she waits for a moment herself (`tell`); the card waits here for other windows and for scenes to end
        const scenes = teller()
        if (!scenes && !api.control.free) return
        if ((openIn -= dt) > 0) return
        openIn = -1
        if (scenes) tell(scenes)
        else card()
      },
    })

    api.commands.register({
      name: 'daily',
      description: 'Рассказ о дне (сводка дня)',
      run: () => {
        const scenes = teller()
        if (scenes) void scenes.play(SCRIPT, { vars: narration(api, today()), interrupt: true })
        else card()
        return 'ok'
      },
    })
  },
})

/** The narrator's variables: the greeting, up to `room` lines of the day (the rest left empty: passed over), goodbye. */
export function narration(api: PluginApi, lines: readonly DailyLine[], room = NARRATOR_LINES): Record<string, string> {
  const now = api.time.now()
  const vars: Record<string, string> = {
    intro: t('daily.intro', {
      greeting: greeting(now.hour),
      player: api.session.player || '…',
      date: dateLabel(now.ms),
      season: t(`daily.season.${now.season}`),
    }),
    bye: t('daily.bye'),
  }
  const told = pick(lines, room)
  for (let i = 0; i < NARRATOR_LINES; i++) {
    // (its picture is the card's: said aloud, a picture's name would be a word)
    vars[`line${i + 1}`] = told[i]?.text ?? ''
  }
  return vars
}
