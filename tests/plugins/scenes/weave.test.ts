/** Several scripts told as one speech: how it opens, what joins the pieces, what is said once and what stays each piece's own. */
import { describe, expect, it } from 'vitest'
import type { Step } from '../../../src/plugins/scenes/script'
import { led, weavable, weave, type Links, type Piece } from '../../../src/plugins/scenes/weave'

const LINKS: Links = {
  id: 'test:kapa',
  openings: [
    { from: 1, say: ['one'] },
    { from: 2, say: ['two A', 'two B'] },
    { from: 3, say: ['three'] },
    { from: 5, say: ['many'] },
  ],
  also: ['also A', 'also B'],
  last: ['last'],
  turns: { morning: ['today'] },
  rest: ['and: {rest}'],
  sums: ['sum'],
  done: ['built'],
  byes: ['bye'],
  stays: ['one more'],
}
const RULES = { brief: 4, most: 4 }
const line = (text: string, more: Partial<Step> = {}): Step => ({ say: 'kapa', text, ...more })
const news = (what: string, done = false): Piece => ({ topic: 'projects', what, done, steps: [line(`${what}!`), line(`${what}, more`, { extra: true })] })
const MORNING: Piece = { topic: 'morning', steps: [line('hello', { role: 'greeting' }), line('sunny'), line('mail'), line('good day', { role: 'farewell' })] }
/** The speech as heard. */
const heard = (parts: Piece[], turn = 0) => {
  const w = weave(parts, LINKS, 'kapa', turn, RULES, 'and')
  const said = w.steps.filter((s) => s.say).map((s) => (s.lead ? led(s.lead, s.text!) : s.text!))
  return { ...w, said }
}

describe('several pieces of news in one speech', () => {
  it('two: says there are two, joins them, says goodbye once with both named', () => {
    const { said, vars } = heard([news('trail'), news('pier')])
    expect(said).toEqual(['two A', 'trail!', 'trail, more', 'last pier!', 'pier, more', 'sum bye'])
    expect(vars).toEqual({ n: '2', list: 'trail and pier', List: 'Trail and pier', rest: '' })
  })

  it('three: another word between each two, and all of them finished is said as such', () => {
    const { said, vars } = heard([news('trail', true), news('pier', true), news('stars', true)])
    expect(said.filter((s) => !s.includes('more'))).toEqual(['three', 'trail!', 'also B pier!', 'last stars!', 'built bye'])
    expect(vars.list).toBe('trail, pier and stars')
    expect(heard([news('a', true), news('b')]).said.at(-1)).toBe('sum bye')
  })

  it('four and more are told in short: only what matters of each', () => {
    const { said } = heard(['a', 'b', 'c', 'd'].map((w) => news(w)))
    expect(said).toEqual(['three', 'a!', 'also B b!', 'also A c!', 'last d!', 'sum bye'])
  })

  it('with more than there is room for the others are named in one line, and what they do is still done', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((w) => news(w))
    six[5] = { ...six[5]!, steps: [...six[5]!.steps, { run: 'light' }] }
    const { said, vars, steps } = heard(six)
    expect(said).toHaveLength(7)
    expect(said.slice(-3)).toEqual(['also B d!', 'and: {rest}', 'sum bye'])
    expect(vars).toMatchObject({ rest: 'e and f', list: 'a, b, c, d, e and f' })
    expect(steps.filter((s) => s.run)).toMatchObject([{ run: 'light', part: 5 }])
  })

  it('the morning greets first, comes last, and has the only goodbye', () => {
    const { said } = heard([news('trail'), news('pier'), MORNING])
    expect(said).toEqual(['hello', 'two A', 'trail!', 'trail, more', 'last pier!', 'pier, more', 'today sunny', 'mail', 'sum good day'])
    // one piece of news with the day: it is no list
    expect(heard([news('trail'), MORNING]).said).toEqual(['hello', 'one trail!', 'trail, more', 'today sunny', 'mail', 'good day'])
  })

  it('one who goes on with a scene of its own says no goodbye, not even the morning’s', () => {
    const said = (parts: Piece[], links = LINKS) =>
      weave(parts, links, 'kapa', 0, RULES, 'and', true)
        .steps.filter((s) => s.say)
        .map((s) => (s.lead ? led(s.lead, s.text!) : s.text!))
    expect(said([news('trail'), news('pier')]).at(-1)).toBe('sum one more')
    expect(said([news('trail'), MORNING]).slice(-2)).toEqual(['mail', 'one more'])
    // (a teller with no such words)
    expect(said([news('trail'), news('pier')], { ...LINKS, stays: [] }).at(-1)).toBe('sum')
    expect(said([news('trail'), MORNING], { ...LINKS, stays: [] }).at(-1)).toBe('mail')
    expect(weave([news('trail'), news('pier')], LINKS, 'kapa', 0, RULES, 'and', true).steps.some((s) => s.act)).toBe(false)
  })

  it('says it in other words the next time', () => {
    const two = [news('trail'), news('pier')]
    expect(heard(two, 0).said[0]).not.toBe(heard(two, 1).said[0])
    expect(heard(two, 2).said).toEqual(heard(two, 0).said)
  })

  it('two pieces about one thing are one piece of news; every step knows whose it is, and the links are nobody’s', () => {
    const { said, vars, steps } = heard([news('tower'), news('tower')])
    expect(vars).toMatchObject({ n: '1', list: 'tower' })
    expect(said[0]).toBe('one tower!')
    expect(steps.filter((s) => s.say).map((s) => [s.part, !!s.link])).toEqual([
      [0, false],
      [0, false],
      [1, false],
      [1, false],
      [1, true],
    ])
  })
})

describe('what can be woven', () => {
  it('is talking and gestures; a question, a walk, a task or a jump is a scene of its own', () => {
    expect(weavable({ steps: [line('a'), { wait: 1 }, { act: 'kapa', anim: 'wave' }, { run: 'x' }] })).toBe(true)
    for (const step of [line('a', { ask: [{ label: 'yes' }] }), { task: 't' }, { walk: 'kapa', to: 'x' }, { goto: 'x' }, { label: 'x' }] as Step[])
      expect(weavable({ steps: [line('a'), step] })).toBe(false)
  })
})

describe('words that lead into a line', () => {
  it('keep one tag of the face, in front', () => {
    expect(led('And…', '[joy] It is done!')).toBe('[joy] And… It is done!')
    expect(led('[happy] So:', 'that is all.')).toBe('[happy] So: that is all.')
    expect(led('[happy] So:', '[sad] that is all.')).toBe('[sad] So: that is all.')
  })
})
