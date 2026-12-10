/**
 * The morning: the first time you play on a new day — after midnight, after loading, or when the
 * date was moved either way — Капа comes up and tells what today brings in a short, skippable scene
 * (`daily:morning`, content/daily; indoors, where she can't come, the day's card opens instead).
 * Not on an island's first day: one has only just arrived. She tells: weather, who can be caught, dig spots, the museum, the wallet.
 * It plays after the day has started, so the calendar, weather, events and daily tasks are already
 * those of the new date. Without the `scenes` plugin the old card shows instead. Each line comes
 * from the plugin that knows it, through the `daily:sections` registry:
 *
 *   api.registry('daily:sections').register({ id: 'my:line', order: 50, line: (api) => ({ icon: '🌷', text: '…' }) })
 *
 * A section returns null when it has nothing to say today.
 */
import { definePlugin, registerStrings, signal, t, ui, z, type PluginApi, type RegistryEntry, type Signal } from '@sdk'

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
})

export interface DailySection extends RegistryEntry {
  order: number
  line(api: PluginApi): { icon: string; text: string } | null
}

declare module '@sdk' {
  interface Registries {
    'daily:sections': DailySection
  }
  interface GameHooks {
    /** Hold the card back for now (an introduction is playing): return true. */
    'daily:wait': { value: boolean; ctx: Record<string, never> }
  }
}

const Config = z.object({
  enabled: z.boolean().default(true),
  /** Seconds after the island appears before the card opens. */
  delay: z.number().min(0).max(10).default(1.2).meta({ step: 0.1 }),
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
    const lines: Signal<Array<{ icon: string; text: string }>> = signal([])
    const collect = () => {
      const out: Array<{ icon: string; text: string }> = []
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
    const show = () => {
      lastDay = api.time.dayIndex
      lines.value = collect()
      const scenes = api.services.has('scenes:play') ? api.services.get('scenes:play') : null
      if (scenes && api.interiors.current === null && api.registry('scenes:scripts').has(SCRIPT))
        void scenes.play(SCRIPT, { vars: narration(api, lines.value) })
      else api.ui.open('daily:summary')
    }
    api.ui.window({ id: 'daily:summary', title: t('daily.title'), component: () => <Card api={api} lines={lines} /> })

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
      phase: 'render',
      run: ({ dt }) => {
        if (openIn < 0) return
        // wait for other windows (menus, prompts) to close, and for scenes to end
        const scenes = api.services.has('scenes:play') ? api.services.get('scenes:play') : null
        if (api.ui.modalOpen.value || api.ui.cinema.value || scenes?.current.value || api.hooks.run('daily:wait', false, NO_CTX)) return
        if ((openIn -= dt) <= 0) {
          openIn = -1
          show()
        }
      },
    })

    api.commands.register({
      name: 'daily',
      description: 'Рассказ о дне (сводка дня)',
      run: () => {
        show()
        return 'ok'
      },
    })
  },
})

/** The `daily:wait` hook's (empty) context: asked every frame while the summary waits, so made once. */
const NO_CTX = {}

function greeting(hour: number): string {
  if (hour < 5) return t('daily.greeting.night')
  if (hour < 12) return t('daily.greeting.morning')
  if (hour < 18) return t('daily.greeting.day')
  return t('daily.greeting.evening')
}

const SEASON_ICONS: Record<string, string> = { spring: '🌸', summer: '☀️', autumn: '🍂', winter: '❄️' }
const seasonLabel = (season: string) => `${t(`daily.season.${season}`)} ${SEASON_ICONS[season] ?? ''}`.trim()

const dateLabel = (ms: number) => new Date(ms).toLocaleDateString(t('daily.dateLocale'), { weekday: 'long', day: 'numeric', month: 'long' })

/** The narrator's variables: the greeting, up to eight lines of the day (the rest left empty: passed over), goodbye. */
export function narration(api: PluginApi, lines: ReadonlyArray<{ icon: string; text: string }>): Record<string, string> {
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
  for (let i = 0; i < NARRATOR_LINES; i++) {
    const l = lines[i]
    vars[`line${i + 1}`] = l ? `${l.icon} ${l.text}` : ''
  }
  return vars
}

function Card({ api, lines }: { api: PluginApi; lines: Signal<Array<{ icon: string; text: string }>> }) {
  const now = api.time.now()
  const date = dateLabel(now.ms)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: 'min(460px, 86vw)' }}>
      <div>
        <div style={{ fontWeight: 800, fontSize: '18px' }}>{greeting(now.hour)}!</div>
        <div style={{ fontSize: '14px', color: 'var(--ui-text-soft)' }}>
          {date[0]!.toUpperCase() + date.slice(1)} · {seasonLabel(now.season)}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {lines.value.map((l, i) => (
          <div key={i} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '14px', lineHeight: 1.4 }}>
            <span style={{ fontSize: '18px', width: '24px', textAlign: 'center' }}>{l.icon}</span>
            <span>{l.text}</span>
          </div>
        ))}
      </div>
      <div class="cl-window-foot" style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <ui.Button onClick={() => api.ui.close()}>{t('daily.bye')}</ui.Button>
      </div>
    </div>
  )
}
