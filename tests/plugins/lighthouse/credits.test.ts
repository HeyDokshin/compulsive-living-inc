/** The credits: what they tell of the island, and the tune under them. */
import { h, render } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PluginApi } from '../../../src/sdk'
import { Credits } from '../../../src/plugins/lighthouse/credits'
import { Night } from '../../../src/plugins/lighthouse/nightConfig'
import { openPage, type El } from '../../helpers/page'
import { creditsOf, secondsOf, type Told } from '../../../src/plugins/lighthouse/creditsText'
import { LENGTH, NOTES, tunePlayer } from '../../../src/plugins/lighthouse/nightTune'

const told = (some: Partial<Told> = {}): Told => ({
  island: 'Quiet',
  keeper: 'Ann',
  author: 'Somebody',
  guests: {},
  about: (id) => ({ name: id.toUpperCase(), brings: `the ${id}` }),
  deeds: [],
  ...some,
})
const kinds = (d: Told) => creditsOf(d).map((p) => p.kind)

describe('the credits', () => {
  it('of an island nobody came to are the island, its author and the last words', () => {
    expect(creditsOf(told())).toEqual([{ kind: 'title', island: 'Quiet', keeper: 'Ann' }, { kind: 'author', name: 'Somebody' }, { kind: 'end' }])
  })
  it('name who came and who wrote, each once and with what they brought', () => {
    const pages = creditsOf(told({ guests: { a: 'comes', b: 'writes', c: 'comes' } }))
    expect(pages.filter((p) => p.kind === 'guests' || p.kind === 'afar')).toEqual([
      {
        kind: 'guests',
        guests: [
          { id: 'a', name: 'A', brings: 'the a' },
          { id: 'c', name: 'C', brings: 'the c' },
        ],
      },
      { kind: 'afar', guests: [{ id: 'b', name: 'B', brings: 'the b' }] },
    ])
  })
  it('pass over those nobody knows any more, and what has not been done', () => {
    const d = told({
      guests: { gone: 'comes' },
      about: () => null,
      deeds: [
        ['x', 0],
        ['y', 3],
      ],
    })
    expect(kinds(d)).toEqual(['title', 'deeds', 'author', 'end'])
    expect(creditsOf(d)[1]).toEqual({ kind: 'deeds', deeds: [{ text: 'y', count: 3 }] })
  })
  it('have so many guests on a page as fit it, when they are turned by hand', () => {
    const guests = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`n${i}`, 'comes' as const]))
    expect(kinds(told({ guests }))).toEqual(['title', 'guests', 'author', 'end'])
    const pages = creditsOf(told({ guests, perPage: 4 })).flatMap((p) => (p.kind === 'guests' ? [p.guests.length] : []))
    expect(pages).toEqual([4, 4, 1])
  })
  it('stay longer where there is more to read', () => {
    const [few, many] = [1, 8].map((n) => ({ kind: 'guests' as const, guests: Array.from({ length: n }, () => ({ id: '', name: '', brings: '' })) }))
    const pace = Night.parse({}).credits
    expect(secondsOf(many!, pace)).toBeGreaterThan(secondsOf(few!, pace))
  })
})

describe('the credits on the screen', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const shown = (late: boolean) => {
    const page = openPage()
    const close = vi.fn()
    const pages = creditsOf(told())
    render(h(Credits, { api: {} as PluginApi, pace: Night.parse({}).credits, pages, still: false, late, close }), page.parent)
    const buttons = () => (page.parent as unknown as El).all('button').length
    return { page, buttons, over: () => render(null, page.parent) }
  }
  it('right after the night cannot be closed by whoever still hurries its last words along', async () => {
    const { page, buttons, over } = shown(true)
    await page.wait(1500)
    expect(buttons()).toBe(0)
    await page.wait(2500)
    expect(buttons()).toBe(1)
    over()
  })
  it('opened from the atlas can be left at once', async () => {
    const { page, buttons, over } = shown(false)
    await page.wait(0)
    expect(buttons()).toBe(1)
    over()
  })
})

describe('the tune of the credits', () => {
  const sound = () => ({ ready: true, time: 0, note: vi.fn<(n: { at?: number }) => void>() })
  it('is in order, and within its length', () => {
    expect(NOTES.map((n) => n.at)).toEqual([...NOTES].map((n) => n.at).sort((a, b) => a - b))
    for (const n of NOTES) expect(n.at + n.length).toBeLessThanOrEqual(LENGTH)
  })
  it('comes round again, every note once, however unevenly the frames come', () => {
    const audio = sound()
    const play = tunePlayer(audio)
    const seconds = (LENGTH * 60) / 72
    for (let i = 0; audio.time < seconds * 2; i++) {
      play(true)
      audio.time += [0.016, 0.1, 0.3][i % 3]!
    }
    const bells = NOTES.filter((n) => n.voice === 'bell').length
    const twice = 2 * (NOTES.length + bells)
    expect(audio.note.mock.calls.length).toBeGreaterThan(twice - 8)
    expect(audio.note.mock.calls.length).toBeLessThan(twice + 8)
  })
  it('does not sound all at once after a tab that was away', () => {
    const audio = sound()
    const play = tunePlayer(audio)
    play(true)
    audio.time = 60
    audio.note.mockClear()
    play(true)
    expect(audio.note.mock.calls.length).toBeLessThan(8)
  })
  it('stops with them, and begins anew', () => {
    const audio = sound()
    const play = tunePlayer(audio)
    play(true)
    audio.time = 20
    play(false)
    audio.note.mockClear()
    play(false)
    expect(audio.note).not.toHaveBeenCalled()
    play(true)
    audio.time = 20.2
    play(true)
    // (the first bar: its chord, its bass and the first note of the melody with its overtone)
    expect(audio.note).toHaveBeenCalledTimes(3 + 1 + 2)
  })
})
