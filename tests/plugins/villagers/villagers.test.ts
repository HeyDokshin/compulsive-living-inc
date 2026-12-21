import { describe, expect, it } from 'vitest'
import { hash01 } from '../../../src/engine/util/daily'
import { dayLook, weighted } from '../../../src/plugins/villagers/day'
import {
  activityAt,
  befriend,
  checkAnswers,
  endings,
  fill,
  giftTaste,
  hearts,
  lettersDue,
  pickLine,
  questionsFor,
  type LineDef,
} from '../../../src/plugins/villagers/talk'

const defs: LineDef[] = [
  { id: 'a', topic: 'greet', lines: ['general'] },
  { id: 'b', topic: 'greet', when: { hours: [5, 11] }, lines: ['morning'] },
  { id: 'c', topic: 'greet', when: { weather: 'rain' }, lines: ['rain'] },
  { id: 'd', topic: 'greet', personality: 'p:grumpy', lines: ['grumpy'] },
  { id: 'e', topic: 'greet', when: { minHearts: 3 }, lines: ['friend'] },
]
const s = { personality: 'p:sporty', hour: 15, raining: false, hearts: 0, season: 'autumn' }
const tags = (t: string[]) => (tag: string) => t.includes(tag)
const never = () => 0.99 // never takes the "general" branch, picks the last of a pool
const first = () => 0.5

describe('villager lines', () => {
  it('picks the most specific line that fits', () => {
    expect(pickLine(defs, 'greet', s, never)).toBe('general')
    expect(pickLine(defs, 'greet', { ...s, hour: 8 }, never)).toBe('morning')
    expect(pickLine(defs, 'greet', { ...s, raining: true }, never)).toBe('rain')
    expect(pickLine(defs, 'greet', { ...s, personality: 'p:grumpy', hour: 8 }, never)).toBe('grumpy')
    expect(pickLine(defs, 'greet', { ...s, hearts: 4 }, never)).toBe('friend')
    expect(pickLine(defs, 'nothing', s, first)).toBeNull()
  })
  it('keeps from repeating itself while there is something else to say', () => {
    const winter: LineDef[] = [
      { id: 'all', topic: 'chat', lines: ['tea', 'book', 'sea'] },
      { id: 'cold', topic: 'chat', when: { seasons: ['winter'] }, lines: ['cold', 'snow'] },
    ]
    const here = { ...s, season: 'winter' }
    const said: string[] = []
    for (let i = 0; i < 5; i++) said.push(pickLine(winter, 'chat', here, never, undefined, said)!)
    expect(said.slice(0, 2).sort()).toEqual(['cold', 'snow']) // the season first
    expect(new Set(said).size).toBe(5) // then the rest, each once
    // all said: anything but the very last one again
    expect(pickLine(winter, 'chat', here, never, undefined, [...said.filter((l) => l !== 'snow'), 'snow'])).toBe('cold')
    expect(pickLine([{ id: 'one', topic: 'chat', lines: ['only'] }], 'chat', here, never, undefined, ['only'])).toBe('only')
  })
  it('fills placeholders', () => {
    expect(fill('Привет, {player}! {phrase}! {x}', { player: 'сосед', phrase: 'ква' })).toBe('Привет, сосед! ква! {x}')
  })
})

describe('friendship and routine', () => {
  it('turns points into hearts', () => {
    expect(hearts(0)).toBe(0)
    expect(hearts(39)).toBe(1)
    expect(hearts(100)).toBe(5)
  })
  it('judges gifts by tags', () => {
    const pers = { likes: ['#core:fruits'], dislikes: ['#collection:bugs'] }
    expect(giftTaste('core:apple', tags(['#core:fruits']), pers, 100)).toBe('love')
    expect(giftTaste('collection:ant', tags(['#collection:bugs']), pers, 100)).toBe('dislike')
    expect(giftTaste('decor:x', tags([]), pers, 900)).toBe('like')
    expect(giftTaste('core:stone', tags([]), pers, 60)).toBe('neutral')
  })
  it("a villager's own favourite and pet hate come before their character's taste", () => {
    const own = { likes: ['#core:fruits'], dislikes: [], favourite: 'core:peach', hated: '#collection:bugs' }
    expect(giftTaste('core:peach', tags(['#core:fruits']), own, 100)).toBe('favourite')
    expect(giftTaste('core:apple', tags(['#core:fruits']), own, 100)).toBe('love')
    expect(giftTaste('collection:ant', tags(['#collection:bugs']), own, 100)).toBe('hated')
  })
  it('writes letters for what happened yesterday, a chat only to friends and only on a quiet day', () => {
    expect(lettersDue({ points: 50, met: false, thanks: 'x' }, true)).toEqual([])
    expect(lettersDue({ points: 10, level: 0, met: true, thanks: 'core:peach' }, false)).toEqual(['letter_thanks'])
    expect(lettersDue({ points: 45, level: 1, met: true, helped: 'x' }, true)).toEqual(['letter_help', 'letter_level'])
    expect(lettersDue({ points: 45, level: 2, met: true }, true)).toEqual(['letter_chat'])
    expect(lettersDue({ points: 25, level: 1, met: true }, true)).toEqual([])
  })
  it('follows the daily schedule, across midnight too', () => {
    const sch: Array<[number, number, string]> = [
      [0, 7, 'sleep'],
      [7, 12, 'garden'],
      [12, 22, 'plaza'],
      [22, 24, 'sleep'],
    ]
    expect(activityAt(sch, 3)).toBe('sleep')
    expect(activityAt(sch, 9.5)).toBe('garden')
    expect(activityAt(sch, 23)).toBe('sleep')
    expect(activityAt([[22, 6, 'sleep']], 2)).toBe('sleep')
    expect(activityAt([], 10)).toBe('wander')
  })
})

