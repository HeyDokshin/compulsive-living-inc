/**
 * What a line sounds like said aloud in no language at all (pure, tested in tests/plugins/voices/voices.test.ts):
 * each vowel of the text is a syllable, with the kind of consonant before it. It has the rhythm and
 * the melody of speech — and not a word of it can be made out. The mouth that says it takes its form from the same.
 */

/** A syllable: how its vowel rings (two resonances, Hz), what starts it, and where its tone is. */
export interface Syllable {
  f1: number
  f2: number
  start: 'none' | 'hiss' | 'tap' | 'hum'
  /** Pitch as a share of the voice's own: falls along a sentence, rises to the end of a question. */
  tone: number
  /** Longer at the end of a phrase. */
  last: boolean
}

/** The resonances of vowels, Russian and Latin. */
const VOWELS: Record<string, readonly [number, number]> = {
  а: [850, 1350],
  я: [800, 1600],
  a: [850, 1350],
  о: [520, 900],
  ё: [520, 1200],
  o: [520, 900],
  у: [360, 720],
  ю: [360, 1100],
  u: [360, 720],
  э: [560, 1800],
  е: [500, 1950],
  e: [520, 1900],
  и: [330, 2350],
  i: [330, 2350],
  y: [330, 2100],
  ы: [380, 1600],
}
const HISS = 'сшщзжфхцчszfhcjxv'
/** (Said with the lips together: the first so many.) */
const TAP = 'пбpbткдгtkdgq'
const TAP_LIPS = 4
const HUM = 'мmнлрвйnlrw'
const HUM_LIPS = 2
const ENDS = /[.!?…]/

const startOf = (ch: string | undefined): Syllable['start'] =>
  !ch ? 'none' : HISS.includes(ch) ? 'hiss' : TAP.includes(ch) ? 'tap' : HUM.includes(ch) ? 'hum' : 'none'

/** The mouth at a letter: how open (0…1), and whether its lips make a ring; `vowel`: it is held, and heard. */
export interface MouthShape {
  open: number
  round: number
  vowel: boolean
}
export const SHUT: MouthShape = { open: 0, round: 0, vowel: false }
/** Between the vowels: the teeth nearly together. */
export const NEAR: MouthShape = { open: 0.16, round: 0, vowel: false }
/** The lower the first resonance the narrower the mouth, the lower the second the rounder the lips. */
const MOUTHS: Readonly<Record<string, MouthShape>> = Object.fromEntries(
  Object.entries(VOWELS).map(([c, [f1, f2]]) => [c, { open: 0.3 + 0.62 * ((f1 - 330) / 520) ** 0.6, round: f2 < 1250 ? 1 : 0, vowel: true }]),
)

/** What a letter makes of the mouth; null for what is no letter. */
export function mouthAt(letter: string | undefined): MouthShape | null {
  if (!letter || !/\p{L}|\p{N}/u.test(letter)) return null
  const c = letter.toLowerCase()
  const shut = [TAP.indexOf(c) < TAP_LIPS && TAP.includes(c), HUM.indexOf(c) < HUM_LIPS && HUM.includes(c)]
  return MOUTHS[c] ?? (shut.includes(true) ? SHUT : NEAR)
}

/** The syllable whose vowel is at `at` of the text; null if there is none there. */
export function syllableAt(text: string, at: number): Syllable | null {
  const v = VOWELS[text[at]?.toLowerCase() ?? '']
  if (!v) return null
  // the sentence it is in
  let from = at
  while (from > 0 && !ENDS.test(text[from - 1]!)) from--
  let to = at
  while (to < text.length && !ENDS.test(text[to]!)) to++
  const share = (at - from) / Math.max(1, to - from)
  const question = text.slice(to, to + 3).includes('?')
  // the last syllable of a phrase: no more vowels before a pause
  let last = true
  for (let i = at + 1; i < text.length && !/[.!?…,:;—]/.test(text[i]!); i++) if (VOWELS[text[i]!.toLowerCase()]) last = false
  const tone = 1.1 - 0.2 * share + (question ? 0.4 * Math.max(0, share - 0.6) : 0)
  return { f1: v[0], f2: v[1], start: startOf(text[at - 1]?.toLowerCase()), tone, last }
}
