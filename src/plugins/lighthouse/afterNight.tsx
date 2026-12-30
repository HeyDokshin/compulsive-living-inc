/**
 * The last chapter of the finale on the cape: the garland on the tower, the night of the lighthouse and what it leaves —
 * a warmer light, Efim by the door. All that stays follows from the quests done, so a quest a later version adds puts
 * none of it out.
 */
import { signal, t, type Entity, type PluginApi, type Signal } from '@sdk'
import type { Cfg } from './config'
import { setupCredits } from './credits'
import type { Opens, Saved } from './defs'
import { setupEfim } from './efim'
import { hangFestive } from './festive'
import { setupGathering } from './gather'
import { lightBeam } from './light'
import { setupNight, type Lights } from './night'
import { Dark } from './nightOverlay'

/** The quests of the last chapter: the garland is hung, the night has been. */
export const GARLAND = 'lighthouse:f3_garland'
export const NIGHT = 'lighthouse:f3_night'
/** Scenes that call the player to it. */
const BEFORE = ['lighthouse:f3_start', 'lighthouse:f3_garland']

interface Deps {
  cfg: Cfg
  state: Signal<Saved>
  evening(): boolean
  opened(what: Opens): boolean
  /** The lighthouse as it stands. */
  tower(): Entity | undefined
  /** The main quest to do now (its id). */
  now(): string | undefined
  chime(notes: number[]): void
  /** The night has been seen: its quest is done. */
  held(): void
}

export function setupAfterNight(api: PluginApi, d: Deps) {
  const done = (quest: string) => d.state.value.story.done.includes(quest)
  const site = () => d.state.value.sites.lighthouse
  const been = () => done(NIGHT)
  /** The night has them as it needs them, from the dark on. */
  const lights = signal<Lights | null>(null)
  const beam = lightBeam(
    api,
    d.cfg,
    () => (d.opened('light') ? site() : null),
    () => !!lights.value || d.evening(),
    () => lights.value?.lit ?? been(),
  )
  hangFestive(api, d.cfg.festive, {
    where: () => (been() || done(GARLAND) ? site() : null),
    lit: () => lights.value?.lit ?? (been() && d.evening()),
  })
  const outdoors = () => api.interiors.current === null
  const tower = () => (outdoors() ? d.tower() : undefined)
  const efim = setupEfim(api, { cfg: d.cfg.efim, home: been, tower })
  // (the island is laid out by then: the lighthouse listens to these first)
  api.events.on('session:started', efim.settle)
  api.events.on('interior:changed', ({ id }) => void (id ?? efim.settle()))
  api.events.on('lighthouse:quest', ({ id }) => {
    if (id === NIGHT) efim.settle()
  })

  const credits = setupCredits(api, { state: d.state, author: d.cfg.night.author })
  /** Капа still has something to say of getting ready for it: she says it before the night, or not at all. */
  const waiting = () => !!api.services.find('scenes:play') && d.state.value.story.scenes.some((s) => BEFORE.includes(s))
  const due = () => d.now() === NIGHT && d.evening() && outdoors()
  const gathering = setupGathering(api, { cfg: d.cfg.night, due, evening: d.evening, tower, post: efim.post })
  const held = () => {
    const { story } = d.state.value
    story.scenes = story.scenes.filter((s) => !BEFORE.includes(s))
    d.held()
  }
  const night = setupNight(api, { ...d, tower, gathering, efim, beam, lights, been: held, credits: credits.open })
  api.ui.slot('screen', () => <Dark veil={night.veil} running={night.running} begun={night.begun} lights={lights} />, { order: -1 })

  // at the tower: the night begins when the player says so; after it, one may see it again
  const at = { entity: 'lighthouse', priority: 56, anim: 'none' } as const
  api
    .registry('interactions')
    .register({ ...at, id: 'lighthouse:night', label: () => t('lh.night.start'), when: () => due() && !waiting(), run: () => void night.start(false) })
  api.registry('interactions').register({
    ...at,
    id: 'lighthouse:again',
    button: 'secondary',
    label: () => t('lh.night.again'),
    when: () => been() && d.evening() && outdoors() && !!api.services.find('scenes:play'),
    run: () => void night.start(true),
  })
  return { settle: efim.settle, credits: () => credits.open(), been }
}
