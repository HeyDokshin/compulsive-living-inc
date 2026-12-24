/** Which house a neighbour lives in: one of the configured buildings, the same one every time for the same neighbour. */
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/villagers/config'
import { houseOf } from '../../../src/plugins/villagers/homes'

const HOUSES = ['villagers:house_wharf', 'villagers:house_timber']

describe('a neighbour’s room', () => {
  it('has walls three blocks high: about two player heights', () => {
    expect(Config.parse({}).homeWalls).toBe(3)
  })
})

describe('a neighbour’s house', () => {
  // the timber house is kept for the player (docs/superpowers/specs/2026-12-24-proportions-design.md, part 4)
  it('is the wharf house unless the settings say otherwise', () => {
    expect(Config.parse({}).houses).toEqual(['villagers:house_wharf'])
  })
  it('is always the same building for the same neighbour', () => {
    for (const id of ['villagers:bublik', 'villagers:kryak', 'villagers:zefirka']) expect(houseOf(HOUSES, id)).toBe(houseOf([...HOUSES], id))
  })
  it('is one of the configured buildings, and both get used across neighbours', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 40; i++) {
      const h = houseOf(HOUSES, `villagers:n${i}`)
      expect(HOUSES).toContain(h)
      seen.add(h)
    }
    expect(seen.size).toBe(2)
  })
  it('a neighbour’s own choice in their card wins', () => {
    expect(houseOf(HOUSES, 'villagers:a', 'villagers:house_timber')).toBe('villagers:house_timber')
  })
})
