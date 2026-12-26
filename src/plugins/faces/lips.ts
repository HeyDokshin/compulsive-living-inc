/**
 * Lips after the letters of a line as it is typed: vowels open them wide or into a ring, м, б and п close them, so does
 * every pause — pure, tested in tests/plugins/faces/lips.test.ts.
 */

import { mouthAt, NEAR, SHUT, type MouthShape } from '@shared/babble'

export interface LipTiming {
  /** Seconds a vowel holds the mouth, and closed lips keep it shut: the text goes by faster than a mouth can be seen to. */
  vowel: number
  close: number
}

/** So many shapes wait for their turn: with more, the lips would fall behind the voice. */
const WAITING = 3
/** With others behind it, a shape is held for this share of its time. */
const HURRY = 0.6
/** Nothing typed for so long (seconds): the mouth is shut. */
const SILENCE = 0.16

/** Seconds a stressed syllable takes to be felt in the head, and to go. */
const RISE = 0.07
const FADE = 0.17

/** The lips of someone speaking. */
export class Lips {
  /** What the mouth is to be now. */
  open = 0
  round = 0
  /** A stressed syllable: up to 1 and away again, softly; the head and the brows go with it. */
  beat = 0
  private stress = 0
  /** A pause was just heard (the end of a phrase): whoever plays the face takes it, and puts it back. */
  paused = false
  private readonly waiting: MouthShape[] = []
  private left = 0
  private quiet = Infinity
  private syllables = 0

  /** Letter `at` of `text` was just said. */
  hear(at: number, text: string): void {
    const shape = mouthAt(text[at])
    if (!shape) return
    this.quiet = 0
    this.wait(shape)
    if (mouthAt(text[at + 1])) return
    this.wait(SHUT)
    if (/[.,!?…:;—]/.test(text[at + 1] ?? '.')) this.paused = true
  }

  private wait(shape: MouthShape): void {
    const { waiting } = this
    const last = waiting[waiting.length - 1]
    // what is in between two sounds is seen only when there is time for it
    if (last === shape || (shape === NEAR && waiting.length > 0)) return
    if (last === NEAR) waiting.pop()
    if (waiting.length >= WAITING) waiting.shift()
    waiting.push(shape)
  }

  step(dt: number, t: LipTiming): void {
    this.left -= dt
    this.quiet += dt
    this.stress *= Math.exp(-dt / FADE)
    this.beat += (this.stress - this.beat) * (1 - Math.exp(-dt / RISE))
    if (this.left > 0) return
    const next = this.waiting.shift()
    if (!next) {
      if (this.quiet > SILENCE) this.open = this.round = 0
      return
    }
    this.left = (next.vowel ? t.vowel : t.close) * (this.waiting.length > 1 ? HURRY : 1)
    this.open = next.open
    this.round = next.round
    // every third syllable or so is said with the whole head
    if (next.vowel && this.syllables++ % 3 === 0) this.stress = 1.6
  }

  /** Nothing more is said. */
  hush(): void {
    this.waiting.length = 0
    this.open = this.round = this.left = this.syllables = 0
    this.quiet = Infinity
    this.paused = false
  }
}
