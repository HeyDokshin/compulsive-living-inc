/** One cast: every neighbour, and Efim, is drawn by one of the character models; those who share one look like two people. */
import { describe, expect, it } from 'vitest'
import { ModelDefSchema, WEAR, type ModelDef, type WearSlot } from '../../../src/engine/models/defs'
import { channelsOf, dyeRules, dyeSpot, rgbOf, toLab } from '../../../src/engine/models/skinDye'
import { EFIM_LOOK } from '../../../src/plugins/lighthouse/efim'
import type { OutfitDef, VillagerDef } from '../../../src/plugins/villagers'
import { dressOf, modelIn } from '../../../src/plugins/villagers/dress'
import { repoJson5 } from '../../helpers/content'

type Skinned = NonNullable<ModelDef['skinned']>
const { entries: villagers } = repoJson5<{ entries: VillagerDef[] }>('content/villagers/villagers.villagers.json5')
const { entries: outfits } = repoJson5<{ entries: OutfitDef[] }>('content/villagers/villagers.outfits.json5')
const outfitOf = (id: string) => outfits.find((o) => o.id === id)
const models = new Map<string, Skinned>()
for (const pack of ['villagers', 'events', 'workshops'])
  for (const m of repoJson5<{ id: string; skinned?: object }[]>(`content/${pack}/models.json5`))
    if (m.skinned) models.set(m.id, ModelDefSchema.parse({ id: m.id, skinned: m.skinned }).skinned!)

/** Everyone who is drawn by a model somebody else may have too: whose it is by right goes first. */
const cast = [
  ...['events:pip', 'events:bruno', 'workshops:iya', 'workshops:runa', 'workshops:lukyan'].map((skin) => ({
    id: skin,
    skin,
    colors: {},
    scale: 1,
    wear: {},
  })),
  ...villagers.map((v) => ({ id: v.id, skin: v.skin, colors: v.colors, scale: v.scale ?? 1, wear: v.wear ?? {} })),
  {
    id: 'efim',
    skin: EFIM_LOOK.ref,
    colors: { ...EFIM_LOOK.palette, t: EFIM_LOOK.clothing.t.color },
    scale: EFIM_LOOK.scale,
    wear: EFIM_LOOK.wear,
  },
]
const worn = (wear: object) => Object.entries(wear) as [WearSlot, string][]
const pairs = cast.flatMap((a, i) => cast.slice(i + 1).flatMap((b) => (a.skin && a.skin === b.skin ? [[a, b] as const] : [])))

/** What a channel of someone's looks like: their dye, or the colour it has in the model. */
const colour = ({ skin, colors }: { skin?: string; colors: Record<string, string> }, channel: string) =>
  colors[channel] ? rgbOf(colors[channel]) : dyeRules(models.get(skin!)!, { [channel]: '#000000' })[0]?.ref
/** How far apart they are in it (OKLab, hundredths: about what one step is to the eye). */
const apart = (a: (typeof cast)[number], b: (typeof cast)[number], channel: string) => {
  const [p, q] = [colour(a, channel), colour(b, channel)].map((c) => c && toLab(c))
  return p && q ? Math.hypot(...p.map((v, i) => v - q[i]!)) * 100 : 0
}
const FAR = 20
/** Is a channel the fur's (a face, a blaze), and not some clothes'? */
const ofFur = (skin: string, channel: string) => models.get(skin)!.surfaces!.some((s) => s.dye === channel && s.is === 'fur')

