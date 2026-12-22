/** What happens by chance on an island: a row for each plugin, from the island's seed, saved with it. */
import { expect, it } from 'vitest'
import { RandomStreams } from '../../../src/engine/util/RandomStreams'

const row = (r: () => number, n = 5) => Array.from({ length: n }, () => r())

function streams(seed: number) {
  const s = new RandomStreams()
  s.reset(seed)
  return s
}

it('the same seed and name give the same row; another seed or another name, another', () => {
  const a = row(streams(7).stream('garden'))
  expect(row(streams(7).stream('garden'))).toEqual(a)
  expect(row(streams(8).stream('garden'))).not.toEqual(a)
  expect(row(streams(7).stream('nature'))).not.toEqual(a)
  expect(a.every((n) => n >= 0 && n < 1)).toBe(true)
})

it("one plugin asking does not move another's row", () => {
  const alone = row(streams(7).stream('garden'))
  const s = streams(7)
  const busy = s.stream('villagers')
  const garden = s.stream('garden')
  const mixed = Array.from({ length: 5 }, () => (busy(), busy(), garden()))
  expect(mixed).toEqual(alone)
})

it('a save keeps where each row has got to, and a new island starts them again', () => {
  const s = streams(7)
  const garden = s.stream('garden')
  const whole = row(streams(7).stream('garden'), 8)
  row(garden, 3)
  const saved = structuredClone(s.save())
  const later = streams(99)
  later.load(saved)
  expect(row(later.stream('garden'), 5)).toEqual(whole.slice(3))
  // the plugin keeps its `api.random` across islands: the same object, a new row
  s.reset(7)
  expect(row(garden, 8)).toEqual(whole)
  expect(s.stream('garden')).toBe(garden)
})

it('picks, chances, ranges and whole numbers come from the same row', () => {
  const r = streams(3).stream('t')
  const plain = row(streams(3).stream('t'), 4)
  expect(r.pick(['a', 'b', 'c', 'd'])).toBe(['a', 'b', 'c', 'd'][Math.floor(plain[0]! * 4)])
  expect(r.chance(0.5)).toBe(plain[1]! < 0.5)
  expect(r.range(10, 20)).toBeCloseTo(10 + plain[2]! * 10)
  expect(r.int(6)).toBe(Math.floor(plain[3]! * 6))
  expect(r.pick([])).toBeUndefined()
})
