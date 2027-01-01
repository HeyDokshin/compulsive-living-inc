/** Which dye a spot of a body takes, by its colour and its place: a tail is not trousers, a cuff is not fur. */
import { expect, it } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { dyeRules, dyeSpot, rgbOf, toLab, type Rgb } from '../../../src/engine/models/skinDye'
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

it("Shishka's paws are of the fur on her head, though the paws of the model are lighter than the black of its head", () => {
  const { surfaces } = repoJson5<{ id: string; skinned: object }[]>('content/events/models.json5').find((m) => m.id === 'events:bruno')!.skinned as {
    surfaces: object[]
  }
  const bruno = ModelDefSchema.parse({ id: 'a:b', skinned: { surfaces } }).skinned!
  const { colors } = repoJson5<{ entries: { id: string; colors: Record<string, string> }[] }>('content/villagers/villagers.villagers.json5').entries.find(
    (v) => v.id === 'villagers:shishka',
  )!
  const rules = dyeRules(bruno, colors)
  const off = (rgb: Rgb) => Math.hypot(...toLab(rgb).map((v, i) => v - toLab(rgbOf(colors.s!))[i]!))
  // (read from both files: the back of a paw, its palm, a finger; the black by an eye)
  for (const [r, g, b, y, x, z] of [
    [100, 95, 89, 0.995, 0.81, 0.04],
    [101, 96, 89, 0.969, 0.867, 0.139],
    [103, 94, 83, 1.015, 0.85, 0.077],
    [94, 84, 76, 1.036, 0.744, -0.05],
    [85, 80, 70, 0.933, 0.752, 0.166],
    [76, 71, 61, 0.989, 0.719, 0.136],
    [58, 51, 45, 1.476, 0.25, 0.35],
  ] as const)
    expect(off(dyeSpot(bruno, rules, [r / 255, g / 255, b / 255], x, y, z)), String([r, g, b])).toBeLessThan(0.11)
})

it("the edge of Pip's cuffs is the sweater's, the wing beyond it is not", () => {
  // (colours read from the file)
  for (const [spot, dye] of [
    [[206, 53, 55, 0.837, 0.581, 0.02], 't'],
    [[196, 46, 44, 0.849, 0.581, 0.003], 't'],
    [[238, 91, 94, 0.83, 0.586, 0.01], 't'],
    [[255, 238, 230, 0.745, -0.6, -0.113], 'S'],
    [[48, 49, 58, 0.843, 0.62, -0.05], 's'],
  ] as const)
    expect(dyeAt('events:pip', spot), String(spot)).toBe(dye)
})

it("Mira's tail and paws are fur, her cuffs wool to their edge, the points of the pattern are the pattern's", () => {
  // (colours read from the file)
  for (const [spot, dye] of [
    [[118, 77, 47, 0.5, 0.04, -0.42], 's'],
    [[112, 75, 49, 0.47, 0, -0.49], 's'],
    [[155, 82, 53, 0.44, 0.3, -0.33], 'a'],
    [[134, 84, 57, 0.95, 0.69, 0], 'a'],
    [[143, 86, 58, 1.04, 0.67, -0.04], 'a'],
    [[116, 74, 46, 0.95, 0.72, 0], 's'],
    [[126, 85, 59, 0.95, 0.8, 0], 's'],
    [[65, 101, 98, 0.89, 0.2, -0.3], 't'],
    // (under the jaw, as high as the cuffs of arms held out)
    [[128, 85, 58, 1.03, 0.1, 0.25], 's'],
    [[128, 85, 58, 1.03, -0.3, 0.1], 's'],
  ] as const)
    expect(dyeAt('museum:mira', spot), String(spot)).toBe(dye)
})

it("the straps, the side band and the edges of Kolyuchka's apron are the apron's, the chin and the legs beside them fur", () => {
  // (colours read from the file)
  for (const [spot, dye] of [
    [[203, 186, 158, 0.98, 0.28, 0.24], 'u'],
    [[197, 178, 153, 1.07, 0.32, 0.07], 'u'],
    [[205, 182, 156, 1.07, 0.32, 0.12], 'u'],
    [[203, 180, 155, 0.65, 0.38, 0.12], 'u'],
    [[202, 181, 155, 0.45, 0.37, 0.23], 'u'],
    [[196, 174, 147, 0.25, 0.1, 0.38], 'u'],
    [[216, 195, 173, 1.09, 0.25, 0.26], 'S'],
    [[196, 174, 147, 0.25, 0.25, 0.15], 'S'],
    [[135, 108, 89, 0.88, 0.77, 0.1], 'S'],
    [[171, 156, 140, 0.65, 0.2, -0.35], 'h'],
  ] as const)
    expect(dyeAt('villagers:kolyuchka', spot), String(spot)).toBe(dye)
})
