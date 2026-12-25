/** The morning's narrator on a real island: what asks for the player today is told, however much there is to tell. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless } from '../../src/engine/headless/HeadlessGame'
import type { Services } from '../../src/sdk'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

it('a letter in the box is among the eight lines of a full day', async () => {
  const game = await headless({ plugins, contentFiles, configFiles, island: { seed: 5 } })
  game.days(3, 20)
  const run = (name: string, ...args: string[]) =>
    game.commands
      .all()
      .find((c) => c.name === name)!
      .run(args, {} as never)
  run('mail', 'test')
  const sections = game.registries.get('daily:sections')
  const news = (id: string) => (sections.get(id) as unknown as { line(): { text: string } | null }).line()?.text
  const play = vi.spyOn(game.services.get<Services['scenes:play']>('scenes:play'), 'play').mockResolvedValue(undefined as never)
  run('daily')
  const vars = (play.mock.calls[0]![1] as { vars: Record<string, string> }).vars
  const told = Object.entries(vars)
    .filter(([k, v]) => k.startsWith('line') && v)
    .map(([, v]) => v)
  expect(told).toHaveLength(8)
  expect(told.join('\n')).toContain(news('mail:today'))
}, 60_000)
