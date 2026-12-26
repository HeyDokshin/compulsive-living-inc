import { readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { runFrame } from '../../../src/plugins/museum/layout'
import { seat } from '../../../src/plugins/museum/places'
import { repoJson5 } from '../../helpers/content'
import { hallPlan, LAYOUTS, STANDS } from '../../helpers/museum'

type Entries<T> = { entries: T[] } | T[]
const rows = <T>(path: string): T[] => {
  const read = repoJson5<Entries<T>>(path)
  return Array.isArray(read) ? read : read.entries
}
const packs = (what: string) =>
  readdirSync('content').flatMap((pack) =>
    readdirSync(`content/${pack}`).includes(`${what}.json5`) ? rows<{ id: string }>(`content/${pack}/${what}.json5`) : [],
  )
const MODELS = new Set(packs('models').map((m) => m.id))
const SPECIES = packs('collection.species') as Array<{ id: string; kind: string; place?: string[]; tags?: string[] }>

it('every case is built as a stand there is, of models there are', () => {
  const used = new Set(LAYOUTS.flatMap((l) => Object.values(hallPlan(l.id).cases).map((c) => c.stand)))
  for (const s of STANDS.values()) if (s.apart) for (const inner of Object.values(s.apart)) used.add(inner)
  expect([...used].filter((id) => !STANDS.has(id))).toEqual([])
  expect([...STANDS.keys()].filter((id) => !used.has(id))).toEqual([])
  const named = [...STANDS.values()].flatMap((s) => [...s.things.map((t) => t.model), ...s.perches.flatMap((p) => (p.on ? [p.on] : []))])
  expect(named.filter((id) => !MODELS.has(id))).toEqual([])
})

it('an open scene has a perch for everyone who lives in it, inside its edges', () => {
  const island = SPECIES.filter((s) => !s.tags?.includes('expeditions:islet'))
  for (const { id } of LAYOUTS) {
    const p = hallPlan(id)
    const cases = Object.entries(p.cases)
    const seated = seat(
      'bug',
      island,
      cases.map(([c, def]) => ({ def, cells: p.slots[c]!.length })),
    )
    cases.forEach(([c, def], i) => {
      const { perches, apart } = STANDS.get(def.stand)!
      if (def.holds !== 'bug' || apart) return
      const run = p.runs.find((r) => r.of === c)!
      expect(seated[i]!.flat().length, `${id} ${c}`).toBeLessThanOrEqual(perches.length)
      const { long, deep } = runFrame(run)
      for (const { at } of perches) {
        expect(at[0] > 0 && at[0] < long, `${def.stand} ${at.join()}`).toBe(true)
        expect(at[2] > 0 && at[2] < deep, `${def.stand} ${at.join()}`).toBe(true)
      }
    })
  }
})
