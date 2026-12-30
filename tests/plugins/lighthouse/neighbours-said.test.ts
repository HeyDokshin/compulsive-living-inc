/** What the neighbours say of the night of the lighthouse: each has something of their own, and in their own voice in both languages. */
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { setLocale, t } from '../../../src/engine/i18n/i18n'
import '../../../src/plugins/lighthouse/finaleStrings'
import '../../../src/plugins/lighthouse/nightStrings'
import en from '../../../src/plugins/villagers/neighbours.en.json'
import guestData from '../../../content/lighthouse/lighthouse.guests.json5?raw'
import lineData from '../../../content/lighthouse/villagers.lines.json5?raw'

const packs = import.meta.glob<string>('../../../content/**/villagers.villagers*.json5', { eager: true, query: '?raw', import: 'default' })
const entries = <T>(raw: string): T[] => {
  const all = JSON5.parse(raw) as T[] | { entries: T[] }
  return Array.isArray(all) ? all : all.entries
}
const neighbours = Object.values(packs).flatMap((raw) => entries<{ id: string; phrase: string }>(raw))
const guests = entries<{ villager: string; say: string; gives: string }>(guestData)
const lines = entries<{ villager?: string; when: { flag: string }; lines: string[] }>(lineData)
const english = en as Record<string, string>
const inEnglish = (key: string) => {
  setLocale('en')
  const said = t(key)
  setLocale('ru')
  return said
}
/** Its Russian has their word: so must its English. */
const own = (phrase: string, ru: string, said: string) => !ru.toLowerCase().includes(phrase) || said.toLowerCase().includes(english[phrase]!)

describe('the neighbours and the night of the lighthouse', () => {
  it('are all told of', () => {
    expect(neighbours.length).toBeGreaterThan(20)
    expect(guests.map((g) => g.villager).sort()).toEqual(neighbours.map((n) => n.id).sort())
  })
  it.each(neighbours.map((n) => [n.id, n.phrase] as const))('%s remembers Efim in their own way', (id, phrase) => {
    const mine = lines.filter((l) => l.villager === id)
    expect(mine.map((l) => l.when.flag)).toEqual(['lighthouse:was'])
    for (const ru of mine.flatMap((l) => l.lines)) {
      expect(english[ru]).toBeDefined()
      expect(own(phrase, ru, english[ru]!)).toBe(true)
    }
  })
  it.each(neighbours.map((n) => [n.id, n.phrase] as const))('%s keeps their own word when called, and on the night', (id, phrase) => {
    const g = guests.find((x) => x.villager === id)!
    for (const key of [g.say, g.gives]) expect(own(phrase, t(key), inEnglish(key)) || inEnglish(key)).toBe(true)
  })
})
