import { describe, expect, it } from 'vitest'
import { checkArc, checkCross, closingId, exchangeId, exchangeScenes, openingId, scenesOf, type ChapterText } from '../../../src/plugins/stories/script'
import {
  advance,
  anyWayDone,
  begin,
  close,
  freshArc,
  loadArc,
  progressOf,
  talkedWith,
  waysDone,
  type Circumstances,
  type Way,
} from '../../../src/plugins/stories/story'
import { checkScript, SceneRunner } from '../../../src/plugins/scenes/script'

const ways: Way[] = [
  { do: 'bring', item: 'core:wood', count: 3 },
  { do: 'visit', place: 'pond', count: 1 },
  { do: 'talk', count: 2 },
  { do: 'bring', item: 'core:stick', count: 1, minHearts: 3 },
]
const now = (over: Partial<Circumstances> = {}): Circumstances => ({ hearts: 0, have: () => 0, neighbours: 5, reachable: () => true, ...over })

describe("a neighbour's story", () => {
  it('takes any one way, and an easier one only from friends', () => {
    const s = freshArc()
    expect(waysDone(s, ways, now({ have: () => 9 }))).toEqual([]) // not asked yet
    begin(s, 'c1', 'good')
    expect(waysDone(s, ways, now())).toEqual([])
    expect(waysDone(s, ways, now({ have: (i) => (i === 'core:wood' ? 3 : 0) }))).toEqual([0])
    expect(waysDone(s, ways, now({ have: (i) => (i === 'core:stick' ? 1 : 0) }))).toEqual([])
    expect(waysDone(s, ways, now({ hearts: 3, have: (i) => (i === 'core:stick' ? 1 : 0) }))).toEqual([3])
    expect(advance(s, ways, 'visit', 1, (w) => w.place === 'pond')).toBe(true)
    expect(waysDone(s, ways, now())).toEqual([1])
    expect(advance(s, ways, 'visit', 1)).toBe(false) // there already
  })
  it('counts each neighbour once, and never asks for more than live here', () => {
    const s = freshArc()
    begin(s, 'c1', 'neutral')
    expect(talkedWith(s, ways, 'v:a')).toBe(true)
    expect(talkedWith(s, ways, 'v:a')).toBe(false)
    expect(waysDone(s, ways, now())).toEqual([])
    expect(waysDone(s, ways, now({ neighbours: 1 }))).toEqual([2])
    expect(talkedWith(s, ways, 'v:b')).toBe(true)
    expect(waysDone(s, ways, now())).toEqual([2])
  })
  it('lets a visit pass on an island without such a place', () => {
    const s = freshArc()
    begin(s, 'c1', 'bad')
    expect(progressOf(s, ways[1]!, 1, now({ reachable: () => false }))).toEqual({ have: 1, need: 1 })
  })
  it('says that a way is done exactly when it can say which', () => {
    const differ: string[] = []
    for (const act of ['bring', 'visit', 'act', 'talk'] as const)
      for (const ending of [undefined, 'a'] as const)
        for (const reachable of [true, false])
          for (const progress of [0, 1, 2])
            for (const neighbours of [0, 1, 5])
              for (const minHearts of [0, 3]) {
                const way: Way = { do: act, item: 'core:wood', place: 'grove', count: 2, ending, minHearts }
                const s = { ...freshArc(), started: true, progress: [progress] }
                const c = now({ neighbours, reachable: () => reachable, have: () => progress })
                if (anyWayDone(s, [way], c) !== waysDone(s, [way], c).length > 0) differ.push(JSON.stringify({ way, reachable, progress, neighbours }))
              }
    expect(differ).toEqual([])
  })
  it('a visit that decides the ending is never passed for free, and the map says the same as the talk', () => {
    const s = freshArc()
    begin(s, 'c3', 'good')
    const nowhere = now({ reachable: () => false })
    const last: Way[] = [{ do: 'visit', place: 'pond', count: 1, ending: 'a' }]
    expect([waysDone(s, last, nowhere), anyWayDone(s, last, nowhere)]).toEqual([[], false])
    expect([waysDone(s, ways, nowhere), anyWayDone(s, ways, nowhere)]).toEqual([[1], true])
  })
  it('goes on after any answer, counts an answer once, and ends by the deed', () => {
    const s = freshArc()
    expect(begin(s, 'c1', 'bad')).toBe('bad')
    expect(close(s, 3, ways[0])).toBeNull()
    expect(s).toMatchObject({ done: 1, started: false, progress: [], talked: [] })
    expect(close(s, 3, ways[0])).toBeNull() // nothing is open: nothing happens
    expect(s.done).toBe(1)
    begin(s, 'c2', 'neutral')
    close(s, 3, ways[0])
    expect(begin(s, 'c3', 'good')).toBe('good')
    expect(begin(s, 'c3', 'bad')).toBeNull()
    expect(s.answers).toEqual({ c1: 'bad', c2: 'neutral', c3: 'good' })
    expect(close(s, 3, { do: 'bring', count: 1, ending: 'b' })).toBe('b')
    expect(s).toMatchObject({ done: 3, ending: 'b' })
    expect(close(s, 3, ways[0])).toBeNull()
  })
  it('comes back from a save as it was, and from a broken one whole', () => {
    const s = freshArc()
    begin(s, 'c1', 'good')
    advance(s, ways, 'visit', 1)
    talkedWith(s, ways, 'v:a')
    expect(loadArc(JSON.parse(JSON.stringify(s)), 3)).toEqual(s)
    expect(loadArc(null, 3)).toEqual(freshArc())
    expect(loadArc({ done: 99, started: true, progress: [null, -2], talked: [4], answers: { c1: 'evil' } }, 3)).toEqual({
      ...freshArc(),
      done: 3,
      progress: [0, 0],
      ending: 'a',
    })
  })
})

