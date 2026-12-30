/**
 * What the night of the lighthouse leaves on the cape: the garland on the tower, a warmer light, Efim by the door. All of
 * it follows from the quests done, so a quest a later version adds puts none of it out.
 */
import type { Entity, PluginApi, Signal } from '@sdk'
import type { Cfg } from './config'
import type { Opens, Saved } from './defs'
import { setupEfim } from './efim'
import { hangFestive } from './festive'
import { lightBeam } from './light'

/** The quests of the last chapter: the garland is hung, the night has been. */
export const GARLAND = 'lighthouse:f3_garland'
export const NIGHT = 'lighthouse:f3_night'

interface Deps {
  cfg: Cfg
  state: Signal<Saved>
  evening(): boolean
  opened(what: Opens): boolean
  /** The lighthouse as it stands. */
  tower(): Entity | undefined
}

export function setupAfterNight(api: PluginApi, d: Deps) {
  const done = (quest: string) => d.state.value.story.done.includes(quest)
  const site = () => d.state.value.sites.lighthouse
  const been = () => done(NIGHT)
  lightBeam(api, d.cfg, () => (d.opened('light') ? site() : null), d.evening, been)
  hangFestive(api, d.cfg.festive, { where: () => (been() || done(GARLAND) ? site() : null), lit: () => been() && d.evening() })
  const efim = setupEfim(api, { cfg: d.cfg.efim, home: been, tower: () => (api.interiors.current === null ? d.tower() : undefined) })
  // (the island is laid out by then: the lighthouse listens to these first)
  api.events.on('session:started', efim.settle)
  api.events.on('interior:changed', ({ id }) => void (id ?? efim.settle()))
  api.events.on('lighthouse:quest', ({ id }) => {
    if (id === NIGHT) efim.settle()
  })
  return efim
}
