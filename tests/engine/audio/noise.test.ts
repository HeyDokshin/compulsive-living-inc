/** The noise of a sound (thunder, cicadas, leaves) is heard for as long as it is written, though the noise kept to play is a second long. */
import { readdirSync, readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { expect, it, vi } from 'vitest'
import { Audio } from '../../../src/engine/audio/Audio'
import { SoundDefSchema } from '../../../src/engine/audio/defs'
import { Registry } from '../../../src/engine/registry/Registry'

/** A source of the noise: when it was told to begin and end, and how it plays. */
interface Source {
  buffer: { duration: number }
  loop: boolean
  playbackRate: { value: number }
  from: number
  to: number
}

function listening() {
  const sources: Source[] = []
  const param = () => ({ value: 1, setTargetAtTime() {}, setValueAtTime() {}, exponentialRampToValueAtTime() {} })
  const node = () => ({ gain: param(), delayTime: param(), frequency: param(), Q: param(), type: '', connect: (to: object) => to, disconnect() {} })
  class Context {
    state = 'running'
    currentTime = 0
    sampleRate = 100
    destination = {}
    createGain = node
    createDelay = node
    createBiquadFilter = node
    createOscillator = () => ({ ...node(), start() {}, stop() {} })
    createBuffer = (_channels: number, length: number, rate: number) => ({ duration: length / rate, getChannelData: () => new Float32Array(length) })
    createBufferSource = () => {
      const s = {
        ...node(),
        buffer: { duration: 0 },
        loop: false,
        playbackRate: { value: 1 },
        from: 0,
        to: 0,
        start: (at: number) => void (s.from = at),
        stop: (at: number) => void (s.to = at),
      }
      sources.push(s)
      return s
    }
    resume = async () => {}
    close = async () => {}
  }
  const on: Record<string, () => void> = {}
  vi.stubGlobal('AudioContext', Context)
  vi.stubGlobal('window', { addEventListener: (name: string, fn: () => void) => (on[name] = fn), removeEventListener() {} })
  const sounds = new Registry<never>('sounds')
  const audio = new Audio(sounds as never, { muted: false, master: 1, sfx: 1, ui: 1, ambient: 1, music: 1, hearingRange: 20, echoDelay: 0.1, echoTail: 0.3 })
  on.pointerdown!() // the first touch starts the sound
  return { audio, sounds, sources }
}

it('every noise of the content plays to the end of its fade', () => {
  vi.useFakeTimers()
  try {
    const { audio, sounds, sources } = listening()
    const cut: string[] = []
    let long = 0
    for (const pack of readdirSync('content')) {
      let file: string
      try {
        file = readFileSync(`content/${pack}/sounds.json5`, 'utf8')
      } catch {
        continue // (a pack without sounds of its own)
      }
      const read = JSON5.parse(file) as object[] | { entries: object[] }
      for (const raw of Array.isArray(read) ? read : read.entries) {
        const def = SoundDefSchema.parse(raw)
        sounds.register({ ...def, pitchJitter: 0 } as never, 'test')
        sources.length = 0
        audio.play(def.id)
        for (const s of sources) {
          const written = s.to - s.from
          if (written > s.buffer.duration) long++
          if (!s.loop && s.buffer.duration / s.playbackRate.value < written)
            cut.push(`${def.id}: ${written.toFixed(2)} s written, ${s.buffer.duration} s heard`)
        }
      }
    }
    expect(long).toBeGreaterThan(0)
    expect(cut).toEqual([])
  } finally {
    vi.useRealTimers()
  }
})
