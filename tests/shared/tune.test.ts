import { expect, it } from 'vitest'
import { playTune } from '../../src/shared/tune'

it('plays the notes one after another, each at its own pitch', () => {
  const played: unknown[] = []
  playTune({ note: (n) => void played.push(n) }, [69, 81, 57], { wave: 'triangle', duration: 0.2, gain: 0.08, step: 0.1 })
  const sound = { wave: 'triangle', duration: 0.2, gain: 0.08, bus: 'sfx' }
  expect(played).toEqual([
    { ...sound, freq: 440, at: 0 },
    { ...sound, freq: 880, at: 0.1 },
    { ...sound, freq: 220, at: 0.2 },
  ])
})
