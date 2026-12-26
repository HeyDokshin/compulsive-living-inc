/** Lips after the letters of a line, as `ui.Dialogue` types it. */
import { describe, expect, it } from 'vitest'
import { Lips } from '../../../src/plugins/faces/lips'

const timing = { vowel: 0.085, close: 0.05 }
const FRAME = 1 / 60

/** The mouth on every frame while `text` is typed at `pace` seconds a letter, and for `after` seconds more. */
function say(text: string, pace = 0.028, after = 0.4) {
  const lips = new Lips()
  const frames: { open: number; round: number; beat: number }[] = []
  let said = 0
  for (let t = 0; t < text.length * pace + after; t += FRAME) {
    for (; said < text.length && said * pace <= t; said++) if (/\p{L}/u.test(text[said]!)) lips.hear(said, text)
    lips.step(FRAME, timing)
    frames.push({ open: lips.open, round: lips.round, beat: lips.beat })
  }
  return { lips, frames, last: frames[frames.length - 1]! }
}
const widest = (text: string) => say(text, 0.2).frames.reduce((a, b) => (b.open > a.open ? b : a))

describe('lips', () => {
  it('open wide for an "a", into a ring for an "o" and an "u", a little for an "i"', () => {
    for (const [a, o, u, i] of ['аоуи', 'aoui'].map((s) => [...s] as [string, string, string, string])) {
      expect(widest(a).open).toBeGreaterThan(0.8)
      expect(widest(a).round).toBe(0)
      expect(widest(o)).toMatchObject({ round: 1 })
      expect(widest(u)).toMatchObject({ round: 1 })
      expect(widest(u).open).toBeLessThan(widest(o).open)
      expect(widest(i).open).toBeLessThan(0.45)
    }
  })

  it('close for m, b and p', () => {
    for (const c of 'мбпmbp') expect(widest(c).open).toBe(0)
    const { frames } = say('мама', 0.1)
    // shut, open, shut, open
    const turns = frames.filter((f, i) => i > 0 && f.open > 0 !== frames[i - 1]!.open > 0)
    expect(turns).toHaveLength(4)
  })

  it('close at every space and pause, however fast the text goes', () => {
    const { frames } = say('да, да да. да', 0.028)
    let shut = 0
    for (let i = 1; i < frames.length; i++) if (frames[i]!.open === 0 && frames[i - 1]!.open > 0) shut++
    expect(shut).toBe(4)
  })

  it('keep to what is typed: they open many times in a line, and never lag behind its end', () => {
    const { frames, last } = say('Мама мыла большую раму, а потом мы пошли домой пить чай!', 0.028, 0.25)
    const opened = frames.filter((f, i) => i > 0 && f.open > 0.3 && frames[i - 1]!.open <= 0.3).length
    expect(opened).toBeGreaterThan(6)
    expect(last.open).toBe(0)
  })

  it('are shut at once when the line is skipped to its end', () => {
    const { lips } = say('ааааа', 0.028, 0)
    lips.hush()
    lips.step(FRAME, timing)
    expect(lips.open).toBe(0)
  })

  it('tell the end of a phrase, and move the head softly', () => {
    const { lips, frames } = say('Ну вот.')
    expect(lips.paused).toBe(true)
    expect(Math.max(...frames.map((f) => f.beat))).toBeGreaterThan(0.4)
    for (let i = 1; i < frames.length; i++) expect(Math.abs(frames[i]!.beat - frames[i - 1]!.beat)).toBeLessThan(0.4)
  })
})
