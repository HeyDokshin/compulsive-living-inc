/** What is said on the night that depends on the island: the greeting chosen, the weather, who is there and who is far away. */
import { describe, expect, it } from 'vitest'
import type { Guests, Saved } from '../../../src/plugins/lighthouse/defs'
import { linesFor } from '../../../src/plugins/lighthouse/nightLines'
import '../../../src/plugins/lighthouse/nightStrings'
import { t, type PluginApi } from '../../../src/sdk'

interface Night {
  greeting?: string
  rain?: boolean
  guests?: Guests
  speakers?: string[]
  here?: number
  boat?: boolean
}
function vars({ greeting, rain = false, guests = {}, speakers = [], here = speakers.length, boat = true }: Night) {
  const services: Record<string, unknown> = {
    'weather:forecast': { current: () => ({ precipitation: rain ? 'rain' : 'none' }) },
    'villagers:bond': { def: (id: string) => ({ name: id }), voice: () => ({ voice: 99, speed: 0.01 }) },
  }
  const api = {
    session: { player: 'Ann', name: 'Quiet' },
    services: { find: (id: string) => services[id] },
    findRegistry: () => ({ all: () => [{ id: 'g', villager: 'own', gives: 'lh.n.ugu', thanks: 'lh.s.f3_night.thanks.log' }] }),
  } as unknown as PluginApi
  const saved = { guests, story: { choices: greeting ? { greeting } : {} } } as unknown as Saved
  return linesFor(api, saved, speakers, here, boat)
}
const says = (key: string) => t(`lh.s.f3_night.${key}`, { player: 'Ann', island: 'Quiet' })

describe('the words of the night', () => {
  it.each([
    ['welcome', 'welcome', 're_welcome'],
    ['late', 'late', 're_late'],
    [undefined, 'home', 're_home'],
  ])('greet Efim as was chosen (%s)', (greeting, said, reply) => {
    expect(vars({ greeting }).vars).toMatchObject({ greeting: says(said), reply: says(reply) })
  })
  it('speak of the weather only when there is some', () => {
    expect(vars({ rain: true }).vars.weather).toBe(says('weather'))
    expect(vars({}).vars.weather).toBe('')
  })
  it('speak of those far away only if somebody is', () => {
    expect(vars({ guests: { a: 'writes' } }).vars.afar).toBe(says('afar'))
    expect(vars({ guests: { a: 'comes' } }).vars.afar).toBe('')
  })
  it('of a boat that cannot come in, tell a bell, and nobody seen', () => {
    expect(vars({ boat: false }).vars).toMatchObject({ boat: says('nobody'), him: '' })
    expect(vars({}).vars).toMatchObject({ boat: says('boat'), him: says('him') })
  })
  it('with nobody there are few, and nobody is spoken for', () => {
    expect(vars({}).vars).toMatchObject({ open: says('few'), asked: '', rest: '', g1: '', e1: '' })
  })
  it('give who has none of their own a word for the table, and Efim’s thanks are for what is given', () => {
    const { vars: said, cast } = vars({ speakers: ['own', 'stranger'], here: 5 })
    expect(said).toMatchObject({ g1: t('lh.n.ugu'), e1: says('thanks.log'), g2: t('lh.n.any'), e2: says('thanks.2'), g3: '', rest: says('rest') })
    expect(cast.g1).toEqual({ name: 'own', voice: 99, speed: 0.01 })
  })
})
