/** How the walks are shared out among CI runners: by how long each takes, not by the order of the files. */
import { describe, expect, it } from 'vitest'
import { grepFor, measured, shares } from '../../tools/e2e-shares.mjs'

const walks = ['a › long', 'a › short', 'b › middle', 'c › new', 'd › tiny']
const seconds = { 'a › long': 400, 'a › short': 100, 'b › middle': 250, 'd › tiny': 1 }
const total = (share: string[], unknown = 300): number => share.reduce((sum, key) => sum + (seconds[key as keyof typeof seconds] ?? unknown), 0)

describe('shares of the walks', () => {
  it('gives every walk to exactly one runner', () => {
    const out = shares(walks, seconds, 3)
    expect(out).toHaveLength(3)
    expect(out.flat().sort()).toEqual([...walks].sort())
  })

  it('keeps the slowest runner close to the longest walk, where the order of the files would not', () => {
    const out = shares(walks, seconds, 3)
    expect(Math.max(...out.map((share) => total(share)))).toBe(400)
  })

  it('counts a walk nobody has timed as a long one, so that it does not pile up with others', () => {
    const out = shares(walks, seconds, 3)
    expect(out.find((share) => share.includes('c › new'))).not.toContain('a › long')
  })

  it('is the same on every runner, whatever order the walks are listed in', () => {
    expect(shares([...walks].reverse(), seconds, 3)).toEqual(shares(walks, seconds, 3))
  })

  it('leaves a runner with nothing when there are fewer walks than runners', () => {
    expect(shares(['a › long'], seconds, 3)).toEqual([['a › long'], [], []])
  })

  it('picks walks by their titles, whatever signs are in them', () => {
    const grep = new RegExp(grepFor(['hands.e2e.ts › digging (in winter): by key + click', 'x › a|b']))
    expect(grep.test('chromium tests/e2e/hands.e2e.ts digging (in winter): by key + click')).toBe(true)
    expect(grep.test('chromium tests/e2e/hands.e2e.ts digging (in summer): by key + click')).toBe(false)
    expect(grep.test('chromium x a|b')).toBe(true)
    expect(grep.test('chromium x a')).toBe(false)
  })

  it('reads the seconds and the second tries out of a run report', () => {
    const one = (projectName: string, status: string, ...results: Array<[string, number]>) => ({
      projectName,
      status,
      results: results.map(([status, duration]) => ({ status, duration })),
    })
    const report = {
      suites: [
        {
          specs: [
            { title: 'one', file: 'a.e2e.ts', tests: [one('chromium', 'expected', ['passed', 61_400]), one('webkit', 'skipped', ['skipped', 0])] },
            { title: 'red', file: 'a.e2e.ts', tests: [one('chromium', 'unexpected', ['failed', 9000], ['failed', 9000])] },
          ],
          suites: [{ specs: [{ title: 'two', file: 'a.e2e.ts', tests: [one('chromium', 'flaky', ['failed', 5000], ['passed', 30_000])] }] }],
        },
      ],
    }
    expect(measured(report)).toEqual({
      seconds: { chromium: { 'a.e2e.ts › one': 61, 'a.e2e.ts › two': 30 }, webkit: { 'a.e2e.ts › one': 0 } },
      secondTry: ['a.e2e.ts › two'],
    })
  })
})
