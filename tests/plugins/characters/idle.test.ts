import { describe, expect, it } from 'vitest'
import { Config as VisitorsConfig } from '../../../src/plugins/visitors'
import { seededRandom } from '../../../src/sdk'
import { GESTURES, Idler, MOST_TEMPO, type Around, type Habits } from '../../../src/shared/idle'
import { repoJson5 } from '../../helpers/content'

const RULES = { idleAfter: 6, idleEvery: 9, idleMore: 10 }
const FINE: Around = { indoors: false, night: false, cold: false, rain: false, busy: false }
const all = () => true

/** Everything someone does in `seconds` of standing about. */
function stands(around: Around, seconds = 3000, has: (m: string) => boolean = all, seed = 5, habits?: Habits) {
  const one = new Idler(seededRandom(seed))
  const did: Array<{ move: string; at: number }> = []
  for (let t = 0; t < seconds; t += 0.1) {
    const move = one.stand(0.1, RULES, around, has, habits)
    if (move) did.push({ move, at: t })
  }
  return did
}
const kinds = (did: ReturnType<typeof stands>) => new Set(did.map((d) => d.move))

describe('someone with nothing to do', () => {
  it('waits first, then does something every now and then, never the same twice running', () => {
    const did = stands(FINE)
    expect(did[0]!.at).toBeGreaterThanOrEqual(6)
    expect(did.length).toBeGreaterThan(3000 / 20)
    expect(did.length).toBeLessThan(3000 / 9)
    for (let i = 1; i < did.length; i++) expect(did[i]!.move).not.toBe(did[i - 1]!.move)
  })

  it('shivers only in the cold, wipes the rain off only in the rain, and not under a roof', () => {
    expect([...kinds(stands(FINE))].filter((m) => ['shiver', 'warm', 'wipe'].includes(m))).toEqual([])
    expect(kinds(stands({ ...FINE, cold: true })).has('shiver')).toBe(true)
    expect(kinds(stands({ ...FINE, rain: true })).has('wipe')).toBe(true)
    const home = kinds(stands({ ...FINE, indoors: true, cold: true, rain: true }))
    for (const m of ['shiver', 'warm', 'wipe', 'skyward']) expect(home.has(m)).toBe(false)
  })

  it('keeps a full hand off the face', () => {
    const did = kinds(stands({ indoors: false, night: true, cold: true, rain: true, busy: true }))
    expect([...did].sort()).toEqual(['peer', 'rock', 'roll'])
  })

  it('yawns mostly at night', () => {
    const share = (a: Around) => stands(a).filter((d) => d.move === 'yawn').length / stands(a).length
    expect(share({ ...FINE, night: true })).toBeGreaterThan(share(FINE) * 4)
  })

  it('makes only moves its model has, and none if it has none', () => {
    expect([...kinds(stands(FINE, 3000, (m) => m === 'rock' || m === 'brush'))].sort()).toEqual(['brush', 'rock'])
    expect(stands(FINE, 300, () => false)).toEqual([])
  })

  it('breaks off when there is something to do, and waits anew', () => {
    const one = new Idler(seededRandom(3))
    let move: string | null = null
    while (!move) move = one.stand(0.5, RULES, FINE, all)
    expect(one.busy()).toBe(move)
    expect(one.busy()).toBeNull()
    let waited = 0
    while (!one.stand(0.1, RULES, FINE, all)) waited += 0.1
    expect(waited).toBeGreaterThanOrEqual(5.9)
  })

  it('is not in step with the next one', () => {
    expect(stands(FINE, 200, all, 1)).not.toEqual(stands(FINE, 200, all, 2))
  })
})

