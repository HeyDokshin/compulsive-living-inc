/** The walks shared out among CI runners by how long each takes (tools/e2eLanes.mjs, test.yml's Play). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fallbackSeconds, packLanes, parseList, readReport } from '../../tools/e2eLanes.mjs'

const durations: Record<string, Record<string, number>> = JSON.parse(readFileSync(new URL('../e2e/durations.json', import.meta.url), 'utf8'))

describe('e2e lanes', () => {
  it('reads the walks Playwright lists, without the line numbers', () => {
    const text =
      'Listing tests:\n  [chromium] › hands.e2e.ts:277:3 › digging in winter: a spot\n  [chromium] › a.e2e.ts:3:1 › group › one\nTotal: 2 tests in 2 files\n'
    expect(parseList(text)).toEqual(['hands.e2e.ts › digging in winter: a spot', 'a.e2e.ts › group › one'])
  })

  it('gives every walk to exactly one lane, the same way each time', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'new']
    const seconds = { a: 400, b: 300, c: 200, d: 100, e: 1 }
    const lanes = packLanes(ids, seconds, 3)
    expect(lanes.flatMap((lane) => lane.ids).sort()).toEqual([...ids].sort())
    expect(packLanes([...ids].reverse(), seconds, 3)).toEqual(lanes)
    // more lanes than walks: the rest stay empty
    expect(packLanes(['a'], seconds, 3).map((lane) => lane.ids.length)).toEqual([1, 0, 0])
  })

  it('weighs a walk nobody has timed as the middle one', () => {
    expect(fallbackSeconds({ a: 400, b: 300, c: 1 })).toBe(300)
    expect(fallbackSeconds({})).toBe(0)
    const lanes = packLanes(['a', 'new'], { a: 400, b: 300, c: 1 }, 2)
    expect(lanes.map((lane) => lane.seconds)).toEqual([400, 300])
  })

  it('puts the longest walk first and keeps the lanes level', () => {
    const lanes = packLanes(['a', 'b', 'c', 'd'], { a: 400, b: 300, c: 200, d: 100 }, 2)
    expect(lanes).toEqual([
      { ids: ['a', 'd'], seconds: 500 },
      { ids: ['b', 'c'], seconds: 500 },
    ])
  })

  it('keeps every lane of the pull request walks close to the longest walk', () => {
    // the lane counts of .github/workflows/test.yml: no lane much over the one walk that cannot be split
    for (const [project, count] of [
      ['chromium', 9],
      ['webkit', 3],
    ] as const) {
      const seconds = durations[project] ?? {}
      const lanes = packLanes(Object.keys(seconds), seconds, count)
      const longest = Math.max(...Object.values(seconds))
      const total = Object.values(seconds).reduce((sum, s) => sum + s, 0)
      expect(Math.max(...lanes.map((lane) => lane.seconds))).toBeLessThanOrEqual(Math.max(longest, total / count) * 1.1)
    }
  })

  it('reads the seconds and the second tries out of a report', () => {
    const report = {
      suites: [
        {
          title: 'a.e2e.ts',
          specs: [
            { title: 'one', file: 'a.e2e.ts', tests: [{ projectName: 'chromium', status: 'expected', results: [{ status: 'passed', duration: 61_400 }] }] },
            { title: 'off', file: 'a.e2e.ts', tests: [{ projectName: 'webkit', status: 'skipped', results: [{ status: 'skipped', duration: 0 }] }] },
            { title: 'red', file: 'a.e2e.ts', tests: [{ projectName: 'chromium', status: 'unexpected', results: [{ status: 'failed', duration: 9000 }] }] },
          ],
          suites: [
            {
              title: 'group',
              specs: [
                {
                  title: 'two',
                  file: 'a.e2e.ts',
                  tests: [
                    {
                      projectName: 'chromium',
                      status: 'flaky',
                      results: [
                        { status: 'failed', duration: 5000 },
                        { status: 'passed', duration: 30_000 },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }
    expect(readReport(report)).toEqual({
      seconds: { chromium: { 'a.e2e.ts › one': 61, 'a.e2e.ts › group › two': 30 }, webkit: { 'a.e2e.ts › off': 0 } },
      flaky: ['[chromium] a.e2e.ts › group › two'],
    })
  })
})
