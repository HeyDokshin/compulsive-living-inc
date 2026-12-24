/** The home computer: what is drawn at it is kept with the island and offered wherever a finish is chosen. */
import { describe, expect, it } from 'vitest'
import patterns, { type Desk } from '../../../src/plugins/patterns'
import { blank, paint } from '../../../src/plugins/patterns/logic'
import { encodePattern, type InteractionContext } from '../../../src/sdk'
import { fakeGame } from '../../helpers/fakeApi'
import type { Saver } from '../../helpers/saves'

function computer() {
  const g = fakeGame()
  const savers: Saver[] = []
  const opened: string[] = []
  Object.assign(g.api, {
    save: { hasData: false, register: (s: Saver) => void savers.push(s) },
    ui: { ...g.api.ui, open: (id: string) => void opened.push(id), window: () => {}, notify: () => {}, close: () => {} },
  })
  g.load(patterns)
  const desk = () => g.services['patterns:saved'] as Desk
  return { g, savers, opened, desk }
}
const cells = (on: number[]) => on.reduce((c, i) => paint(c, i, true), blank() as readonly boolean[])

describe('the home computer', () => {
  it('keeps patterns, and offers them to whoever picks a finish', () => {
    const { desk } = computer()
    expect(desk().list()).toEqual([])
    expect(desk().keep(cells([3, 4]), 'Мой')).toBe('saved')
    expect(desk().list()).toEqual([{ id: encodePattern(cells([3, 4])), name: 'Мой' }])
    desk().drop(desk().list()[0]!.id)
    expect(desk().list()).toEqual([])
  })

  it('has room for as many as the config says', () => {
    const { desk } = computer()
    for (let i = 0; i < 12; i++) expect(desk().keep(cells([i]), `№${i}`)).toBe('saved')
    expect(desk().keep(cells([100]), 'лишний')).toBe('full')
  })

  it('what was kept comes back with the island', () => {
    const { desk, savers } = computer()
    desk().keep(cells([7]), 'Семь')
    const data = JSON.parse(JSON.stringify(savers[0]!.save()))
    const again = computer()
    again.savers[0]!.load(data)
    expect(again.desk().list()).toEqual([{ id: encodePattern(cells([7])), name: 'Семь' }])
  })

  it('opens at the computer and at nothing else', () => {
    const { g, opened } = computer()
    const def = g.registry('interactions').get('patterns:use') as unknown as { when(c: InteractionContext): boolean; run(c: InteractionContext): void }
    const at = (piece: string) => ({ actor: g.player(20), target: { decor: { piece } } }) as unknown as InteractionContext
    expect(def.when(at('decor:computer'))).toBe(true)
    expect(def.when(at('decor:chest'))).toBe(false)
    def.run(at('decor:computer'))
    expect(opened).toEqual(['patterns:editor'])
  })
})
