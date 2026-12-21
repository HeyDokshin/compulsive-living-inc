/** Keepsakes: one piece of decor for each finished hall and research chain (pure, tested in tests/plugins/museum/museum.test.ts). */
import { z, type RegistryEntry } from '@sdk'

export interface KeepsakeDef extends RegistryEntry {
  /** The hall (all its exhibits) or the research chain it is given for. */
  goal: string
  /** The item given. */
  item: string
}

export const KeepsakeSchema = z.looseObject({ id: z.string(), goal: z.string(), item: z.string() })

/** Keepsake id → the day it was given. */
export type KeepsakeState = Record<string, number>

export function loadKeepsakes(raw: unknown): KeepsakeState {
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)))
}

/** Give it once. `give` says whether it fitted in the pockets: if not, it waits at the desk. */
export function claimKeepsake(state: KeepsakeState, k: KeepsakeDef, done: boolean, give: () => boolean, day: number): 'given' | 'had' | 'locked' | 'full' {
  if (k.id in state) return 'had'
  if (!done) return 'locked'
  if (!give()) return 'full'
  state[k.id] = day
  return 'given'
}
