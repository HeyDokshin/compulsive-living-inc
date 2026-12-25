/** Things content gives, asks for and sells by name are things that exist: a misspelt one would be a nameless stack in the pockets. */
import JSON5 from 'json5'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless } from '../../src/engine/headless/HeadlessGame'
import type { MailBox } from '../../src/plugins/mail'
import type { MilestoneDef } from '../../src/plugins/rating'
import type { Services } from '../../src/sdk'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })
const island = () => headless({ plugins, contentFiles, configFiles, island: { seed: 5 } })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

/** Fields of content that hold an item's id, or a list of them. */
const FIELDS = new Set(['item', 'items', 'itemId', 'gift'])

it('every item content names by its id is in the game', async () => {
  const items = (await island()).registries.get('items')
  const missing: string[] = []
  let seen = 0
  const look = (file: string, field: string, v: unknown): void => {
    if (typeof v === 'string') {
      if (!FIELDS.has(field) || !/^[a-z_]+:[a-z0-9_]+$/.test(v)) return
      seen++
      if (!items.has(v)) missing.push(`${file}: ${v}`)
    } else if (Array.isArray(v)) for (const x of v) look(file, field, x)
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) look(file, k, x)
  }
  for (const [file, raw] of Object.entries(contentFiles)) look(file.replace('../../content/', ''), '', JSON5.parse(raw))
  expect(seen).toBeGreaterThan(100)
  expect(missing).toEqual([])
}, 60_000)

it('each present of the island’s rating comes in a letter, and can be put out from the pockets', async () => {
  const game = await island()
  const service = <K extends keyof Services>(name: K) => game.services.get<Services[K]>(name)
  const milestones = game.registries.get('rating:milestones').all() as unknown as MilestoneDef[]
  // the island is as good as every star
  for (const m of milestones) m.stars = 0
  game.days(1, 20)
  const letters = (game.services.get('mail:box') as MailBox).letters.value
  const me = game.entities.world.entities.find((e) => e.player)!
  const presents = milestones.flatMap((m) => (m.gift ? [m.gift] : []))
  expect(presents).toHaveLength(5)
  for (const { item, count } of presents) {
    expect(letters.map((l) => l.gift?.item)).toContain(item)
    expect(service('items:inventory').add(me, item, count, { quiet: true }), item).toBe(0)
    expect(game.registries.get('items').get(item), item).toBeDefined()
    if (item.startsWith('decor:')) expect(service('decor:pieces').of(item), item).not.toBeNull()
  }
}, 60_000)
