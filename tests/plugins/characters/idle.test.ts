import { describe, expect, it } from 'vitest'
import { Idler, type Around } from '../../../src/plugins/characters/idle'

const RULES = { idleAfter: 6, idleEvery: 9, idleMore: 10 }
const FINE: Around = { indoors: false, night: false, cold: false, rain: false, busy: false }
const all = () => true

/** Everything someone does in `seconds` of standing about. */
function stands(around: Around, seconds = 3000, has: (m: string) => boolean = all, seed = 5) {
  const one = new Idler(seed)
  const did: Array<{ move: string; at: number }> = []
  for (let t = 0; t < seconds; t += 0.1) {
    const move = one.stand(0.1, RULES, around, has)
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
    const one = new Idler(3)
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
