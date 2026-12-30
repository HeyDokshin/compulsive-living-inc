/**
 * The tune of the credits: written, not made up as the island's music is. It grows out of the lamp's own chime
 * (C E G C E) and comes round again for as long as the credits are open.
 */
import type { PluginApi } from '@sdk'

const BPM = 72
/** Beats of a bar; bars of the piece. */
const BAR = 4

/** A chord a bar (MIDI, the lowest is the bass's). */
const CHORDS = [
  [48, 60, 64, 67],
  [45, 60, 64, 69],
  [41, 60, 65, 69],
  [43, 59, 62, 67],
  [48, 60, 64, 67],
  [52, 59, 64, 67],
  [41, 57, 60, 65],
  [43, 59, 62, 65],
  [45, 60, 64, 69],
  [41, 60, 65, 69],
  [48, 60, 64, 67],
  [43, 59, 62, 67],
  [41, 57, 60, 65],
  [43, 59, 62, 65],
  [48, 60, 64, 67],
  [48, 60, 64, 67],
]

/** The melody: beat of its bar, note, length in beats. */
const MELODY: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [
    [0, 72, 1],
    [1, 76, 1],
    [2, 79, 2],
  ],
  [
    [0, 84, 1.5],
    [1.5, 83, 0.5],
    [2, 81, 2],
  ],
  [
    [0, 81, 1],
    [1, 79, 1],
    [2, 77, 1],
    [3, 76, 1],
  ],
  [[0, 74, 3]],
  [
    [0, 72, 1],
    [1, 76, 1],
    [2, 79, 2],
  ],
  [
    [0, 83, 1.5],
    [1.5, 81, 0.5],
    [2, 79, 2],
  ],
  [
    [0, 77, 1],
    [1, 76, 1],
    [2, 74, 1],
    [3, 72, 1],
  ],
  [[0, 74, 3]],
  [
    [0, 81, 1.5],
    [1.5, 79, 0.5],
    [2, 76, 2],
  ],
  [
    [0, 77, 1],
    [1, 79, 1],
    [2, 81, 2],
  ],
  [
    [0, 79, 1.5],
    [1.5, 76, 0.5],
    [2, 72, 2],
  ],
  [
    [0, 74, 1],
    [1, 76, 1],
    [2, 74, 2],
  ],
  [
    [0, 72, 1],
    [1, 74, 1],
    [2, 77, 1],
    [3, 76, 1],
  ],
  [
    [0, 74, 1.5],
    [1.5, 72, 0.5],
    [2, 71, 2],
  ],
  [[0, 72, 4]],
  [],
]

export interface TuneNote {
  /** Beats from the beginning. */
  at: number
  midi: number
  length: number
  voice: 'pad' | 'bass' | 'bell'
}

/** Every note of the piece in its order, and how long it is (beats). */
export const LENGTH = CHORDS.length * BAR
export const NOTES: readonly TuneNote[] = CHORDS.flatMap((chord, bar): TuneNote[] => [
  ...chord.slice(1).map((midi) => ({ at: bar * BAR, midi, length: BAR, voice: 'pad' as const })),
  { at: bar * BAR, midi: chord[0]!, length: 1.6, voice: 'bass' },
  { at: bar * BAR + 2, midi: chord[0]!, length: 1.6, voice: 'bass' },
  ...MELODY[bar]!.map(([at, midi, length]) => ({ at: bar * BAR + at, midi, length, voice: 'bell' as const })),
]).sort((a, b) => a.at - b.at)

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Notes are given to the sound this long before their time (s): frames come unevenly. */
const AHEAD = 0.4

/** Plays while `on()`; asked every frame. */
export function tunePlayer(audio: Pick<PluginApi['audio'], 'note' | 'time' | 'ready'>) {
  const beat = 60 / BPM
  let begun: number | null = null
  let next = 0
  return (on: boolean): void => {
    if (!on || !audio.ready) return void (begun = null)
    if (begun === null) {
      begun = audio.time + 0.5
      next = 0
    }
    for (;;) {
      const n = NOTES[next % NOTES.length]!
      const at = begun + (Math.floor(next / NOTES.length) * LENGTH + n.at) * beat - audio.time
      if (at > AHEAD) return
      next++
      // (a tab that was away: what should have sounded meanwhile does not all sound at once)
      if (at < -0.1) continue
      const duration = n.length * beat
      const freq = hz(n.midi)
      if (n.voice === 'pad') audio.note({ at, wave: 'triangle', freq, attack: 0.5, duration, gain: 0.026, filter: { type: 'lowpass', freq: 1100, q: 0.7 } })
      else if (n.voice === 'bass') audio.note({ at, wave: 'sine', freq, attack: 0.02, duration, gain: 0.07 })
      else {
        audio.note({ at, wave: 'sine', freq, attack: 0.006, duration: Math.max(0.9, duration), gain: 0.07 })
        audio.note({ at, wave: 'sine', freq: freq * 2, attack: 0.006, duration: 0.4, gain: 0.016 })
      }
    }
  }
}
