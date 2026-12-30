/** Villagers' minds, the pure parts (tested in tests/plugins/villagers/villagers.test.ts): lines, friendship, routine. */

export interface LineDef {
  id: string
  topic: string
  personality?: string
  /** Only this villager says it. */
  villager?: string
  when?: {
    hours?: [number, number]
    weather?: 'rain' | 'dry'
    minHearts?: number
    maxHearts?: number
    seasons?: string[]
    /** In this mood today (`villagers:moods`). */
    mood?: string
    /** Something another plugin says about them (the `villagers:flags` hook: how their story ended). */
    flag?: string
  }
  lines: string[]
}

export interface Situation {
  personality: string
  hour: number
  raining: boolean
  hearts: number
  season: string
  villager?: string
  mood?: string
  flags?: readonly string[]
}

const inHours = (h: [number, number], hour: number) => (h[0] <= h[1] ? hour >= h[0] && hour < h[1] : hour >= h[0] || hour < h[1])

export function matches(def: LineDef, s: Situation): boolean {
  if (def.personality && def.personality !== s.personality) return false
  if (def.villager && def.villager !== s.villager) return false
  const w = def.when
  if (!w) return true
  if (w.hours && !inHours(w.hours, s.hour)) return false
  if (w.weather === 'rain' && !s.raining) return false
  if (w.weather === 'dry' && s.raining) return false
  if (w.minHearts !== undefined && s.hearts < w.minHearts) return false
  if (w.maxHearts !== undefined && s.hearts > w.maxHearts) return false
  if (w.seasons && !w.seasons.includes(s.season)) return false
  if (w.mood && w.mood !== s.mood) return false
  if (w.flag && !s.flags?.includes(w.flag)) return false
  return true
}

/**
 * How specific an entry is: their own (by name, by character or by the mood they are in) first, then
 * the number of conditions.
 * A flag doesn't count: what a story left behind is said along with the rest, not instead of it.
 */
function specificity(def: LineDef): number {
  const w = def.when ?? {}
  return (def.personality || def.villager || w.mood ? 10 : 0) + Object.keys(w).length - (w.flag ? 1 : 0)
}

/**
 * A line for a topic. Among the entries that fit, the most specific ones win most of the time, but
 * general ones still come up (`generalShare`), so a villager doesn't repeat the same thing forever.
 * Lines said lately (`recent`, the latest last) wait while there is anything else to say; when there isn't, only the
 * very last one does.
 */
export function pickLine(
  defs: readonly LineDef[],
  topic: string,
  s: Situation,
  rand: () => number,
  generalShare = 0.3,
  recent: readonly string[] = [],
): string | null {
  const all = defs.filter((d) => d.topic === topic && matches(d, s))
  if (!all.length) return null
  const without = (said: readonly string[]) => all.map((d) => ({ ...d, lines: d.lines.filter((l) => !said.includes(l)) })).filter((d) => d.lines.length)
  let fit = recent.length ? without(recent) : all
  if (!fit.length) fit = without(recent.slice(-1))
  if (!fit.length) fit = all
  const best = Math.max(...fit.map(specificity))
  const top = fit.filter((d) => specificity(d) === best)
  const pool = rand() < generalShare ? fit : top
  const def = pool[Math.floor(rand() * pool.length)]!
  return def.lines[Math.floor(rand() * def.lines.length)] ?? null
}

