import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { setLocale, t } from '../../../src/engine/i18n/i18n'
import '../../../src/plugins/lighthouse/finaleStrings'
import '../../../src/plugins/lighthouse/nightStrings'
import '../../../src/plugins/lighthouse/strings'
import { PlaceFinder, type IslandMap, type WaterKind } from '../../../src/engine/world/places'
import {
  activeQuest,
  bump,
  chapterDone,
  complete,
  currentChapter,
  freshStory,
  loadStory,
  openings,
  progressOf,
  questOrder,
  settled,
  type StoryQuest,
} from '../../../src/plugins/lighthouse/story'

const chapters = [
  { id: 'b', order: 2 },
  { id: 'a', order: 1 },
]
const quests: StoryQuest[] = [
  { id: 'b1', chapter: 'b', order: 1, track: 'find', count: 2 },
  { id: 'a2', chapter: 'a', order: 2, track: 'catch', params: { kind: 'fish' }, count: 2 },
  { id: 'a1', chapter: 'a', order: 1, track: 'visit', count: 1 },
  { id: 'x', chapter: 'gone', order: 1, track: 'visit', count: 1 },
]

describe('lighthouse story', () => {
  const order = questOrder(chapters, quests)

  it('plays quests chapter by chapter, leaving out quests of unknown chapters', () => {
    expect(order.map((q) => q.id)).toEqual(['a1', 'a2', 'b1'])
    const s = freshStory()
    expect(activeQuest(order, s)).toBeNull()
    s.started = true
    expect(activeQuest(order, s)?.id).toBe('a1')
    expect(currentChapter(order, s)).toBe('a')
  })

  it('has open what the chapters done have opened, and looks it up anew when another quest is done', () => {
    const done: string[] = []
    let asked = 0
    const all = () => (
      asked++,
      [
        { id: 'a', opens: 'atlas' },
        { id: 'b', opens: 'light' },
      ]
    )
    let now = order
    const opened = openings(
      all,
      () => now,
      () => done,
    )
    expect([opened('atlas'), opened('light')]).toEqual([false, false])
    expect(asked).toBe(1)
    done.push('a1', 'a2')
    expect([opened('atlas'), opened('light')]).toEqual([true, false])
    done.push('b1')
    expect(opened('light')).toBe(true)
    expect(asked).toBe(3)
    // (a mod has added a quest to it)
    now = questOrder(chapters, [...quests, { id: 'a3', chapter: 'a', order: 3, track: 'visit', count: 1 }])
    expect(opened('atlas')).toBe(false)
  })

  it('counts only what the active quest tracks', () => {
    const s = { ...freshStory(), started: true }
    expect(bump(order, s, 'catch', 1)).toBeNull() // a1 is active, not a2
    complete(s, bump(order, s, 'visit', 1)!)
    expect(bump(order, s, 'catch', 1, (p) => p.kind === 'bug')).toBeNull()
    expect(bump(order, s, 'catch', 1, (p) => p.kind === 'fish')).toBeNull()
    expect(progressOf(order[1]!, s)).toBe(1)
    const done = bump(order, s, 'catch', 5, (p) => p.kind === 'fish')
    expect(done?.id).toBe('a2')
    complete(s, done!)
    expect(chapterDone(order, 'a', s.done)).toBe(true)
    expect(s.progress).toEqual({})
  })

  it('finds made before a find quest count for it', () => {
    const s = { ...freshStory(), started: true, done: ['a1', 'a2'], finds: ['f1', 'f2', 'f3'] }
    expect(progressOf(order[2]!, s)).toBe(2)
    expect(settled(order, s)?.id).toBe('b1')
    complete(s, settled(order, s)!)
    expect(activeQuest(order, s)).toBeNull()
    expect(currentChapter(order, s)).toBe('b')
  })

  it('what one had or did before a quest counts for it, and never takes progress back', () => {
    const gift: StoryQuest = { id: 'g', chapter: 'a', order: 1, track: 'donate', count: 1 }
    const shells: StoryQuest = { id: 's', chapter: 'a', order: 2, track: 'pick', params: { tag: '#x' }, count: 6 }
    const two = questOrder(chapters, [gift, shells])
    const s = { ...freshStory(), started: true }
    let have = 0
    const had = (q: StoryQuest) => (q.track === 'donate' ? 80 : have)
    expect(settled(two, s)).toBeNull()
    expect(settled(two, s, had)?.id).toBe('g')
    complete(s, gift)
    have = 4
    expect(settled(two, s, had)).toBeNull()
    expect(progressOf(shells, s)).toBe(4)
    // two more are picked up, the rest was sold meanwhile
    have = 0
    expect(settled(two, s, had)).toBeNull()
    expect(bump(two, s, 'pick', 2)?.id).toBe('s')
  })

  it('loads old or odd saves', () => {
    const s = loadStory({ started: true, done: ['a1', 'a1', 3 as never], finds: null as never })
    expect(s.done).toEqual(['a1'])
    expect(s.finds).toEqual([])
    expect(s.scenes).toEqual([])
    expect(loadStory(undefined)).toEqual(freshStory())
  })
})