describe('habits of one’s own', () => {
  const HOUR = 3600
  const own = (habits: Habits | undefined, around = FINE, seconds = 10 * HOUR) => stands(around, seconds, all, 5, habits)
  const count = (did: ReturnType<typeof stands>, move: string) => did.filter((d) => d.move === move).length

  it('without any, the row is what it always was', () => {
    const row = [
      'roll 8.3',
      'brush 24.7',
      'stretch 42.3',
      'peer 55.0',
      'roll 66.3',
      'stretch 84.0',
      'peer 94.7',
      'stretch 110.2',
      'scratch 127.7',
      'yawn 140.6',
    ]
    for (const none of [undefined, {}, { tempo: 1, moves: {} }])
      expect(
        own(none, FINE, 150)
          .slice(0, row.length)
          .map((d) => `${d.move} ${d.at.toFixed(1)}`),
      ).toEqual(row)
  })

  it('a move of no weight is never made', () => {
    const night = { ...FINE, night: true }
    expect(count(own(undefined, night, HOUR), 'yawn')).toBeGreaterThan(10)
    expect(count(own({ moves: { yawn: 0 } }, night, HOUR), 'yawn')).toBe(0)
  })

  it('a move of more weight is made more, but only where it is made at all', () => {
    expect(count(own({ moves: { yawn: 3 } }), 'yawn')).toBeGreaterThan(count(own(undefined), 'yawn') * 2)
    expect(count(own({ moves: { shiver: 9 } }), 'shiver')).toBe(0)
  })

  it('twice the tempo is twice as often, and none is standing still', () => {
    const ratio = own({ tempo: 2 }).length / own(undefined).length
    expect(ratio).toBeGreaterThan(1.8)
    expect(ratio).toBeLessThan(2.2)
    expect(own({ tempo: 0 }, FINE, HOUR)).toEqual([])
  })

  it('the only move left comes again and again, a wait passed over in between', () => {
    const did = own({ moves: Object.fromEntries(GESTURES.map((g) => [g, g === 'rock' ? 1 : 0])) }, FINE, HOUR)
    expect(new Set(did.map((d) => d.move))).toEqual(new Set(['rock']))
    expect(did.length).toBeGreaterThan(HOUR / (2 * (RULES.idleEvery + RULES.idleMore)))
    for (let i = 1; i < did.length; i++) expect(did[i]!.at - did[i - 1]!.at).toBeGreaterThanOrEqual(2 * RULES.idleEvery - 0.2)
  })

  it('with every move at nothing one just stands', () => {
    expect(own({ moves: Object.fromEntries(GESTURES.map((g) => [g, 0])) }, FINE, HOUR)).toEqual([])
  })
})

describe('the habits in the content', () => {
  type Who = { id: string; habits?: Habits }
  const entries = (path: string): Who[] => {
    const file = repoJson5<Who[] | { entries: Who[] }>(path)
    return Array.isArray(file) ? file : file.entries
  }
  const characters = entries('content/villagers/villagers.personalities.json5')
  const mentors = entries('content/workshops/workshops.trades.json5')
  const guests = entries('content/events/events.guests.json5')
  const people = Object.entries(VisitorsConfig.parse({}).people).map(([id, p]) => ({ id, habits: p.habits }))

  it('are of gestures there are, no faster than a gesture takes', () => {
    const wrong: string[] = []
    for (const { id, habits } of [...characters, ...mentors, ...guests, ...people]) {
      for (const [move, weight] of Object.entries(habits?.moves ?? {})) if (!GESTURES.includes(move) || !(weight >= 0)) wrong.push(`${id}: ${move} ${weight}`)
      const tempo = habits?.tempo ?? 1
      if (!(tempo > 0 && tempo <= MOST_TEMPO)) wrong.push(`${id}: tempo ${tempo}`)
    }
    expect(wrong).toEqual([])
  })

  it('are there for every character of a neighbour, every mentor, the skinned guests and Mira, and no two are alike', () => {
    const skinned = (guests as Array<Who & { skin?: string }>).filter((g) => g.skin)
    const all = [...characters, ...mentors, ...skinned, people.find((p) => p.id === 'mira')!]
    expect(all.filter((w) => !w.habits).map((w) => w.id)).toEqual([])
    expect(new Set(all.map((w) => JSON.stringify(w.habits))).size).toBe(all.length)
    const of = (id: string) => characters.find((c) => c.id === id)!.habits!
    expect(of('villagers:sleepy').moves!.yawn).toBeGreaterThan(1)
    expect(of('villagers:sporty').moves!.stretch).toBeGreaterThan(1)
    expect(of('villagers:shy').tempo).toBeLessThan(1)
    expect(of('villagers:bookish').moves!.brush).toBeGreaterThan(1) // (the one gesture with the eyes down)
  })

  it('the sleepy one yawns three times as often as others by day', () => {
    const yawns = (habits?: Habits) => {
      const one = new Idler(seededRandom(5))
      let n = 0
      // (a thousand hours: by day a yawn is rare)
      for (let i = 0; i < 1000 * 3600 * 2; i++) if (one.stand(0.5, RULES, FINE, all, habits) === 'yawn') n++
      return n
    }
    const ratio = yawns(characters.find((c) => c.id === 'villagers:sleepy')!.habits) / yawns()
    expect(ratio).toBeGreaterThan(2.8)
    expect(ratio).toBeLessThan(3.2)
  })
})
