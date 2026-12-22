/** A sound from a file leaves the audio graph when it has played out (or did not load): nothing piles up on the bus. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Audio } from '../../../src/engine/audio/Audio'
import { Registry } from '../../../src/engine/registry/Registry'

/** Just enough of Web Audio: nodes that count who is connected to a bus. */
function fakeContext() {
  const connected = new Set<object>()
  const sources: Array<{ onended: (() => void) | null }> = []
  const param = () => ({ value: 0, setTargetAtTime: () => {} })
  const node = () => {
    const n = {
      gain: param(),
      delayTime: param(),
      frequency: param(),
      type: '',
      connect: (to: object) => (connected.add(n), to),
      disconnect: () => void connected.delete(n),
    }
    return n
  }
  class Context {
    state = 'running'
    currentTime = 0
    sampleRate = 8
    destination = {}
    createGain = node
    createDelay = node
    createBiquadFilter = node
    createBuffer = () => ({ getChannelData: () => new Float32Array(8) })
    createBufferSource = () => {
      const src = { ...node(), buffer: null, playbackRate: param(), onended: null as (() => void) | null, start: () => {} }
      sources.push(src)
      return src
    }
    decodeAudioData = async () => ({})
    resume = async () => {}
    close = async () => {}
  }
  return { Context, connected, sources }
}

const settings = { muted: false, master: 1, sfx: 1, ui: 1, ambient: 1, music: 1, hearingRange: 20, echoDelay: 0.1, echoTail: 0.3 }

function audio(fetch: () => Promise<unknown>) {
  const fake = fakeContext()
  const listeners: Record<string, () => void> = {}
  vi.stubGlobal('AudioContext', fake.Context)
  vi.stubGlobal('window', { addEventListener: (name: string, fn: () => void) => (listeners[name] = fn), removeEventListener: () => {} })
  vi.stubGlobal('fetch', fetch)
  const sounds = new Registry<never>('sounds')
  sounds.register({ id: 'test:bell', url: 'bell.ogg', bus: 'sfx', volume: 1, cooldown: 0, pitchJitter: 0, layers: [] } as never, 'test')
  const a = new Audio(sounds as never, settings)
  listeners.pointerdown!() // the first touch starts the sound
  return { a, ...fake }
}

afterEach(() => vi.unstubAllGlobals())

describe('a sound from a file', () => {
  it('is on its bus while it plays and off it when it ends', async () => {
    const g = audio(async () => ({ arrayBuffer: async () => new ArrayBuffer(8) }))
    const idle = g.connected.size
    g.a.play('test:bell')
    await vi.waitFor(() => expect(g.sources).toHaveLength(1))
    expect(g.connected.size).toBe(idle + 2) // its gain and the source
    g.sources[0]!.onended!()
    expect(g.connected.size).toBe(idle + 1) // (the source goes with its buffer; the gain no longer hangs on the bus)
  })

  it('that did not load leaves nothing behind', async () => {
    const g = audio(async () => {
      throw new Error('offline')
    })
    const idle = g.connected.size
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    g.a.play('test:bell')
    await vi.waitFor(() => expect(g.connected.size).toBe(idle))
    expect(g.sources).toHaveLength(0)
    quiet.mockRestore()
  })
})
