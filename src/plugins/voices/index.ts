/**
 * The voices of everyone who talks. Three ways, chosen in the settings: speech — syllables
 * synthesized as the line types out, like a language nobody knows (`@shared/babble` takes the line apart,
 * here it is sung: a buzz through two resonances and a puff or a tap before it); plain notes; or
 * nothing. Every dialogue gets it through `voiceBlip` of the SDK. No sound files: works offline.
 */
import { registerStrings, definePlugin, z } from '@sdk'
import { syllableAt } from '@shared/babble'

registerStrings('en', {
  Голоса: 'Voices',
  Речь: 'Speech',
  Звуки: 'Notes',
  Выключены: 'Off',
  'Речь — персонажи бормочут на своём языке. Звуки — короткие ноты, пока печатается реплика.':
    'Speech lets characters chatter in their own language. Notes play short tones as the text appears.',
})

export interface Voices {
  /** Letter `at` of a line has just been typed by someone with a voice of this pitch (Hz). */
  letter(pitch: number, at: number, text: string): void
}

declare module '@sdk' {
  interface Services {
    'voices:say': Voices
  }
}

const OPTION = 'voices:mode'

const Config = z.object({
  /** Loudness of the syllables and of the plain notes. */
  gain: z.number().min(0).max(1).default(0.32).meta({ step: 0.01 }),
  noteGain: z.number().min(0).max(0.5).default(0.05).meta({ label: 'note gain', step: 0.005 }),
  /** A speaking voice is this much lower than the note of the same character. */
  pitch: z.number().min(0.2).max(2).default(0.72).meta({ step: 0.02 }),
  /** How much the resonances move with the voice's height: small folk have small mouths. */
  mouth: z.number().min(0).max(1).default(0.35).meta({ step: 0.05 }),
  /** Seconds: a syllable, and the least time between two. */
  length: z.number().min(0.03).max(0.5).default(0.12).meta({ step: 0.005 }),
  gap: z.number().min(0.03).max(0.5).default(0.105).meta({ step: 0.005 }),
  /** How much the pitch wanders by chance. */
  jitter: z.number().min(0).max(0.5).default(0.07).meta({ step: 0.01 }),
  /** Loudness of the consonants. */
  breath: z.number().min(0).max(1).default(0.18).meta({ step: 0.01 }),
})

/** The pitch whose mouth is the size the resonances are written for (Hz). */
const MIDDLE = 280

export default definePlugin({
  id: 'voices',
  version: '0.1.0',
  description: 'Голоса персонажей: речь слогами, звуки или тишина',

  setup(api) {
    const cfg = api.config.define(Config)
    api.registry('options').register({
      id: OPTION,
      order: 21,
      label: 'Голоса',
      hint: 'Речь — персонажи бормочут на своём языке. Звуки — короткие ноты, пока печатается реплика.',
      choices: [
        ['speech', 'Речь'],
        ['notes', 'Звуки'],
        ['off', 'Выключены'],
      ],
      default: 'speech',
    })

    let spoke = -1
    const note = (pitch: number) =>
      api.audio.note({ wave: 'triangle', freq: pitch * (0.85 + Math.random() * 0.35), duration: 0.045, gain: cfg.noteGain, attack: 0.004, bus: 'ui' })

    const speak = (pitch: number, at: number, text: string) => {
      const s = syllableAt(text, at)
      const now = api.audio.time
      if (!s || (now >= spoke && now - spoke < cfg.gap)) return
      spoke = now
      const base = pitch * cfg.pitch
      const freq = base * s.tone * (1 + (Math.random() * 2 - 1) * cfg.jitter)
      const size = (base / MIDDLE) ** cfg.mouth
      const long = cfg.length * (s.last ? 1.5 : 1)
      const freqEnd = freq * (s.last ? 0.9 : 0.97)
      const start = s.start === 'none' ? 0 : s.start === 'hum' ? 0.02 : 0.03
      if (s.start === 'hiss')
        api.audio.note({
          wave: 'noise',
          attack: 0.012,
          duration: 0.05,
          gain: cfg.gain * cfg.breath,
          filter: { type: 'bandpass', freq: 4200 * size, q: 1.2 },
          bus: 'ui',
        })
      if (s.start === 'tap')
        api.audio.note({
          wave: 'noise',
          attack: 0.002,
          duration: 0.022,
          gain: cfg.gain * cfg.breath * 1.6,
          filter: { type: 'bandpass', freq: 1700 * size, q: 1 },
          bus: 'ui',
        })
      if (s.start === 'hum') api.audio.note({ wave: 'sine', freq: freq * 0.96, attack: 0.012, duration: 0.05, gain: cfg.gain * 0.35, bus: 'ui' })
      const tone = { freq, freqEnd, at: start, attack: 0.018, duration: long, bus: 'ui' as const }
      // the throat's own tone, and what the mouth makes of it
      api.audio.note({ ...tone, wave: 'triangle', gain: cfg.gain * 0.3 })
      api.audio.note({ ...tone, wave: 'sawtooth', gain: cfg.gain, filter: { type: 'bandpass', freq: s.f1 * size, q: 4 } })
      api.audio.note({ ...tone, wave: 'sawtooth', gain: cfg.gain * 0.55, filter: { type: 'bandpass', freq: s.f2 * size, q: 6 } })
    }

    api.services.provide('voices:say', {
      letter(pitch, at, text) {
        const mode = api.options.get(OPTION)
        if (mode === 'off' || !api.audio.ready) return
        if (mode === 'notes') {
          if (at % 2 === 1) note(pitch)
        } else if (text) speak(pitch, at, text)
        else speak(pitch, 1, 'ва')
      },
    })
  },
})
