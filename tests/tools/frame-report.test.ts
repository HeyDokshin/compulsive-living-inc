/** What `npm run frame` makes of its numbers: the middle of the rounds, how far they lie apart, and one run against another. */
import { describe, expect, it } from 'vitest'
import { compare, median, spread, summary, unlike } from '../../tools/frameReport.mjs'

const scene = (quality: string, spot: string, ms: number, more = {}) => ({
  quality,
  spot,
  ms,
  spread: 0.01,
  buffer: [2309, 1299] as [number, number],
  calls: 200,
  triangles: 1_000_000,
  ...more,
})
const run = (scenes: ReturnType<typeof scene>[], cpu = 'Apple M1') => ({ cpu, chrome: '159.0', commit: 'abc', version: '1.0.0', scenes })

describe('the numbers of a frame', () => {
  it('takes the middle, so that one slow round does not count', () => {
    expect(median([20, 21, 90])).toBe(21)
    expect(median([20, 22])).toBe(21)
    expect(median([])).toBe(0)
  })

  it('tells how far the rounds lie apart, as a share of their middle, without the furthest one', () => {
    expect(spread([20, 20, 20])).toBe(0)
    expect(spread([19, 20, 21])).toBeCloseTo(0.05)
    expect(spread([20, 40])).toBeCloseTo(2 / 3)
    // (one round in five that something else got in the way of)
    expect(spread([20, 20, 20.2, 20.2, 35])).toBeCloseTo(0.01)
  })

  it('says how much shorter a frame is without a part, round by round: the machine may have grown slower between them', () => {
    const { ms, parts } = summary([40, 44, 48], { ao: [36, 40, 44] })
    expect(ms).toBe(44)
    expect(parts['ao']).toEqual({ ms: 40, saves: 4 })
  })
})

describe('one run against another', () => {
  it('pairs the scenes and tells the change', () => {
    const rows = compare(run([scene('high', 'forest', 60), scene('high', 'village', 50)]), run([scene('high', 'village', 40), scene('high', 'forest', 61)]))
    expect(rows.map((r) => [r.scene, r.before, r.after, r.ms])).toEqual([
      ['high forest', 60, 61, 1],
      ['high village', 50, 40, -10],
    ])
    expect(rows[1]!.share).toBeCloseTo(-0.2)
  })

  it('takes a change within the noise for none', () => {
    const rows = compare(run([scene('high', 'forest', 60), scene('high', 'village', 50)]), run([scene('high', 'forest', 61.5), scene('high', 'village', 48)]))
    expect(rows.map((r) => r.told)).toEqual([false, true])
  })

  it('leaves out a scene only one of them has, and says so', () => {
    const [a, b] = [run([scene('high', 'forest', 60)]), run([scene('medium', 'forest', 30)])]
    expect(compare(a, b)).toEqual([])
    expect(unlike(a, b)).toEqual(['measured only before: high forest', 'measured only after: medium forest'])
  })

  it('says what makes the two not comparable', () => {
    const a = run([scene('high', 'forest', 60)])
    expect(unlike(a, a)).toEqual([])
    expect(unlike(a, run([scene('high', 'forest', 60)], 'Apple M5 Pro'))).toHaveLength(1)
    const power = { source: 'AC Power', low: false }
    expect(unlike({ ...a, power }, { ...a, power: { source: 'Battery Power', low: true } })).toEqual(['on AC Power, then on Battery Power, saving it'])
    expect(unlike(a, { ...a, power })).toEqual([])
    expect(unlike(run([scene('high', 'forest', 60, { residents: 3 })]), run([scene('high', 'forest', 60, { residents: 12 })]))[0]).toContain('12')
    // (fewer pixels are the point of a task, and yet they must be seen)
    expect(unlike(a, run([scene('high', 'forest', 40, { buffer: [1633, 919] })]))[0]).toContain('1633')
    expect(unlike(a, run([scene('high', 'forest', 60, { triangles: 1_030_000 })]))).toEqual([])
    expect(unlike(a, run([scene('high', 'forest', 60, { triangles: 600_000 })]))[0]).toContain('triangles')
  })
})
