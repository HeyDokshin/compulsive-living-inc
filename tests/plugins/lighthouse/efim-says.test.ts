/** Which words Efim has at the door: for the hour and the weather first, and not the same again. */
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { nextLine, type EfimLine, type Moment } from '../../../src/plugins/lighthouse/efimSays'
import data from '../../../content/lighthouse/lighthouse.efim.json5?raw'
import types from '../../../content/weather/weather.types.json5?raw'

const entries = <T>(raw: string) => (JSON5.parse(raw) as { entries: T[] }).entries
const LINES = entries<EfimLine>(data)
const NOON: Moment = { hour: 12, weather: 'weather:clear', season: 'summer', day: 7 }
const own: EfimLine[] = [
  { id: 'a', text: 'a' },
  { id: 'b', text: 'b' },
  { id: 'night', text: 'n', when: { hours: [22, 5] } },
  { id: 'rain', text: 'r', when: { weather: ['weather:rain'] } },
]
const say = (now: Moment, times: number, said: string[] = []) => Array.from({ length: times }, () => nextLine(own, now, said)?.id)

describe('Efim says', () => {
  it('what fits the moment first, then what fits any', () => {
    expect(
      say({ ...NOON, hour: 23, weather: 'weather:rain' }, 4)
        .slice(0, 2)
        .sort(),
    ).toEqual(['night', 'rain'])
    expect(say({ ...NOON, hour: 3 }, 3)[0]).toBe('night')
    expect(new Set(say(NOON, 2))).toEqual(new Set(['a', 'b']))
  })
  it('nothing twice in a row, and all of it before anything again', () => {
    for (let day = 0; day < 5; day++) {
      const all = say({ ...NOON, day, hour: 23 }, 30)
      for (let i = 1; i < all.length; i++) expect(all[i]).not.toBe(all[i - 1])
      expect(new Set(all.slice(0, 3)).size).toBe(3)
    }
  })
  it('the only thing there is, again and again; nothing when nothing fits', () => {
    const one = [own[0]!]
    const said: string[] = []
    expect([nextLine(one, NOON, said)?.id, nextLine(one, NOON, said)?.id]).toEqual(['a', 'a'])
    expect(nextLine([own[2]!], NOON, [])).toBeNull()
  })
  it('something at every hour, in every weather there is', () => {
    const weathers = (JSON5.parse(types) as Array<{ id: string }>).map((w) => w.id)
    for (const l of LINES) for (const w of l.when?.weather ?? []) expect(weathers).toContain(w)
    for (let hour = 0; hour < 24; hour++) for (const weather of [null, ...weathers]) expect(nextLine(LINES, { ...NOON, hour, weather }, [])?.when).toBeDefined()
  })
})
