/** Everyone who can talk has something to do it with: eyes and a mouth in every skinned character's file description. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'

const packs = readdirSync('content', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('models.json5'))
const models = packs.flatMap((f) => JSON5.parse<object[]>(readFileSync(join('content', f), 'utf8'))).map((m) => ModelDefSchema.parse(m) as ModelDef)
const skinned = models.filter((m) => m.skinned)

describe('characters from files', () => {
  it('are the ones expected here', () => expect(skinned.length).toBeGreaterThanOrEqual(20))

  it.each(skinned.map((m) => [m.id, m.skinned!] as const))('%s has eyes and a mouth under them', (_, s) => {
    expect(s.eyes, 'eyes').toBeDefined()
    expect(s.mouth, 'mouth').toBeDefined()
    const { left, right } = s.eyes!
    expect(left[0]).toBeGreaterThan(0)
    expect(right[0]).toBeLessThan(0)
    expect(s.mouth!.at[1]).toBeLessThan(Math.min(left[1], right[1]))
    // in the middle, and narrower than the face
    expect(Math.abs(s.mouth!.at[0])).toBeLessThan(0.02)
    expect(s.mouth!.wide).toBeLessThan(left[0])
  })

  it('the player smiles, droops and laughs with a mouth the game draws, whichever of the looks is worn', () => {
    const looks = skinned.filter((m) => m.id.startsWith('player:'))
    expect(looks).toHaveLength(5)
    for (const m of looks) expect(m.skinned!.mouth!.drawn, m.id).toBe(true)
  })
})
