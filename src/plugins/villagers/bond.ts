/** `villagers:bond`: the neighbours, for other plugins — who they are, how close, and where a scene needs them. */
import type { Entity, PluginApi, Signal } from '@sdk'
import type { VillagersConfig } from './config'
import { letterText } from './language'
import type { VillagerRegistries } from './registries'
import type { setupRoutine } from './routine'
import { befriend, hearts, remembered } from './talk'
import type { Bond, Resident, VillagerDef, VillagerState } from './types'

interface Deps extends Pick<VillagerRegistries, 'defs'>, Pick<ReturnType<typeof setupRoutine>, 'held' | 'put'> {
  cfg: VillagersConfig
  state: Signal<VillagerState>
  touch: () => void
  resident: (id: string) => Resident | undefined
  npcOf: (id: string) => Entity | undefined
  modelOf: (v: VillagerDef) => Parameters<PluginApi['ui']['portrait']>[0]
  moveIn: (v: VillagerDef) => boolean
  voice: Bond['voice']
}

export function setupBond(api: PluginApi, { cfg, defs, state, touch, resident, npcOf, modelOf, moveIn, voice, held, put }: Deps) {
  api.services.provide('villagers:bond', {
    get: (id) => {
      const r = resident(id)
      return r ? { hearts: hearts(r.points), met: r.met, since: r.since } : null
    },
    def: (id) => defs.get(id),
    letterText,
    voice,
    ids: () => Object.keys(state.value.residents),
    away: () => remembered(state.value.past),
    face: (id, px) => {
      const v = defs.get(id)
      return v ? api.ui.portrait(modelOf(v), { px }) : Promise.resolve('')
    },
    body: npcOf,
    respond: (id, fit) => {
      const r = resident(id)
      if (!r) return
      r.points = befriend(r.points, cfg.answerPoints[fit])
      touch()
    },
    hold: (id, on, at) => void (on ? held.set(id, at ?? null) : held.delete(id)),
    put,
    invite: (id) => {
      const v = defs.get(id)
      return !!v && !resident(id) && Object.keys(state.value.residents).length < (cfg.firstOverLimit ? cfg.mostResidents : cfg.maxResidents) && moveIn(v)
    },
  })
  api.events.on('session:started', () => held.clear())
}
