/** The sell box's lid goes up with its window and shuts after it. */
import { expect, it } from 'vitest'
import { setupLid } from '../../../src/plugins/economy/lid'

it('is up while one looks into the box, and lies on it otherwise, never in it', () => {
  const openId = { value: null as string | null }
  const seen: number[] = []
  let run = (_: { dt: number }) => {}
  const api = {
    entities: { query: () => [{}] },
    systems: { add: (s: { run: typeof run }) => void (run = s.run) },
    ui: { openId },
    render: { views: { turn: (_e: object, _part: string, x: number) => void seen.push(x) } },
  }
  setupLid(api as never, { lid: 0.8, lidBeats: 1.5, lidRings: 0.35 }, 'economy:sell')
  const wait = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) run({ dt: 1 / 60 })
  }
  wait(1)
  expect(seen).toEqual([])
  openId.value = 'economy:sell'
  wait(3)
  expect(seen.at(-1)).toBeCloseTo(-0.8)
  openId.value = 'economy:other'
  wait(3)
  expect(seen.at(-1)).toBeCloseTo(0)
  expect(Math.max(...seen)).toBeLessThanOrEqual(0)
  // (shut, it is left alone)
  const n = seen.length
  wait(1)
  expect(seen.length).toBe(n)
})
