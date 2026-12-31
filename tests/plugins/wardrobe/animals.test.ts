/** The animals one can be: bodies the neighbours have too, in colours nobody on the island has. */
import { describe, expect, it } from 'vitest'
import { dyeRules, rgbOf, toLab } from '../../../src/engine/models/skinDye'
import type { VillagerDef } from '../../../src/plugins/villagers'
import { changeOf, ofFace, wear, type Model } from '../../../src/plugins/wardrobe/dress'
import { repoJson5 } from '../../helpers/content'
import { bodyIn, LOOKS, MODELS, OPTIONS, STOCK } from './choices'

const { entries: villagers } = repoJson5<{ entries: VillagerDef[] }>('content/villagers/villagers.villagers.json5')
const animals = LOOKS.filter((o) => o.of === 'animals')
/** So far apart (OKLab, hundredths) are two of the cast in what tells them from each other (tests/plugins/villagers/cast.test.ts). */
const FAR = 20

describe('the animals to be', () => {
  it('are all the neighbours whose body can be dyed, and has a place for a patch on the clothes', () => {
    const dyed = [...MODELS].filter(
      ([id, m]) => id.startsWith('villagers:') && !id.endsWith('_light') && m.skinned?.surfaces?.some((s) => s.dye) && m.skinned.patches,
    )
    expect(animals.map((o) => o.skin).sort()).toEqual(dyed.map(([id]) => id).sort())
  })

  it.each(animals.map((o) => [o.id, o] as const))('%s is nobody’s double, and all of it is in colours of its own', (_, o) => {
    const { surfaces } = MODELS.get(o.skin)!.skinned!
    const { colors, fur } = bodyIn(o.skin)
    const channels = Object.keys(colors).filter((c) => c !== 'e')
    expect(Object.keys(o.palette).sort()).toEqual(channels.sort())
    expect([...fur].sort()).toEqual([...new Set(surfaces!.flatMap((s) => (s.dye && s.is === 'fur' ? [s.dye] : [])))].sort())
    const others = villagers.filter((v) => v.skin === o.skin)
    expect(others.length).toBeGreaterThan(0)
    for (const v of others) {
      const far = channels.filter((c) => {
        const theirs = v.colors[c] ? rgbOf(v.colors[c]) : dyeRules(MODELS.get(o.skin)!.skinned!, { [c]: '#000000' })[0]!.ref
        const [a, b] = [toLab(rgbOf(o.palette[c]!)), toLab(theirs)]
        return Math.hypot(...a.map((x, i) => x - b[i]!)) * 100 >= FAR
      })
      expect(far.filter((c) => fur.has(c)).length, `${v.id}: fur`).toBeGreaterThanOrEqual(1)
      expect(far.filter((c) => !fur.has(c)).length, `${v.id}: clothes`).toBeGreaterThanOrEqual(2)
    }
  })

  it('go by what they are, never by a neighbour’s name', () => {
    const names = villagers.map((v) => v.name)
    for (const o of LOOKS) expect(names).not.toContain(o.name)
  })

  it('change heads among themselves, and so do people', () => {
    for (const o of LOOKS) {
      const heads = STOCK.headsOf(o.skin)
      expect(heads[0]).toBe(o.skin)
      expect(heads.length, o.id).toBeGreaterThan(3)
      for (const head of heads) expect(LOOKS.find((l) => l.skin === head)!.of, `${head} on ${o.skin}`).toBe(o.of)
    }
  })

  it('every channel of the face has colours to choose from, for fur other than for hair and skin', () => {
    for (const { skin } of LOOKS) {
      const body = bodyIn(skin)
      for (const c of Object.keys(body.colors).filter((one) => ofFace(one, body)))
        expect(
          OPTIONS.filter((o) => o.kind === 'color' && o.channel === (c === 'b' ? 'h' : c) && o.fur === body.fur.has(c)).length,
          `${skin} ${c}`,
        ).toBeGreaterThan(3)
    }
  })

  it('are put on whole: their own head, their own colours', () => {
    const now = { shape: 'skinned', ref: 'player:curly', head: 'player:boy', palette: { h: '#010101' } } as unknown as Model
    const fox = animals.find((o) => o.id === 'wardrobe:look_fox')!
    expect(wear(now, changeOf(fox, STOCK))).toEqual({ shape: 'skinned', ref: fox.skin, palette: fox.palette, clothing: {}, wear: {} })
  })
})