/** Fill {placeholders}; unknown ones stay as they are. */
export function fill(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

/** Word endings for how they speak of themselves: «рад{a}», «заблудил{sya}». */
export const endings = (she: boolean) => ({ a: she ? 'а' : '', sya: she ? 'ась' : 'ся' })

// --- friendship ---------------------------------------------------------------------------------

export const MAX_POINTS = 100
export const hearts = (points: number) => Math.max(0, Math.min(5, Math.floor(points / 20)))

/** How lines sound: pitch (Hz) and seconds per letter, by a character (or as anybody's). */
export const voiceOf = (p?: { voice?: number; speed?: number }) => ({ voice: p?.voice ?? 320, speed: p?.speed ?? 0.028 })

/** Those one knew who have moved away, and how close they were. */
export const remembered = (past: Readonly<Record<string, { points: number; met: boolean }>>): Array<{ id: string; hearts: number }> =>
  Object.entries(past)
    .filter(([, m]) => m.met)
    .map(([id, m]) => ({ id, hearts: hearts(m.points) }))

/** Points after a change, kept within what friendship can be. */
export const befriend = (points: number, by: number) => Math.max(0, Math.min(MAX_POINTS, points + by))

/**
 * How an answer sits with someone: it fits who they are, it's neither here nor there, or it hurts a
 * little. Every conversation with a choice has one of each; which is which is never shown.
 */
export const FITS = ['good', 'neutral', 'bad'] as const
export type Fit = (typeof FITS)[number]
export interface Answer {
  text: string
  fit: Fit
  /** What they say to it (a hurtful answer: why it hurt). */
  reply: string
}

/** What's wrong with a set of answers (empty: three of them, one of each kind). */
export function checkAnswers(answers: ReadonlyArray<{ fit: Fit; reply: string }>): string[] {
  const out: string[] = []
  if (answers.length !== FITS.length) out.push(`${answers.length} answers instead of ${FITS.length}`)
  for (const f of FITS) if (answers.filter((a) => a.fit === f).length !== 1) out.push(`not exactly one "${f}" answer`)
  if (answers.some((a) => !a.reply.trim())) out.push('an answer nobody reacts to')
  return out
}

/** Questions this villager may have: their own, their character's and everyone's; those already answered come last. */
export function questionsFor<Q extends { id: string; personality?: string; villager?: string }>(
  all: readonly Q[],
  who: { id: string; personality: string },
  answered: Readonly<Record<string, Fit>>,
): Q[] {
  const fit = all.filter((q) => (!q.villager || q.villager === who.id) && (!q.personality || q.personality === who.personality))
  const fresh = fit.filter((q) => !answered[q.id])
  return fresh.length ? fresh : fit
}

export type GiftTaste = 'favourite' | 'love' | 'like' | 'neutral' | 'dislike' | 'hated'

/** A thing someone feels strongly about: an item id or a `#tag`. */
export const isOf = (of: string, id: string, hasTag: (tag: string) => boolean) => (of.startsWith('#') ? hasTag(of) : of === id)

/**
 * How a villager takes a gift: their own favourite and the thing they can't stand first, then what
 * their character loves or doesn't care for, and decor and other priced things are nice.
 */
export function giftTaste(
  id: string,
  hasTag: (tag: string) => boolean,
  taste: { likes: readonly string[]; dislikes: readonly string[]; favourite?: string; hated?: string },
  price: number,
): GiftTaste {
  if (taste.favourite && isOf(taste.favourite, id, hasTag)) return 'favourite'
  if (taste.hated && isOf(taste.hated, id, hasTag)) return 'hated'
  if (taste.likes.some(hasTag)) return 'love'
  if (taste.dislikes.some(hasTag)) return 'dislike'
  return price >= 500 ? 'like' : 'neutral'
}

/**
 * Letters a villager writes in the morning (who to, and about what), from yesterday: thanks for a
 * gift they loved or for help, news of a friendship grown, or now and then just a chat.
 */
export type LetterTopic = 'letter_thanks' | 'letter_help' | 'letter_level' | 'letter_chat'
export function lettersDue(r: { points: number; level?: number; thanks?: string; helped?: string; met: boolean }, chat: boolean): LetterTopic[] {
  if (!r.met) return []
  const out: LetterTopic[] = []
  if (r.thanks) out.push('letter_thanks')
  if (r.helped) out.push('letter_help')
  if (hearts(r.points) > (r.level ?? 0)) out.push('letter_level')
  if (!out.length && chat && hearts(r.points) >= 2) out.push('letter_chat')
  return out
}

// --- routine ------------------------------------------------------------------------------------

/** What a schedule says to do at an hour ([from, to) entries; the last match wins; default wander). */
export function activityAt(schedule: ReadonlyArray<readonly [number, number, string]>, hour: number): string {
  let act = 'wander'
  for (const [from, to, a] of schedule) if (inHours([from, to], hour)) act = a
  return act
}
