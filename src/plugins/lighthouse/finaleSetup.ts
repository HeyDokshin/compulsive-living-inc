/**
 * The finale's chapters on the island: what the other plugins tell is counted (the rules are finale.ts, the
 * chapters content/lighthouse/lighthouse.finale.json5), a chapter that is ready opens with the new day or as
 * soon as something on its paths is finished, and stays open. An open chapter is played after the lighthouse story
 * by the same rules (index.tsx): its quests are those of content/lighthouse/lighthouse.quests.json5 that name it.
 */
import { t, z, type PluginApi, type RegistryView } from '@sdk'
import { toldShape, type Reward, type Told } from './defs'
import { chapterState, openChapters, PATHS, type ChapterState, type Counts, type FinaleChapter } from './finale'

export interface FinaleDef extends FinaleChapter, Told {
  title: string
}

/** A chapter as shown: is it open, and how far its steps are. */
export interface FinaleChapterView {
  id: string
  title: string
  open: boolean
  reward?: Reward
  state: ChapterState
}

export interface LighthouseFinale {
  /** The chapters in their order. */
  chapters(): FinaleChapterView[]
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
  hearts(): number
  /** The lighthouse story is told to its end. */
  told(): boolean
  /** Atlas finds made. */
  finds(): number
  /** The chapters open so far, as saved. */
  open(): readonly string[]
  setOpen(ids: string[]): void
}

export function setupFinale(api: PluginApi, d: Deps): { service: LighthouseFinale; defs: RegistryView<FinaleDef> } {
  const defs = api.createRegistry<FinaleDef>(
    'lighthouse:finale',
    z.looseObject({
      id: z.string(),
      order: z.number(),
      title: z.string(),
      need: z.number().int().min(0),
      ...toldShape,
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
      friends: bond?.ids().filter((id) => (bond.get(id)?.hearts ?? 0) >= d.hearts()).length ?? 0,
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
      return sorted().map((def) => ({ id: def.id, title: def.title, open: d.open().includes(def.id), reward: def.reward, state: chapterState(def, c) }))
    },
    open: (id) => d.open().includes(id),
    check,
  }
  api.services.provide('lighthouse:finale', service)
  return { service, defs }
}