describe('chapters as scenes', () => {
  const ch: ChapterText = {
    id: 't:one',
    opening: {
      lines: ['Hello', { emote: 'e:x' }],
      ask: 'Well?',
      answers: [
        { text: 'A', fit: 'good', reply: 'ra' },
        { text: 'B', fit: 'neutral', reply: 'rb' },
        { text: 'C', fit: 'bad', reply: 'rc' },
      ],
      after: ['Do it'],
    },
    closing: { lines: ['Done'], friend: 'Friend' },
  }
  const cast = { name: 'N', voice: 300, speed: 0.03 }
  it('every answer is heard, replied to and leads to the same task', () => {
    const [open, shut] = scenesOf(ch, cast)
    expect(open!.id).toBe(openingId(ch.id))
    expect(shut!.id).toBe(closingId(ch.id))
    expect(checkScript(open as never)).toEqual([])
    const ask = open!.steps.find((s) => s.ask)!.ask!
    expect(ask.map((a) => a.label).sort()).toEqual(['A', 'B', 'C'])
    for (const a of ask) {
      const r = new SceneRunner(open!.steps as never)
      while (r.step && !r.step.ask) r.next()
      r.next(a.goto)
      const said: unknown[] = []
      for (; r.step; r.next()) said.push(r.step.run ?? r.step.text)
      const fit = ch.opening.answers.find((x) => x.text === a.label)!
      expect(said).toEqual([`fit:${fit.fit}`, fit.reply, 'Do it'])
    }
  })
  it('has a closing scene for each ending', () => {
    const last = { ...ch, closing: { ...ch.closing, byEnding: { a: ['ea'], b: ['eb'] } } }
    const ids = scenesOf(last, cast).map((s) => s.id)
    expect(ids).toEqual(['t:one_open', 't:one_close_a', 't:one_close_b'])
  })
  it('notices what would leave a player stuck', () => {
    const bad = { ...ch, task: { ways: [{ do: 'talk' as const, count: 1 }] } }
    expect(checkArc([bad])).toEqual(expect.arrayContaining(['1 chapters instead of 3', 't:one: no way open to everyone at any hour']))
  })
  it('gives the other neighbour of a story of two a voice and lines of their own', () => {
    const two = { ...ch, opening: { ...ch.opening, lines: ['Hello', { other: 'And hello' }] }, closing: { lines: ['Done', { other: 'Done too' }] } }
    const guest = { name: 'G', voice: 200, speed: 0.04 }
    const [open, shut] = scenesOf(two, cast, guest)
    expect(open!.cast).toEqual({ who: cast, other: guest })
    expect(checkScript(open as never)).toEqual([])
    expect(open!.steps[1]).toEqual({ say: 'other', text: 'And hello' })
    expect(shut!.steps.map((x) => x.say)).toEqual(['who', 'other'])
    // a story of one has no such part to cast
    expect(scenesOf(ch, cast)[0]!.cast).toEqual({ who: cast })
    const walk = { do: 'visit' as const, place: 'pond', count: 1 }
    expect(checkCross({ ...two, task: { ways: [walk] } })).toEqual([])
    expect(checkCross({ ...ch, task: { ways: [{ do: 'bring' as const, item: 'x', count: 1, ending: 'a' as const }] } })).toEqual([
      't:one: no walk open to everyone',
      't:one: an ending in a story of two',
      't:one: the other one says nothing',
    ])
  })
  it('says what an exchange needs, and thanks for it, as two short scenes', () => {
    const [need, done] = exchangeScenes({ id: 't:x', need: 'Bring it', thanks: 'Thanks' }, cast)
    expect(need).toMatchObject({ id: exchangeId('t:x', false), steps: [{ say: 'who', text: 'Bring it' }] })
    expect(done).toMatchObject({ id: exchangeId('t:x', true), steps: [{ say: 'who', text: 'Thanks' }] })
    expect(checkScript(need as never)).toEqual([])
  })
})
