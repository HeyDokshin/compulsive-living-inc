/**
 * A chapter's talks as scenes (pure, tested in tests/plugins/stories/stories.test.ts): chapters are written short —
 * lines, three answers, what they say back — and played by the `scenes` plugin like any other.
 */
import { pickDaily } from '@sdk'
import type { Ending, Fit, Way } from './story'

/** A line of theirs, the player's (`me`), the other neighbour's in a story of two (`other`), or a gesture between lines. */
export type Beat = string | { me: string } | { other: string } | { emote: string } | { act: string }

export interface ChapterText {
  id: string
  opening: {
    lines: Beat[]
    ask: string
    answers: Array<{ text: string; fit: Fit; reply: string }>
    /** Said whatever was answered: what there is to do. */
    after: Beat[]
  }
  closing: {
    lines: Beat[]
    /** The last chapter: how it goes depends on what was done. */
    byEnding?: Partial<Record<Ending, Beat[]>>
    /** A word more for a friend (3+ hearts). */
    friend?: string
  }
}

/** A step of a scene script (see the `scenes` plugin). */
export interface SceneStep {
  say?: string
  text?: string
  ask?: Array<{ label: string; goto?: string }>
  emote?: string
  id?: string
  act?: string
  anim?: string
  run?: string
  goto?: string
  label?: string
}
export interface SceneScript extends Record<string, unknown> {
  id: string
  cast: Record<string, { name: string; voice: number; speed: number }>
  steps: SceneStep[]
}

const who = 'who'
const other = 'other'
const step = (b: Beat): SceneStep => {
  if (typeof b === 'string') return { say: who, text: b }
  if ('me' in b) return { say: 'player', text: b.me }
  if ('other' in b) return { say: other, text: b.other }
  if ('emote' in b) return { emote: who, id: b.emote }
  return { act: who, anim: b.act }
}

export const openingId = (chapter: string) => `${chapter}_open`
export const closingId = (chapter: string, ending?: Ending) => `${chapter}_close${ending ? `_${ending}` : ''}`

export interface Voice {
  name: string
  voice: number
  speed: number
}

/** The chapter's scenes: the one that opens it, and the one (or one per ending) that closes it. */
export function scenesOf(ch: ChapterText, teller: Voice, guest?: Voice): SceneScript[] {
  const { opening: o, closing: c } = ch
  const cast: Record<string, Voice> = guest ? { [who]: teller, [other]: guest } : { [who]: teller }
  // the order of answers says nothing about them, and is the same every time
  const answers = pickDaily(o.answers, o.answers.length, 0, 0, ch.id)
  const open: SceneScript = {
    id: openingId(ch.id),
    cast,
    steps: [
      ...o.lines.map(step),
      { say: who, text: o.ask, ask: answers.map((a, i) => ({ label: a.text, goto: `answer${i}` })) },
      ...answers.flatMap((a, i): SceneStep[] => [{ label: `answer${i}` }, { run: `fit:${a.fit}` }, { say: who, text: a.reply }, { goto: 'after' }]),
      { label: 'after' },
      ...o.after.map(step),
    ],
  }
  const end = (ending?: Ending): SceneScript => ({
    id: closingId(ch.id, ending),
    cast,
    steps: [...c.lines, ...((ending && c.byEnding?.[ending]) ?? [])].map(step).concat(c.friend ? [{ say: who, text: '{friend}' }] : []),
  })
  return [open, ...(c.byEnding ? [end('a'), end('b')] : [end()])]
}

/** What's wrong with an arc's chapters (empty: nothing). */
export function checkArc(chapters: ReadonlyArray<ChapterText & { task: { ways: Way[] } }>): string[] {
  const out: string[] = []
  if (chapters.length !== 3) out.push(`${chapters.length} chapters instead of 3`)
  chapters.forEach((ch, i) => {
    const kinds = ch.opening.answers.map((a) => a.fit).sort()
    if (kinds.join() !== 'bad,good,neutral') out.push(`${ch.id}: answers are ${kinds.join()}`)
    const { ways } = ch.task
    const last = i === chapters.length - 1
    // whoever comes at night, or as a stranger, can always get on with it
    const sure = (w: Way) => !w.minHearts && w.do !== 'talk'
    if (!ways.some(sure)) out.push(`${ch.id}: no way open to everyone at any hour`)
    if (last) {
      for (const e of ['a', 'b'] as const) if (!ways.some((w) => w.ending === e && sure(w))) out.push(`${ch.id}: no sure way to ending ${e}`)
      if (ways.some((w) => !w.ending)) out.push(`${ch.id}: a way without an ending`)
      if (!ch.closing.byEnding?.a || !ch.closing.byEnding.b) out.push(`${ch.id}: an ending without words`)
    } else if (ways.some((w) => w.ending)) out.push(`${ch.id}: an ending before the end`)
  })
  return out
}

/** What's wrong with a story of two (empty: nothing): one chapter, no endings, both speak, a walk is always open. */
export function checkCross(ch: ChapterText & { task: { ways: Way[] } }): string[] {
  const out: string[] = []
  const kinds = ch.opening.answers.map((a) => a.fit).sort()
  if (kinds.join() !== 'bad,good,neutral') out.push(`${ch.id}: answers are ${kinds.join()}`)
  const { ways } = ch.task
  if (!ways.some((w) => !w.minHearts && (w.do === 'visit' || w.do === 'act'))) out.push(`${ch.id}: no walk open to everyone`)
  if (ways.some((w) => w.ending)) out.push(`${ch.id}: an ending in a story of two`)
  if (ch.closing.byEnding) out.push(`${ch.id}: words for an ending`)
  const speaks = (beats: Beat[]) => beats.some((b) => typeof b === 'object' && 'other' in b)
  if (!speaks(ch.opening.lines) || !speaks(ch.closing.lines)) out.push(`${ch.id}: the other one says nothing`)
  return out
}

/** What a neighbour teaches for a thing they need: asked for (nothing to give yet) and done. */
export interface ExchangeText {
  id: string
  need: string
  thanks: string
}
export const exchangeId = (id: string, done: boolean) => `${id}_${done ? 'done' : 'need'}`
export function exchangeScenes(x: ExchangeText, teller: Voice): SceneScript[] {
  return [false, true].map((done) => ({ id: exchangeId(x.id, done), cast: { [who]: teller }, steps: [{ say: who, text: done ? x.thanks : x.need }] }))
}
