/** Which dye a spot of a body takes, by its colour and its place: a tail is not trousers, a cuff is not fur. */
import { expect, it } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { gapTo, spotOf } from '../../../src/engine/models/skinKinds'
import { repoJson5 } from '../../helpers/content'

type Spot = readonly [r: number, g: number, b: number, y: number, x: number, z: number]

/** The dye of the surface nearest to the colour among those looked for at the place, as the picture is dyed. */
function dyeAt(id: string, [r, g, b, y, x, z]: Spot): string | undefined {
  const model = repoJson5<{ id: string }[]>(`content/${id.split(':')[0]}/models.json5`).find((m) => m.id === id)
  const gaps = ModelDefSchema.parse(model).skinned!.surfaces!.map((s) => ({ dye: s.dye, gap: gapTo(spotOf(s), r, g, b, y, x, z) }))
  return gaps.reduce((best, s) => (s.gap < best.gap ? s : best)).dye
}

it("Lukyan's tail takes no dye of his clothes, his cuffs and the hem of the apron take theirs", () => {
  for (const [spot, dye] of [
    // the tail: beside the trousers, at the height of the turn-ups and of the boots
    [[90, 62, 42, 0.5, 0.35, -0.4], undefined],
    [[83, 50, 31, 0.18, 0.4, -0.55], undefined],
    [[77, 47, 28, 0.09, 0.5, -0.55], undefined],
    // the same colours in front of it
    [[118, 83, 55, 0.5, 0.2, -0.19], 'p'],
    [[83, 50, 31, 0.18, 0.2, 0], 'p'],
    [[77, 47, 28, 0.09, 0.15, 0.1], 'o'],
    // (colours read from the file: the edge of a cuff, the hem, a strap on the back)
    [[173, 86, 54, 0.991, -0.655, 0.065], 't'],
    [[177, 83, 56, 0.968, -0.652, 0.061], 't'],
    [[121, 126, 100, 0.34, -0.36, 0.32], 'u'],
    [[60, 103, 101, 0.9, 0.1, -0.3], 'u'],
    [[133, 92, 62, 0.92, 0.8, 0.1], 's'],
  ] as const)
    expect(dyeAt('workshops:lukyan', spot), String(spot)).toBe(dye)
})

it("the grey hairs of Bublik's nape take one dye, the same as the dark ones about them", () => {
  for (const spot of [
    [58, 48, 44, 1.4, 0.05, -0.35],
    [100, 91, 87, 1.4, 0.05, -0.35],
    [143, 132, 128, 1.35, 0.1, -0.33],
    [100, 91, 87, 1.2, 0.2, -0.3],
  ] as const)
    expect(dyeAt('villagers:bublik', spot), String(spot)).toBe('d')
  // on the crown it is the edge of the white blaze
  expect(dyeAt('villagers:bublik', [100, 91, 87, 1.5, 0.12, 0])).toBe('a')
})
