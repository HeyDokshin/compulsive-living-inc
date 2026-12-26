/** The journal of stories: what there is to do in the chosen one is offered under the sheet, and only what may be done from here. */
import { afterEach, expect, it, vi } from 'vitest'
import { signal, ui } from '../../../src/sdk'
import { Journal, type JournalProps } from '../../../src/plugins/stories/journal'
import type { ChapterDef, Tale } from '../../../src/plugins/stories/defs'
import '../../../src/plugins/stories/strings'
import { mount, said, walk } from '../../helpers/component'

afterEach(() => void vi.restoreAllMocks())

const way = (label: string, hand: string) => ({ do: 'bring', label, hand, count: 1 })
const CHAPTERS = [
  { id: 't:one', title: 'Начало', task: { title: 'Помочь', ways: [way('Найти ключ', 'Отдать ключ'), way('Сделать замок', 'Отдать замок')] } },
  { id: 't:two', title: 'Развязка', task: { title: 'Послушать', ways: [way('Прийти', 'Прийти')] } },
] as unknown as ChapterDef[]
const TALE = { id: 't:tale', villager: 't:fox', title: 'Старый сундук', about: 'Про сундук.', place: { name: 'Пень' }, endings: {} } as unknown as Tale

function journal(arc: { done: number; started: boolean }, over: Partial<JournalProps> = {}) {
  const did: string[] = []
  const actions = vi.spyOn(ui, 'useActions').mockImplementation(() => {})
  const view = mount(Journal, {
    state: signal({ arcs: { 't:tale': { ...arc, progress: {} } }, goals: {}, spots: {} }),
    picked: signal(null),
    arcs: () => [TALE],
    chaptersOf: () => CHAPTERS,
    person: () => ({ def: { name: 'Лиса', animal: 'лисичка' }, here: false, hearts: 2 }),
    byLetter: () => true,
    read: () => did.push('read'),
    answer: (_: Tale, i: number) => did.push(`answer ${i}`),
    progress: () => ({ have: 0, need: 1 }),
    done: () => [],
    rewardText: () => 'пирог',
    portrait: () => Promise.resolve(''),
    replay: () => {},
    ...over,
  } as never)
  view.render()
  const offered = actions.mock.calls.at(-1)![0].filter((a) => !!a) as ui.SheetAction[]
  const row = [...walk(view.render())].find((v) => (v.type as unknown) === ui.Row)!.props as unknown as ui.RowProps
  return { did, offered, row, words: said(view.render()).join(' · ') }
}

it('a letter that waits is read by a press on its story', () => {
  const j = journal({ done: 0, started: false })
  expect(j.offered.map((a) => a.label)).toEqual(['Прочитать письмо'])
  j.row.onUse!()
  expect(j.did).toEqual(['read'])
  expect(j.words).toContain('Глава 2. ???') // what comes next stays a secret
  expect(j.words).not.toContain('Развязка')
})

it('two ways that are ready are two things to do; nothing is offered while they are here to talk to', () => {
  const j = journal({ done: 0, started: true }, { done: () => [0, 1] })
  expect(j.offered.map((a) => [a.button, a.label])).toEqual([
    ['go', 'Отдать ключ'],
    ['y', 'Отдать замок'],
  ])
  j.offered[1]!.run!()
  j.row.onUse!()
  expect(j.did).toEqual(['answer 1', 'answer 0'])
  const near = journal({ done: 0, started: true }, { done: () => [0], byLetter: () => false })
  expect(near.offered).toEqual([])
  expect(near.words).toContain('Готово — расскажите: Лиса')
})
