/** The encyclopedia's page: what is known is named and told of, the rest is only an outline; the filter leaves who can be met now. */
import { expect, it, vi } from 'vitest'
import { signal, ui } from '../../../src/sdk'
import type { SpeciesDef } from '../../../src/plugins/collection'
import { Book } from '../../../src/plugins/collection/book'
import { mount, said, walk } from '../../helpers/component'
import { nothing } from '../../helpers/fakeApi'

const all = { hours: [0, 24], months: [], place: ['river'], price: 100, size: 2, rarity: 1, description: 'Плавает.' }
const SPECIES = [
  { ...all, id: 't:day', name: 'Дневная', kind: 'fish', hours: [8, 20] },
  { ...all, id: 't:night', name: 'Ночная', kind: 'fish', hours: [20, 8] },
  { ...all, id: 't:stone', name: 'Кристалл', kind: 'mineral', place: [] },
] as unknown as SpeciesDef[]

function book(known: string[]) {
  const catalog = {
    version: signal(0),
    all: (kind?: string) => SPECIES.filter((s) => !kind || s.kind === kind),
    has: (id: string) => known.includes(id),
    since: (id: string) => (known.includes(id) ? 20_000 : undefined),
    conditions: () => ({ month: 6, hour: 12, raining: false, hemisphere: 'north' }),
  }
  const api = { ui: { itemIcon: (id: string) => id }, services: { find: () => ({ has: (id: string) => id === 't:day' }) } }
  const use = vi.spyOn(ui, 'useActions').mockImplementation(() => {})
  const view = mount(Book, { api, catalog, look: 512, placeName: (id: string) => (id === 'river' ? 'река' : id) } as never)
  const of = (part: unknown) => [...walk(view.render())].filter((v) => (v.type as unknown) === part)
  return {
    tiles: () => of(ui.Tile).map((v) => v.props.name),
    press: (label: string) => void (use.mockClear(), view.render(), use.mock.calls.at(-1)![0].forEach((a) => a && a.label === label && a.run!())),
    tab: (n: number) => (of(ui.Button)[n]!.props.onClick as () => void)(),
    about: () => said([...walk(view.render())].filter((v) => v.props.s) as never).join(' · '),
  }
}

it('names what is found and keeps the rest a secret', () => {
  vi.stubGlobal('document', nothing)
  const b = book(['t:day'])
  expect(b.tiles()).toEqual(['Дневная', '???'])
  const about = b.about()
  expect(about).toContain('река')
  expect(about).toContain('Водится сейчас')
  expect(about).toContain('Первая находка')
  expect(book([]).about()).not.toMatch(/Дневная|река/)
})

it('leaves only who can be met now, and all again', () => {
  vi.stubGlobal('document', nothing)
  const b = book(['t:day', 't:night'])
  b.press('Кто водится сейчас')
  expect(b.tiles()).toEqual(['Дневная'])
  b.press('Показать всех')
  expect(b.tiles()).toEqual(['Дневная', 'Ночная'])
})

it('tells no hours of a stone', () => {
  vi.stubGlobal('document', nothing)
  const b = book(['t:stone'])
  b.tab(3)
  expect(b.tiles()).toEqual(['Кристалл'])
  expect(b.about()).not.toMatch(/В сутках|Водится сейчас/)
})