/** A round island 40 × 40: sand at the edge, a hill in the middle, a river to the east sea, a pond. */
function island(): IslandMap {
  const S = 40
  const c = 20
  const kind = (x: number, z: number): WaterKind | null => {
    const d = Math.hypot(x - c, z - c)
    if (d > 16 || x < 0 || z < 0 || x >= S || z >= S) return 'sea'
    if (z === 20 && x > 24) return 'river'
    if (Math.hypot(x - 12, z - 28) < 2) return 'pond'
    return null
  }
  return {
    sizeX: S,
    sizeZ: S,
    water: kind,
    land: (x, z) => {
      if (kind(x, z)) return null
      const d = Math.hypot(x - c, z - c)
      return 9 + (d < 4 ? 2 : d < 8 ? 1 : 0)
    },
    sand: (x, z) => Math.hypot(x - c, z - c) > 14,
    tree: (x, z) => x < 12 && z < 14 && (x + z) % 3 === 0,
  }
}

describe('lighthouse places', () => {
  const f = new PlaceFinder(island(), 7)

  it('finds each kind where it belongs', () => {
    const m = island()
    const top = f.rank('peak')[0]!
    expect(Math.hypot(top.x - 20, top.z - 20)).toBeLessThan(4)
    const cape = f.rank('cape')[0]!
    expect(m.land(cape.x, cape.z)).not.toBeNull()
    expect(Math.hypot(cape.x - 20, cape.z - 20)).toBeGreaterThan(13)
    const pond = f.rank('pond')[0]!
    expect(Math.hypot(pond.x - 12, pond.z - 28)).toBeLessThan(4)
    const mouth = f.rank('river_mouth')[0]!
    expect(mouth.x).toBeGreaterThan(30)
    const grove = f.rank('grove')[0]!
    expect(grove.x).toBeLessThan(15)
    expect(f.rank('meadow')).toEqual([]) // no flowers on this island
  })

  it('keeps that far off the water', () => {
    const m = island()
    const wet = (x: number, z: number) => m.water(x, z) !== null
    const beside = (x: number, z: number) => [-1, 0, 1].some((dz) => [-1, 0, 1].some((dx) => wet(x + dx, z + dz)))
    const two = new PlaceFinder(m, 7, 2)
    for (const kind of ['pond', 'river'] as const) expect(two.rank(kind).some((p) => !beside(p.x, p.z))).toBe(true)
    const cape = two.rank('cape').find((p) => !beside(p.x, p.z))!
    expect(Math.hypot(cape.x - 20, cape.z - 20)).toBeGreaterThan(10)
  })

  it('picks places apart, falling back when a kind is missing', () => {
    const got = f.pick(
      [
        { id: 'a', kind: 'shore' },
        { id: 'b', kind: 'shore' },
        { id: 'c', kind: 'meadow' },
        { id: 'd', kind: 'peak' },
      ],
      { spacing: 8, avoid: [{ x: 20, z: 4 }] },
    )
    const ps = Object.values(got)
    expect(ps).toHaveLength(4)
    for (const p of ps) expect(Math.hypot(p.x - 20, p.z - 4)).toBeGreaterThanOrEqual(8)
    for (let i = 0; i < ps.length; i++)
      for (let k = i + 1; k < ps.length; k++) expect(Math.hypot(ps[i]!.x - ps[k]!.x, ps[i]!.z - ps[k]!.z)).toBeGreaterThanOrEqual(8)
    // the same island, the same places
    expect(new PlaceFinder(island(), 7).pick([{ id: 'a', kind: 'shore' }], { spacing: 8 })).toEqual({ a: got.a })
  })
})

describe('lighthouse texts', () => {
  it('every key the content uses is there in Russian and in English', () => {
    const dir = 'content/lighthouse'
    const keys = new Set<string>()
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.json5') && n !== 'models.json5'))
      for (const m of readFileSync(`${dir}/${f}`, 'utf8').matchAll(/'(lh\.[\w.]+)'/g)) keys.add(m[1]!)
    expect(keys.size).toBeGreaterThan(100)
    try {
      setLocale('ru')
      for (const k of keys) expect(t(k), k).not.toBe(k)
      setLocale('en')
      for (const k of keys) expect(/[а-яё]/i.test(t(k)), k).toBe(false)
    } finally {
      setLocale('ru')
    }
  })
})