describe('conversations with a choice', () => {
  const answers = [
    { fit: 'good' as const, reply: 'a' },
    { fit: 'neutral' as const, reply: 'b' },
    { fit: 'bad' as const, reply: 'c' },
  ]
  it('wants three answers, one of each kind, and a reply to each', () => {
    expect(checkAnswers(answers)).toEqual([])
    expect(checkAnswers(answers.slice(0, 2))).toHaveLength(2)
    expect(checkAnswers([answers[0]!, answers[0]!, answers[2]!])).toHaveLength(2)
    expect(checkAnswers([{ ...answers[0]!, reply: ' ' }, answers[1]!, answers[2]!])).toEqual(['an answer nobody reacts to'])
  })
  it('asks what was not asked before, then starts over: a wrong answer closes nothing', () => {
    const qs = [{ id: 'q1', personality: 'p:a' }, { id: 'q2' }, { id: 'q3', villager: 'v:x' }, { id: 'q4', personality: 'p:b' }]
    const who = { id: 'v:x', personality: 'p:a' }
    expect(questionsFor(qs, who, {}).map((q) => q.id)).toEqual(['q1', 'q2', 'q3'])
    expect(questionsFor(qs, who, { q1: 'bad' }).map((q) => q.id)).toEqual(['q2', 'q3'])
    expect(questionsFor(qs, who, { q1: 'bad', q2: 'good', q3: 'bad' }).map((q) => q.id)).toEqual(['q1', 'q2', 'q3'])
  })
  it('keeps friendship within its bounds', () => {
    expect(befriend(1, -3)).toBe(0)
    expect(befriend(99, 4)).toBe(100)
    expect(fill('рад{a}, проснул{sya}', endings(true))).toBe('рада, проснулась')
    expect(fill('рад{a}, проснул{sya}', endings(false))).toBe('рад, проснулся')
  })
  it('has lines for a mood, for one villager and for how their story ended', () => {
    const own: LineDef[] = [
      ...defs,
      { id: 'm', topic: 'greet', when: { mood: 'm:merry' }, lines: ['merry'] },
      { id: 'v', topic: 'greet', villager: 'v:x', when: { flag: 'arc_a' }, lines: ['after'] },
    ]
    expect(pickLine(own, 'greet', { ...s, mood: 'm:merry' }, never)).toBe('merry')
    expect(pickLine(own, 'greet', { ...s, villager: 'v:x', flags: ['arc_a'] }, never)).toBe('after')
    expect(pickLine(own, 'greet', { ...s, villager: 'v:x', flags: ['arc_b'] }, never)).toBe('general')
    expect(pickLine(own, 'greet', { ...s, villager: 'v:y', flags: ['arc_a'] }, never)).toBe('general')
  })
})

describe('the day a villager wakes up to', () => {
  const opts = { moods: { 'm:calm': 3, 'm:merry': 1 }, wardrobe: ['o:own', 'o:b', 'o:c'], changeChance: 0.5, seed: 7 }
  const v = { id: 'v:x', outfit: 'o:own' }
  it('is the same all that day, also when one comes back to it', () => {
    const days = Array.from({ length: 60 }, (_, day) => dayLook(v, { ...opts, day }))
    expect(Array.from({ length: 60 }, (_, day) => dayLook(v, { ...opts, day }))).toEqual(days)
    expect(new Set(days.map((d) => d.mood))).toEqual(new Set(['m:calm', 'm:merry']))
    // now and then other clothes, never "changed" into one's own
    const worn = days.map((d) => d.outfit)
    expect(new Set(worn)).toEqual(new Set([undefined, 'o:b', 'o:c']))
    expect(days.filter((d) => d.mood === 'm:calm').length).toBeGreaterThan(days.filter((d) => d.mood === 'm:merry').length)
  })
  it('rolls fairly: chances are between 0 and 1, all over', () => {
    const rolls = Array.from({ length: 2000 }, (_, d) => hash01(12345, 20400 + d, 'v:x:ask', 0))
    expect(rolls.every((r) => r >= 0 && r < 1)).toBe(true)
    for (let k = 0; k < 4; k++) {
      const share = rolls.filter((r) => Math.floor(r * 4) === k).length / rolls.length
      expect(share).toBeGreaterThan(0.2)
      expect(share).toBeLessThan(0.3)
    }
  })
  it('does without a wardrobe or moods', () => {
    expect(dayLook(v, { ...opts, moods: {}, wardrobe: [], day: 1 })).toEqual({ day: 1, mood: 'villagers:calm' })
    expect(weighted({ a: 0 }, 1, 1, 'x')).toBeNull()
  })
})
