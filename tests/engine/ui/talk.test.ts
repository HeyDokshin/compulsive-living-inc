/** A talk: the breaths in someone's words, the sign that they go on, their hearts, pictures on the answers. */
import { h, render } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Choices, Dialogue, Hearts } from '../../../src/engine/ui/components'
import { restAfter } from '../../../src/engine/ui/talk'
import { openPage } from '../../helpers/page'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('the rhythm of speech', () => {
  const rests = (text: string) => [...text].map((_, i) => restAfter(text, i))
  it('stops longer after a sentence than at a comma, and not at all inside a word or a number', () => {
    const said = 'Да, иди. Там 3.5 м… Ой'
    const at = (what: string) => rests(said)[said.indexOf(what)]!
    expect(at('.')).toBeGreaterThan(at(','))
    expect(at(',')).toBeGreaterThan(0)
    expect(at('…')).toBe(at('.'))
    expect(rests('3.5')).toEqual([0, 0, 0])
    expect(rests('кто-то')).toEqual([0, 0, 0, 0, 0, 0])
  })
  it('stops after the closing quote, not before it, and never after the last word', () => {
    const said = '«Ура!» — и всё.'
    expect(restAfter(said, said.indexOf('!'))).toBe(0)
    expect(restAfter(said, said.indexOf('»'))).toBeGreaterThan(0)
    expect(restAfter(said, said.length - 1)).toBe(0)
  })
})

describe('a line that goes on', () => {
  it('is said whole at a press, and goes on at the next one', async () => {
    const page = openPage()
    const next = vi.fn()
    render(h(Dialogue, { speaker: 'Мира, смотрительница', text: 'Добро пожаловать!', next }), page.parent)
    await page.wait(50)
    const bubble = page.body.all('.cl-dialogue')[0]!
    expect(page.body.all('.cl-next')).toHaveLength(0)
    page.send('click', bubble)
    await page.wait(50)
    expect(next).not.toHaveBeenCalled()
    expect(page.body.all('.cl-next')).toHaveLength(1)
    page.send('click', page.body.all('.cl-next')[0]!)
    expect(next).toHaveBeenCalledTimes(1)
    expect(page.body.all('.cl-dialogue-speaker')[0]!.all('small')[0]!.text).toBe('смотрительница')
    render(null, page.parent)
  })
})

describe('what stands in it', () => {
  it('hearts: as many full as there are, of five', () => {
    const page = openPage()
    render(h(Hearts, { value: 2 }), page.parent)
    expect(page.body.all('svg')).toHaveLength(5)
    render(null, page.parent)
  })
  it('an answer with a picture at the head of its words shows it once, in its place', () => {
    const page = openPage()
    render(h(Choices, { items: [['📖 Почему не спится', () => {}, 'gift']] }), page.parent)
    const answer = page.body.all('button')[0]!
    expect([answer.all('svg').length, answer.text]).toEqual([1, 'Почему не спится'])
    render(null, page.parent)
  })
})
