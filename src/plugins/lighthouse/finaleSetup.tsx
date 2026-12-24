/**
 * The finale's chapters on the island: what the other plugins tell is counted (the rules are finale.ts, the
 * chapters content/lighthouse/lighthouse.finale.json5), a chapter that is ready opens with the new day or as
 * soon as something on its paths is finished, and stays open. What happens in an open chapter hangs on the
 * `lighthouse:finale` event.
 */
import { t, z, type PluginApi } from '@sdk'
import { chapterState, openChapters, PATHS, type ChapterState, type Counts, type FinaleChapter } from './finale'

export interface FinaleDef extends FinaleChapter {
  title: string
}

export interface LighthouseFinale {
  /** The chapters in their order: is each open, and how far its steps are. */
  chapters(): Array<{ id: string; title: string; open: boolean; state: ChapterState }>
  open(id: string): boolean
  /** Look again at what is done (a chapter that is ready opens). */
  check(): void
}

declare module '@sdk' {
  interface Registries {
    'lighthouse:finale': FinaleDef
  }
  interface Services {
    'lighthouse:finale': LighthouseFinale
  }
  interface GameEvents {
    /** A chapter of the finale has opened. */
    'lighthouse:finale': { chapter: string }
  }
}

interface Deps {
  /** Hearts from which a neighbour counts as a close friend. */
  hearts: number
  /** The lighthouse story is told to its end. */
  told(): boolean
  /** Atlas finds made. */
  finds(): number
  /** The chapters open so far, as saved. */
  open(): readonly string[]
  setOpen(ids: string[]): void
}

export function setupFinale(api: PluginApi, d: Deps): LighthouseFinale {
  const defs = api.createRegistry<FinaleDef>(
    'lighthouse:finale',
    z.looseObject({
      id: z.string(),
      order: z.number(),
      title: z.string(),
      need: z.number().int().min(0),
      steps: z.array(z.object({ path: z.enum(PATHS), metric: z.string(), count: z.number().int().min(1), text: z.string(), optional: z.boolean().optional() })),
    }),
  )
  const counts = (): Counts => {
    const bond = api.services.find('villagers:bond')
    const trips = api.services.find('expeditions:progress')
    return {
      finds: d.finds(),
      islets: trips?.arrived().length ?? 0,
      routes: trips?.finished().length ?? 0,
      friends: bond?.ids().filter((id) => (bond.get(id)?.hearts ?? 0) >= d.hearts).length ?? 0,
      stories: api.services.find('stories:archive')?.ended().length ?? 0,
      projects:
        api.services
          .find('projects:progress')
          ?.all()
          .filter((p) => p.done).length ?? 0,
      office: api.services.find('administration:desk')?.state.value.level ?? 0,
      rating: api.services.find('rating:island')?.now().stars ?? 0,
    }
  }
  const sorted = () => defs.all().sort((a, b) => a.order - b.order)
  const check = () => {
    const was = d.open()
    const now = openChapters(defs.all(), counts(), was, d.told())
    const fresh = now.filter((id) => !was.includes(id))
    if (!fresh.length) return
    d.setOpen(now)
    for (const chapter of fresh) {
      api.events.emit('lighthouse:finale', { chapter })
      api.ui.notify(t('lh.finale.opened', { title: t(defs.get(chapter)?.title ?? chapter) }), { icon: '🗼' })
    }
  }
  api.events.on('time:day', check)
  api.events.on('session:started', check)
  for (const name of [
    'projects:finished',
    'stories:finished',
    'expeditions:arrived',
    'expeditions:finished',
    'administration:level',
    'lighthouse:found',
    'lighthouse:chapter',
  ] as const)
    api.events.on(name, check)
  const service: LighthouseFinale = {
    chapters: () => {
      const c = counts()
      return sorted().map((def) => ({ id: def.id, title: def.title, open: d.open().includes(def.id), state: chapterState(def, c) }))
    },
    open: (id) => d.open().includes(id),
    check,
  }
  api.services.provide('lighthouse:finale', service)
  return service
}

const soft = { fontSize: '12px', color: 'var(--ui-text-soft)' }
const ICONS = { exploration: '🧭', friendship: '💛', projects: '🔨' } as const

/** The atlas tab: the chapters of the finale and the steps to each. Steps of the chapters after the next one are not shown yet. */
export function FinalePanel({ finale, told }: { finale: LighthouseFinale; told: boolean }) {
  const chapters = finale.chapters()
  const next = chapters.findIndex((c) => !c.open)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ fontSize: '13px' }}>{t(told ? 'lh.finale.about' : 'lh.finale.later')}</div>
      {chapters.map((c, i) => {
        const shown = c.open || next < 0 || i <= next
        const must = c.state.steps.filter((s) => !s.optional)
        const choice = c.state.steps.filter((s) => s.optional)
        const line = (s: (typeof must)[number]) => (
          <div key={`${s.metric}${s.optional ? '?' : ''}`} data-step={s.metric} style={{ fontSize: '13px', opacity: s.done ? 0.7 : 1 }}>
            {s.done ? '✓' : ICONS[s.path]} {t(s.text, { count: s.count })}
            {!s.done && ` · ${t('lh.finale.have', { have: s.have })}`}
          </div>
        )
        return (
          <div
            key={c.id}
            data-finale={c.id}
            style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid var(--ui-line)', paddingTop: '8px' }}
          >
            <div style={{ fontWeight: 800 }}>
              {c.open ? '✓ ' : `${i + 1}. `}
              {t(c.title)}
            </div>
            {c.open ? (
              <div style={soft}>{t('lh.finale.open')}</div>
            ) : shown ? (
              <>
                {must.map(line)}
                <div style={soft}>{t('lh.finale.choice', { need: c.state.optional.need })}</div>
                {choice.map(line)}
                {c.state.ready && <div style={{ fontSize: '13px', color: 'var(--ui-accent)', fontWeight: 700 }}>{t('lh.finale.ready')}</div>}
              </>
            ) : (
              <div style={soft}>{t('lh.finale.after')}</div>
            )}
          </div>
        )
      })}
    </div>
  )
}
