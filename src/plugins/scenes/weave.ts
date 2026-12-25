/**
 * Several pieces of news from one teller woven into one speech (pure, tested in tests/plugins/scenes/weave.test.ts):
 * an opening that says how many there are, a few words from each piece to the next, one goodbye that sums them up.
 * What each piece says stays its own; the words between come from the teller's links (`scenes:links`,
 * content/scenes/scenes.links.json5), several of each, so that no two mornings sound the same.
 */
import { z } from '@sdk'
import { listOf } from '@shared/listOf'
import { kindOf, type Script, type Step } from './script'

/** Text keys (or the texts themselves), one of which is said. In them: `{n}`, `{list}` and `{rest}`, besides the names of every line. */
const Variants = z.array(z.string()).min(1)

export const LinksSchema = z.looseObject({
  /** Whose words these are: `<pack>:<teller>`; `scenes:anyone` speaks for those who have none. */
  id: z.string(),
  /** Said first, for so many pieces and more (`from`), up to the next entry's; with one piece it leads into its first line. */
  openings: z.array(z.object({ from: z.number().int().min(1), say: Variants })).min(1),
  /** From one piece to the next, and to the last one: they lead into its first line. */
  also: Variants,
  last: Variants,
  /** To a piece of this topic that is no news of its own (nothing says `what` it is about), as the morning's note. */
  turns: z.record(z.string(), Variants).default({}),
  /** The pieces there was no room for, in one line: `{rest}` names them. */
  rest: Variants,
  /** They are summed up: `{list}` names them all (`{List}`: with a capital). `done`: when each of them is something finished. */
  sums: Variants,
  done: Variants,
  /** Goodbye, when no piece has one of its own. */
  byes: Variants,
  /** Instead of goodbye, when they go on with a scene of its own (a question, a task). */
  stays: z.array(z.string()).default([]),
})
export type Links = z.infer<typeof LinksSchema>

/** A piece of news as the weaving sees it. */
export interface Piece {
  steps: readonly Step[]
  topic: string
  /** What it is about, in the player's language, small letters: «береговая тропа». None: it isn't counted among the news. */
  what?: string
  /** It is about something finished. */
  done?: boolean
}

export interface WeaveRules {
  /** From this many pieces on each says only what matters: steps marked `extra` are left out. */
  brief: number
  /** So many are told; the others are only named. */
  most: number
}

export interface WovenStep extends Step {
  /** Which piece it is of. */
  part: number
  /** Words of the links, not of the piece: the camera is on the two who talk. */
  link?: boolean
  /** Said before the line, in the same breath. */
  lead?: string
}

export interface Woven {
  steps: WovenStep[]
  /** The links' own names for their lines. */
  vars: Record<string, string>
}

/** Only talking and gestures: such scripts can be told one after another. One that asks, walks or gives a task is a scene of its own. */
export const weavable = (script: Pick<Script, 'steps'>): boolean =>
  script.steps.every((s) => !['task', 'walk', 'goto', 'label'].includes(kindOf(s)) && !s.ask?.length)

const capital = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1)

/** The words to open with for `n` pieces: of the entry that asks for the most of those `n` is enough for. */
const openingsFor = (links: Links, n: number) => links.openings.reduce((best, o) => (o.from <= n && o.from > best.from ? o : best), links.openings[0]!).say

/** `lead` said before the line, with one tag of the face (`[joy]`) in front of both: the line's own, else the lead's. */
export function led(lead: string, line: string): string {
  const [, ledTag = '', words] = /^(\[\w+\]\s*)?(.*)$/s.exec(lead)!
  const [, tag = ledTag, rest] = /^(\[\w+\]\s*)?(.*)$/s.exec(line)!
  return `${tag}${words} ${rest}`
}

/**
 * One speech of `parts` (in their order), `as` the cast key the teller has in them. `turn` picks among the variants:
 * another number, other words. `stays`: they have a scene of its own to go on with, so they don't say goodbye.
 */
export function weave(parts: readonly Piece[], links: Links, as: string, turn: number, rules: WeaveRules, and: string, stays = false): Woven {
  const news = parts.filter((p) => p.what)
  const names = [...new Set(news.map((p) => p.what!))]
  const told = new Set(news.slice(0, rules.most))
  const rest = [...new Set(news.slice(rules.most).map((p) => p.what!))].filter((w) => ![...told].some((p) => p.what === w))
  const list = listOf(names, and)
  const brief = parts.length >= rules.brief
  const steps: WovenStep[] = []
  const pick = (from: readonly string[], n = 0) => from[(turn + n) % from.length]!
  const link = (part: number, text: string, lead?: string) => steps.push({ say: as, text, part, link: true, lead })

  // one greeting, whoever of them has it, and one goodbye
  const at = (role: Step['role']) => {
    const part = parts.findIndex((p) => p.steps.some((s) => s.role === role))
    return part < 0 ? null : { part, step: parts[part]!.steps.find((s) => s.role === role)! }
  }
  const greeting = at('greeting')
  if (greeting) steps.push({ ...greeting.step, part: greeting.part })
  // (two pieces about one thing are one piece of news)
  const opening = pick(openingsFor(links, names.length))
  if (names.length > 1) link(0, opening)

  const speaking = parts.filter((p) => !p.what || told.has(p))
  let lead = names.length === 1 && speaking[0]?.what ? opening : undefined
  parts.forEach((p, part) => {
    const said = !p.what || told.has(p)
    const i = speaking.indexOf(p)
    if (said && i > 0) {
      const turns = p.what ? undefined : links.turns[p.topic]
      lead = pick(turns ?? (p === [...told].at(-1) && !rest.length ? links.last : links.also), i)
    }
    for (const s of p.steps) {
      if (s.role || (brief && s.extra)) continue
      // (what a piece does is done, said or not)
      if (!said && kindOf(s) !== 'run') continue
      const line = kindOf(s) === 'say'
      steps.push({ ...s, part, ...(line && lead ? { lead } : {}) })
      if (line) lead = undefined
    }
  })
  const end = parts.length - 1
  if (rest.length) link(end, pick(links.rest))

  const sum = names.length > 1 ? pick(news.every((p) => p.done) ? links.done : links.sums) : undefined
  const bye = at('farewell')
  if (stays) {
    const words = [sum, links.stays.length ? pick(links.stays) : undefined].filter((w) => w !== undefined)
    if (words.length) link(end, words.pop()!, words.pop())
  } else {
    steps.push({ act: as, anim: 'wave', part: end, link: true })
    if (bye) steps.push({ ...bye.step, part: bye.part, link: true, lead: sum })
    else link(end, pick(links.byes), sum)
  }
  return { steps, vars: { n: String(names.length), list, List: capital(list), rest: listOf(rest, and) } }
}
