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

type Section = { line(): { icon: string; text: string; today?: boolean } | null }

/** An island with a letter in its box; what a section has to say there, and the lines the narrator tells. */
async function morning() {
  const game = await headless({ plugins, contentFiles, configFiles, island: { seed: 5 } })
  game.days(3, 20)
  const run = (name: string, ...args: string[]) =>
    game.commands
      .all()
      .find((c) => c.name === name)!
      .run(args, {} as never)
  run('mail', 'test')
  const section = (id: string) => game.registries.get('daily:sections').get(id) as unknown as Section
  const told = () => {
    const play = vi.spyOn(game.services.get<Services['scenes:play']>('scenes:play'), 'play').mockResolvedValue(undefined as never)
    run('daily')
    const vars = (play.mock.calls[0]![1] as { vars: Record<string, string> }).vars
    return Object.entries(vars)
      .filter(([k, v]) => k.startsWith('line') && v)
      .map(([, v]) => v)
  }
  return { section, news: (id: string) => section(id).line()?.text, told }
}

it('a letter in the box is among the eight lines of a full day', async () => {
  const { news, told } = await morning()
  const lines = told()
  expect(lines).toHaveLength(8)
  expect(lines.join('\n')).toContain(news('mail:today'))
}, 60_000)

it('the holiday, the weather and tonight’s falling stars are told however much waits for the player', async () => {
  // (three days on: the 2nd of January, in the Winter Lights, with a shower at night)
  vi.setSystemTime(new Date(2026, 11, 30, 12))
  const { section, news, told } = await morning()
  // what is told each morning until it is dealt with
  for (const id of ['farm:ripe', 'house:today', 'balloons:missed', 'bottles:today']) section(id).line = () => ({ icon: '·', text: id, today: true })
  const days = ['events:today', 'festivals:story', 'weather:today', 'sky:tonight', 'mail:today'].map((id) => news(id))
  expect(days).not.toContain(undefined)
  const lines = told()
  expect(lines).toHaveLength(8)
  for (const text of days) expect(lines.join('\n')).toContain(text)
}, 60_000)
