/** What is heard under one's fingers. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Feel } from '../../../src/engine/ui/feel'
import { openPage } from '../../helpers/page'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function hand() {
  const page = openPage()
  const heard: string[] = []
  const feel = new Feel((id) => void heard.push(id))
  const thing = (name: string, attrs: Record<string, string> = {}) => {
    const el = page.body.appendChild(page.doc.createElement('button'))
    el.className = name
    Object.assign(el.attrs, attrs)
    // (the page of the tests knows simple selectors only)
    el.closest = (s: string) => (s.startsWith('button') || s.split(', ').includes(`.${name}`) ? el : null)
    return el as unknown as Element
  }
  return { page, heard, feel, thing }
}

it('a choice racing through a list ticks, but not at every row', async () => {
  const { page, heard, feel, thing } = hand()
  const row = thing('cl-cells')
  await page.wait(1000)
  for (let ms = 0; ms < 200; ms += 10) {
    feel.chose(row)
    await page.wait(10)
  }
  expect(heard.length).toBeGreaterThan(1)
  expect(heard.length).toBeLessThan(5)
})

it('a window that has just opened chooses its first thing in silence', async () => {
  const { page, heard, feel, thing } = hand()
  await page.wait(1000)
  feel.settle()
  feel.chose(thing('cl-tile'))
  expect(heard).toEqual([])
  await page.wait(400)
  feel.chose(thing('cl-tile'))
  feel.chose(page.body as unknown as Element) // (nothing one chooses)
  expect(heard).toEqual(['ui:tick'])
})

it('a press, a page and a use sound each its own way; a finger’s first press on a row only chooses it', () => {
  const { heard, feel, thing } = hand()
  feel.pressed(thing('cl-btn'))
  feel.pressed(thing('cl-btn', { role: 'tab' }))
  feel.pressed(thing('cl-cells'))
  feel.pressed(thing('cl-cells', { 'aria-current': 'true' }))
  feel.pressed(thing('cl-press')) // (a row of a menu acts at once)
  expect(heard).toEqual(['ui:click', 'ui:tab', 'ui:use', 'ui:click'])
})
