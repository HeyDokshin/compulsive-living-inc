/** What is worn on the chest in a clap: some clap further out (`clapOut`), or it would come out through their sleeves. */
import { Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cast, handOf, type Actor } from '../../helpers/cast'
import { covered } from '../../helpers/trunk'

vi.setConfig({ testTimeout: 60_000 })

/** How far in front of what is worn each one's hands stay at least (blocks): with the common clap it is by 0.02 to 0.05 less. */
const AHEAD: Record<string, number> = {
  'workshops:iya': 0.1,
  'workshops:lukyan': 0.075,
  'events:myata': 0.055,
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

  it('is made for those alone who ask for it', async () => {
    const [bruno] = await cast(['events:bruno'])
    expect([bruno!.anim.has('clap'), bruno!.anim.has('clapOut'), bruno!.anim.has('seatedClapOut')]).toEqual([true, false, false])
    expect(all.every(([, a]) => a.anim.has('clap'))).toBe(true)
  })

  it('the beads on the cords of a hood hang out from under the sleeves, whole', async () => {
    for (const light of [false, true]) {
      const [a] = await cast(['events:plyos'], light)
      const { position } = a!.skin.geometry.attributes
      const made = new Vector3()
      const beads = a!
        .corners((b) => /^spine00[23]$/.test(b))
        .filter((i) => {
          made.fromBufferAttribute(position!, i)
          return Math.abs(made.x) > 0.1 && Math.abs(made.x) < 0.16 && made.y > 0.765 && made.y < 0.83 && made.z > 0.27
        })
      const arms = a!.corners((b) => /arm/.test(b))
      const place = new Map(arms.map((corner, i) => [corner, i]))
      const { array } = a!.skin.geometry.index!
      const faces = Array.from({ length: array.length / 3 }, (_, f) => [0, 1, 2].map((k) => place.get(array[f * 3 + k]!))).filter((f) =>
        f.every((c) => c !== undefined),
      )
      a!.anim.gait(0)
      a!.play(0.6)
      a!.anim.once('clap')
      for (const wait of [0.33, 0.27]) {
        a!.play(wait)
        const at = (i: number) => a!.skin.localToWorld(a!.skin.getVertexPosition(i, new Vector3()))
        const sleeves = Float64Array.from(arms.flatMap((i) => at(i).toArray()))
        const seen = beads.filter((i) => !covered(at(i), sleeves, faces.flat() as number[]))
        expect(beads.length).toBeGreaterThan(20)
        expect(seen.length / beads.length, light ? 'light' : 'full').toBeGreaterThan(0.6)
      }
    }
  })
})
