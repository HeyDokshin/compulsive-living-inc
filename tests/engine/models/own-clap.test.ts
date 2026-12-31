/** Those whose clap is their own: further from the chest, or their sleeves go through what they wear on it. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cast, handOf, type Actor } from '../../helpers/cast'

vi.setConfig({ testTimeout: 60_000 })

/** How far in front of what is worn each one's hands stay at least (blocks): with the common clap it is by 0.02 to 0.05 less. */
const AHEAD: Record<string, number> = {
  'workshops:iya': 0.1,
  'workshops:lukyan': 0.075,
  'events:myata': 0.055,
  'events:plyos': 0.03,
  'villagers:khlyastik': 0.005,
  'museum:mira': 0.02,
}
let all: [string, Actor][] = []
beforeAll(async () => {
  for (const light of [false, true]) for (const a of await cast(Object.keys(AHEAD), light)) all.push([`${a.id}, ${light ? 'light' : 'full'}`, a])
}, 60_000)
afterAll(() => {
  all = []
  vi.unstubAllGlobals()
})

/** How far the hands are in front of all that is worn on the chest (blocks); one faces +z. */
const ahead = (a: Actor) => {
  const front = Math.max(...a.points((b) => /^spine00[123]$/.test(b)).map((p) => p.z))
  const hands = [...handOf(a, 'R'), ...handOf(a, 'L')].map((p) => p.z)
  return hands.reduce((sum, z) => sum + z, 0) / hands.length - front
}

describe('a clap in front of what one wears', () => {
  it.each([
    ['clap', 'gait', Object.keys(AHEAD)],
    ['seatedClap', 'seated', ['museum:mira']],
  ] as const)('%s', (move, from, who) => {
    for (const [name, a] of all.filter(([, a]) => who.some((id) => id === a.id))) {
      if (from === 'seated') a.anim.loop('seated')
      else a.anim.gait(0)
      a.play(0.6)
      a.anim.once(move)
      a.play(0.3)
      let near = Infinity
      for (let t = 0.3; t < 0.8; t += 0.05, a.play(0.05)) near = Math.min(near, ahead(a))
      expect(near, name).toBeGreaterThan(AHEAD[a.id]!)
      a.play(1)
    }
  })
})
