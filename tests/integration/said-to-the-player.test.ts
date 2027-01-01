/** Letters to a player with no name, refusals of files in the player's language, and tags a pack gives to a plugin's things. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { readZip } from '../../src/engine/mods/zip'
import { setLocale } from '../../src/engine/i18n/i18n'
import { headlessIsland, reload } from '../helpers/headlessIsland'

beforeEach(() => setLocale('en'))

// (one island for all of it: making it takes most of the time, and several tests at once on a busy machine have little)
describe('on an island with a pack that gives tags', () => {
  let g: HeadlessGame
  beforeAll(async () => {
    setLocale('en')
    g = await headlessIsland(7, { 'content/amod/items.json5': "{ tags: { 'amod:seats': ['decor:bench_mint'] } }" })
  })
  const tagged = () => {
    const items = g.registries.get('items')
    return { bench: items.isTagged('decor:bench_mint', '#amod:seats'), winter: items.tagged('#festivals:winter').length }
  }

  it('things made by a plugin have them', () => {
    expect(tagged()).toEqual({ bench: true, winter: 4 })
  })

  it('…and after it is loaded', async () => {
    await reload(g)
    expect(tagged()).toEqual({ bench: true, winter: 4 })
  })

  it('a letter to a player who left the name empty addresses somebody', () => {
    expect(g.sessions.session.player).toBe('') // the field "Your name" of a new island may be left empty
    const lighthouse = g.commands.all().find((c) => c.name === 'lighthouse')!
    lighthouse.run(['start'], {} as never)
    for (let i = 0; i < 4; i++) lighthouse.run(['chapter'], {} as never)
    const letters = (g.services.get('mail:box') as { letters: { value: Array<{ from: string; text: string }> } }).letters.value
    expect(letters.length).toBeGreaterThan(0)
    expect(letters.map((l) => l.text.slice(0, 40)).filter((s) => /^,| !/.test(s))).toEqual([])
  })

  it('a save of a newer game is refused in Russian to a Russian player', async () => {
    setLocale('ru')
    await g.sessions.save()
    const file = JSON.parse(await g.sessions.exportSlot())
    file.format++
    const said = await g.sessions.replaceFromFile(JSON.stringify(file)).catch((e: Error) => e.message)
    expect(said).toMatch(/[а-яё]/i)
  })
})

it('a mod file that is not a zip is refused in English', async () => {
  const said = await readZip(new Uint8Array(64), 1000).catch((e: Error) => e.message)
  expect(said).not.toMatch(/[а-яё]/i)
})