describe('the cast', () => {
  it('is the neighbours the island always had, by the same names', () => {
    expect(villagers.map((v) => `${v.id.replace('villagers:', '')} ${v.name}`)).toEqual([
      'ponchik Пончик',
      'iriska Ириска',
      'pryg Прыг',
      'kuvshinka Кувшинка',
      'kryak Кряк',
      'murka Мурка',
      'kudryashka Кудряшка',
      'syrok Сырок',
      'kolyuchka Колючка',
      'bublik Бублик',
      'plombir Пломбир',
      'shishka Шишка',
      'pyatnyshko Пятнышко',
      'pirozhok Пирожок',
      'ugu Угу',
      'tuchka Тучка',
      'gvozdik Гвоздик',
      'klyaksa Клякса',
      'zefirka Зефирка',
      'klever Клевер',
      'ryabinka Рябинка',
      'khlyastik Хлястик',
      'pugovka Пуговка',
    ])
  })

  it.each(cast.map((c) => [c.id, c] as const))('%s is drawn by a character model, and dyed only where it has a channel', (_, c) => {
    const model = models.get(c.skin ?? '')
    expect(model).toBeDefined()
    const things = worn(c.wear).map(([slot]) => WEAR[slot].key as string)
    expect(channelsOf(model!)).toEqual(expect.arrayContaining(Object.keys(c.colors).filter((k) => k !== 'e' && !things.includes(k))))
    if ('e' in c.colors) expect(model!.eyes?.drawn).toBe(true)
  })

  it('no model is shared by more than two', () => {
    expect(pairs).toHaveLength(12)
    expect(new Set(pairs.map(([a]) => a.skin)).size).toBe(12)
  })

  it.each(pairs.map(([a, b]) => [a.id, b.id, a, b] as const))('%s and %s are nobody’s idea of the same person', (_a, _b, a, b) => {
    const [fur, clothes] = [true, false].map((is) => channelsOf(models.get(a.skin!)!).filter((c) => ofFur(a.skin!, c) === is && apart(a, b, c) >= FAR))
    expect(fur!.length, 'fur').toBeGreaterThanOrEqual(1)
    expect(clothes!.length, 'clothes').toBeGreaterThanOrEqual(2)
    expect(Math.abs(a.scale - b.scale), 'height').toBeGreaterThanOrEqual(0.049)
  })

  it('whoever is drawn by somebody else’s model has a thing or two of their own to wear, and its owner none', () => {
    const things = new Map(repoJson5<ModelDef[]>('content/worn/models.json5').map((m) => [m.id, m]))
    for (const [a, b] of pairs) {
      const [owner, other] = a.id === a.skin ? [a, b] : [b, a]
      expect(owner.id).toBe(owner.skin)
      expect(owner.wear, owner.id).toEqual({})
      for (const [slot, id] of worn(other.wear)) {
        expect(Object.keys(things.get(id)?.palette ?? {}), `${other.id}: ${id}`).toContain(WEAR[slot].key)
        const place = models.get(other.skin!)!.attachment?.find((a) => a.slot === slot)
        expect(place && !place.own, `${other.id}: ${slot}`).toBe(true)
      }
      expect(worn(other.wear).length, other.id).toBeLessThanOrEqual(2)
    }
    // (a penguin in a hat of its own and an otter with goggles and a kerchief are told by those)
    const bare = pairs.flat().filter((c) => c.id !== c.skin && !worn(c.wear).length)
    expect(bare.map((c) => c.id)).toEqual(['villagers:plombir', 'villagers:ugu'])
    // and no two have the same thing of the same colour
    const all = cast.flatMap((c) => worn(c.wear).map(([slot, id]) => `${id} ${(c.colors as Record<string, string>)[WEAR[slot].key] ?? ''}`))
    expect(new Set(all).size).toBe(all.length)
  })

  it('nothing is left of the badger’s blaze on the marten: from its white to the black all is of one colour', () => {
    const [model, { colors }] = [models.get('events:bruno')!, villagers.find((v) => v.id === 'villagers:shishka')!]
    const rules = dyeRules(model, colors)
    const shades = ['#f0e9dd', '#a09990', '#716a60', '#39342d'].map(rgbOf)
    // (the crown and the back of the head, in and beside the blaze)
    for (const [x, y] of [
      [0.1, 1.31],
      [0.1, 1.6],
      [0.2, 1.4],
    ] as const)
      for (let i = x < 0.17 ? 0 : 15; i <= 45; i++) {
        const [from, to] = [shades[Math.floor(i / 15)]!, shades[Math.min(3, Math.floor(i / 15) + 1)]!]
        const shade = from.map((c, k) => c + ((to[k]! - c) * (i % 15)) / 15) as unknown as typeof from
        const off = toLab(dyeSpot(model, rules, shade, x, y, -0.3)).map((c, k) => c - toLab(rgbOf(colors.d!))[k]!)
        expect(Math.hypot(...off) * 100, `${x} ${y} ${i}`).toBeLessThan(12)
      }
  })

  it('no two of a kind go by the same word', () => {
    expect(new Set(villagers.map((v) => v.animal)).size).toBe(villagers.length)
  })
})

describe('what one of the cast is seen in', () => {
  it.each(villagers.map((v) => [v.id, v] as const))('%s: their own body and colours in any outfit, one the game no longer has too', (_, v) => {
    const own = dressOf(v, outfitOf)
    expect(modelIn(v, own)).toMatchObject({ shape: 'skinned', ref: v.skin, palette: v.colors, wear: v.wear })
    expect(dressOf(v, outfitOf, 'villagers:outfit_of_an_older_game')).toEqual(own)
    for (const { id } of outfits) expect(dressOf(v, outfitOf, id).skin, id).toBe(v.skin)
  })
})
