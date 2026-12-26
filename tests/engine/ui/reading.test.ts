/** What is read and looked through in the sheets: small parts drawn on a page (reading.tsx, waiting.tsx). */
import { h, render, type ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sheetActions } from '../../../src/engine/ui/actions'
import { Finds, Gift, Said, Step, Strip } from '../../../src/engine/ui/reading'
import { Waiting, type WaitingThing } from '../../../src/engine/ui/waiting'
import { openPage } from '../../helpers/page'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const drawn = async (what: ComponentChildren) => {
  const page = openPage()
  const draw = async (w: ComponentChildren) => (render(w, page.parent), await page.wait(50))
  await draw(what)
  return { page, all: (s: string) => page.body.all(s), draw }
}

describe('what is read', () => {
  it('leaves the mood of a line out of the words', async () => {
    const { page } = await drawn(h(Said, { face: '', name: 'Mira', text: '[joy] Oh, how lovely!' }))
    expect(page.body.text).toBe('MiraOh, how lovely!')
  })

  it('takes a present once it is pressed; one already taken only shows', async () => {
    const take = vi.fn()
    const { page, all, draw } = await drawn(h(Gift, { picture: '', name: 'Apple', onTake: take }))
    page.send('click', all('button')[0]!)
    expect(take).toHaveBeenCalledTimes(1)
    await draw(h(Gift, { picture: '', name: 'Apple' }))
    page.send('click', all('button')[0]!)
    expect([take.mock.calls.length, all('button')[0]!.getAttribute('disabled')]).toEqual([1, 'true'])
  })

  it('shows a step’s number until it is done, then a tick', async () => {
    const { all, draw } = await drawn(h(Step, { state: 'now', mark: 2, name: 'Dig' }))
    expect(all('.cl-step-mark')[0]!.text).toBe('2')
    await draw(h(Step, { state: 'done', mark: 2, name: 'Dig' }))
    expect([all('.cl-step-mark')[0]!.text, all('.cl-step-mark')[0]!.childNodes.length]).toEqual(['', 1])
  })

  it('names only what is found, the rest are outlines', async () => {
    const items = [
      { id: 'a', picture: '', name: 'Carp' },
      { id: 'b', picture: '' },
    ]
    const { all } = await drawn(h(Finds, { items }))
    expect(all('.cl-finds')[0]!.children.map((c) => [c.getAttribute('title'), c.className])).toEqual([
      ['Carp', ''],
      [null, 'cl-shade'],
    ])
  })

  it('reads a year in words and marks this month', async () => {
    const parts = Array.from({ length: 12 }, (_, m) => ({ on: m < 3 }))
    const { all } = await drawn(h(Strip, { label: 'Year', says: 'January to March', parts, now: 1 }))
    expect(all('.cl-strip')[0]!.getAttribute('aria-label')).toBe('Year: January to March')
    const months = all('.cl-strip-line')[0]!.children
    expect(months.filter((m) => m.getAttribute('data-on'))).toHaveLength(3)
    expect(months.findIndex((m) => m.getAttribute('data-now'))).toBe(1)
  })
})

describe('things that wait to be taken', () => {
  it('a press takes the chosen one, and the one that comes in its place is chosen', async () => {
    let things: WaitingThing[] = ['a', 'b', 'c'].map((id) => ({ id, picture: () => '', name: id.toUpperCase() }))
    const onTake = (id: string) => void (things = things.filter((x) => x.id !== id))
    const show = () => h(Waiting, { title: 'Gifts', things, action: 'Take', icon: 'balloon', empty: 'All taken', onTake })
    const { page, all, draw } = await drawn(show())
    const looked = () => all('h2').at(-1)!.text
    expect([looked(), sheetActions.value.map((a) => a.label)]).toEqual(['A', ['Take']])
    page.send('focus', all('.cl-cells')[1]!)
    await page.wait(50)
    expect(looked()).toBe('B')
    page.send('click', all('.cl-cells')[1]!)
    await draw(show())
    expect(looked()).toBe('C')
    page.send('click', all('.cl-cells')[1]!)
    await draw(show())
    expect(looked()).toBe('A')
    things = []
    await draw(show())
    expect([page.body.text, sheetActions.value]).toEqual(['All taken', []])
  })
})
