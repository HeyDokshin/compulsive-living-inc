/** Trying an outfit on in the atelier: a mood on the face, a walk on the spot, the light of an evening. */
import { signal, type PluginApi, type Signal } from '@sdk'
import { dressed } from './player'

export const MOODS = [
  ['neutral', 'Спокойно'],
  ['joy', 'Радость'],
  ['surprised', 'Удивление'],
] as const
export type Mood = (typeof MOODS)[number][0]

export interface Trying {
  readonly mood: Signal<Mood>
  readonly walking: Signal<boolean>
  readonly evening: Signal<boolean>
  /** Whose light can be changed for an evening's: the studio's, or that of where one stands (null: it is night there). */
  readonly light: 'studio' | 'here' | null
}

export function setupTrying(api: PluginApi, studio: () => { readonly inside: boolean; readonly dark: boolean }): Trying & { stop(): void } {
  const mood = signal<Mood>('neutral')
  const walking = signal(false)
  const evening = signal(false)
  /** The picture that has the mood on: another one (another body, a dye) has to be told anew. */
  let told: unknown = null
  api.systems.add({
    id: 'trying',
    phase: 'frame',
    run: () => {
      if (!walking.value && mood.value === 'neutral') return
      const p = dressed(api)
      if (!p) return
      // (the player's own system says every step that they stand)
      if (walking.value && p.biped) p.biped.speed = 1
      if (mood.value === 'neutral' || told === p.view) return
      told = p.view
      api.services.find('faces:control')?.mood(p, mood.value)
    },
  })
  const face = mood.subscribe((now) => {
    const p = dressed(api)
    told = p?.view
    if (p) api.services.find('faces:control')?.mood(p, now)
  })
  api.onDispose(face)
  return {
    mood,
    walking,
    evening,
    get light() {
      const { inside, dark } = studio()
      return inside ? 'studio' : dark ? null : 'here'
    },
    stop: () => {
      mood.value = 'neutral'
      walking.value = evening.value = false
    },
  }
}
