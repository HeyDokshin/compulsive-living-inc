import { BufferAttribute, BufferGeometry, Texture } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { KINDS, kindFinder, setKinds, setThin, type Surfaces } from '../../../src/engine/models/skinKinds'
import { repoJson5 } from '../../helpers/content'

const SKIN = 0
const FUR = 1
const HAIR = 2
const WOOL = 3
const CLOTH = 4
const LEATHER = 5
const METAL = 6
const GLOSS = 7

it('a spot is made of what its colour is nearest to, more by hue than by brightness', () => {
  const find = kindFinder([
    { color: '#f4bca0', is: 'skin' },
    { color: '#4a2414', is: 'hair' },
  ])
  expect(find(0xf0, 0xb8, 0x9c, 1)).toBe(SKIN)
  // shaded skin is skin still
  expect(find(0xb4, 0x86, 0x70, 1)).toBe(SKIN)
  expect(find(0x55, 0x2c, 0x18, 1)).toBe(HAIR)
})

it('the same colour can be one thing below and another above', () => {
  const find = kindFinder([
    { color: '#3b2820', is: 'leather', to: 0.3 },
    { color: '#3b2820', is: 'fur', from: 1 },
  ])
  expect(find(0x3b, 0x28, 0x20, 0.1)).toBe(LEATHER)
  expect(find(0x3b, 0x28, 0x20, 1.4)).toBe(FUR)
  expect(find(0x3b, 0x28, 0x20, 0.6)).toBe(-1)
})

it('a material may end so far to the side, the same on both', () => {
  const find = kindFinder([
    { color: '#534232', is: 'leather', within: 0.6 },
    { color: '#3f382f', is: 'fur' },
  ])
  expect(find(0x53, 0x42, 0x32, 1, 0.4)).toBe(LEATHER)
  expect(find(0x53, 0x42, 0x32, 1, -0.4)).toBe(LEATHER)
  expect(find(0x53, 0x42, 0x32, 1, 0.8)).toBe(FUR)
  expect(find(0x53, 0x42, 0x32, 1, -0.8)).toBe(FUR)
})

it('a vertex is asked about with its place to the side', () => {
  const data = new Uint8ClampedArray(256 * 256 * 4)
  for (let i = 0; i < data.length; i += 4) data.set([0x53, 0x42, 0x32, 255], i)
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data }) }) }) })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array([0.4, 1, 0, -0.8, 1, 0]), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(4), 2))
  setKinds(g, new Texture({} as HTMLImageElement), [
    { color: '#534232', is: 'leather', within: 0.6 },
    { color: '#3f382f', is: 'fur' },
  ])
  expect([0, 1].map((i) => g.getAttribute('kindA').array[i * 4 + FUR])).toEqual([0, 255])
  expect([0, 1].map((i) => g.getAttribute('kindB').array[i * 4 + LEATHER - 4])).toEqual([255, 0])
})

it("Bruno's paws are fur even where the backpack's colours run into them at a seam of the picture", () => {
  const bruno = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/events/models.json5').find((m) => m.id === 'events:bruno')!
  const find = kindFinder(bruno.skinned!.surfaces)
  // (colours read from the file at the thumb, at the back of a paw and on its palm)
  for (const [r, g, b, y, x] of [
    [103, 89, 70, 0.966, -0.732],
    [95, 77, 59, 0.974, -0.879],
    [110, 70, 57, 0.983, 0.876],
  ] as const)
    expect(find(r, g, b, y, x)).toBe(FUR)
  expect(find(0x53, 0x42, 0x32, 1, 0.3)).toBe(LEATHER)
  expect(find(0x7c, 0x67, 0x43, 0.97, 0.33)).toBe(METAL)
})

it("Pip's white is told apart by where it is: a face and wings of plumage, a knitted brim that hangs lower behind, a stripe", () => {
  const pip = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/events/models.json5').find((m) => m.id === 'events:pip')!
  const find = kindFinder(pip.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, kind] of [
    [251, 250, 243, 1.2, 0.2, FUR],
    [247, 246, 240, 0.75, 0.7, FUR],
    [217, 149, 144, 0.81, -0.449, WOOL],
    [252, 245, 234, 1.221, 0.064, WOOL],
    [237, 230, 219, 0.764, -0.25, WOOL],
  ] as const)
    expect(find(r, g, b, y, x), `${r}, ${g}, ${b} at ${y}, ${x}`).toBe(kind)
})

it("Myata's apron, ears and flower keep their own kinds where their colours run together at the seams", () => {
  const myata = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/events/models.json5').find((m) => m.id === 'events:myata')!
  const find = kindFinder(myata.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, kind, z = 0] of [
    // petals in the shade of others, and behind them the ear in the same pink
    [252, 172, 178, 1.499, 0.253, CLOTH, 0.268],
    [252, 178, 187, 1.491, 0.263, CLOTH, 0.267],
    [249, 197, 193, 1.566, 0.216, CLOTH, 0.255],
    [210, 162, 151, 1.491, 0.263, CLOTH, 0.267],
    [252, 172, 178, 1.49, 0.45, FUR, -0.05],
    [250, 235, 215, 1.3, 0.1, FUR],
    [249, 180, 167, 1.479, -0.402, FUR],
    [249, 154, 166, 1.6, 0.28, CLOTH],
    [215, 150, 142, 1.617, 0.272, CLOTH],
    [146, 156, 116, 0.972, -0.134, CLOTH],
    [194, 191, 152, 0.992, -0.382, CLOTH],
    [125, 122, 128, 0.58, 0.18, CLOTH],
    [244, 231, 215, 0.9, 0.65, FUR],
    [120, 97, 80, 0.9, 0.75, LEATHER],
    [245, 231, 212, 0.53, 0.03, FUR],
  ] as const)
    expect(find(r, g, b, y, x, z), `${r}, ${g}, ${b} at ${y}, ${x}`).toBe(kind)
})

it("Pugovka's nose shines, its pink and the dark line round it, and the face about it is fur", () => {
  const pugovka = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/villagers/models.json5').find((m) => m.id === 'villagers:pugovka')!
  const find = kindFinder(pugovka.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, z, kind] of [
    [223, 184, 157, 1.447, -0.049, 0.351, GLOSS],
    [237, 178, 154, 1.444, -0.004, 0.367, GLOSS],
    [214, 169, 148, 1.421, 0.003, 0.362, GLOSS],
    [113, 82, 65, 1.413, -0.004, 0.351, GLOSS],
    [226, 187, 157, 1.469, 0.018, 0.36, FUR],
    [234, 217, 195, 1.43, 0.1, 0.34, FUR],
  ] as const)
    expect(find(r, g, b, y, x, z), `${r}, ${g}, ${b} at ${y}, ${x}, ${z}`).toBe(kind)
})

it("Plyos's hat is straw down to its brim, his nose shines all over and his whiskers do not", () => {
  const plyos = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/events/models.json5').find((m) => m.id === 'events:plyos')!
  const find = kindFinder(plyos.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, kind] of [
    [121, 91, 70, 1.42, 0.1, FUR],
    [189, 146, 95, 1.495, 0.055, CLOTH],
    [116, 86, 64, 1.55, 0.35, CLOTH],
    [31, 23, 22, 1.26, 0.03, GLOSS],
    [31, 23, 22, 1.22, 0.25, LEATHER],
    [189, 122, 109, 1.13, 0, SKIN],
    [107, 79, 60, 0.9, 0.75, FUR],
    [58, 112, 128, 0.9, 0.5, CLOTH],
    [106, 52, 20, 0.1, 0.15, LEATHER],
  ] as const)
    expect(find(r, g, b, y, x), `${r}, ${g}, ${b} at ${y}, ${x}`).toBe(kind)
})

it('a thing worn in front is told by how far in front it is: the same colour behind is not it', () => {
  const find = kindFinder([
    { color: '#c38249', is: 'wool' },
    { color: '#9b7545', is: 'metal', front: 0.2 },
  ])
  expect(find(155, 117, 69, 0.9, 0.2, 0.25)).toBe(METAL)
  expect(find(155, 117, 69, 0.9, 0.2, -0.3)).toBe(WOOL)
})

it("Mira's badge, glasses and magnifier are gold, her cardigan is wool to the same shade on its back and at the clip", () => {
  const mira = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/museum/models.json5').find((m) => m.id === 'museum:mira')!
  const find = kindFinder(mira.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, z, kind] of [
    [155, 117, 69, 0.88, 0.18, 0.26, METAL],
    [167, 119, 71, 0.846, 0.046, -0.319, WOOL],
    [195, 158, 97, 0.768, -0.06, 0.375, METAL],
    [165, 108, 67, 0.818, -0.01, 0.349, WOOL],
    [183, 145, 87, 1.37, 0.1, 0.47, METAL],
    [185, 146, 108, 1.362, -0.014, 0.385, FUR],
    [38, 22, 19, 1.29, 0, 0.49, GLOSS],
    [125, 84, 58, 0.93, 0.85, 0, FUR],
    [195, 130, 73, 0.93, 0.5, 0, WOOL],
    [65, 101, 98, 0.7, 0.2, 0.33, WOOL],
    [84, 57, 41, 0.3, 0.2, 0.1, CLOTH],
    [106, 70, 46, 0.14, 0.2, 0.1, CLOTH],
    [107, 62, 33, 0.07, 0.2, 0.1, LEATHER],
  ] as const)
    expect(find(r, g, b, y, x, z), `${r}, ${g}, ${b} at ${y}, ${x}, ${z}`).toBe(kind)
})

it("Iya's goggles are glass, metal and leather, her pocket is no part of the tail, and nothing shines on her shirt between the buckles", () => {
  const iya = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/workshops/models.json5').find((m) => m.id === 'workshops:iya')!
  const find = kindFinder(iya.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, kind] of [
    [109, 72, 50, 1.7, 0, FUR],
    [64, 49, 44, 1.72, 0.45, FUR],
    [115, 86, 54, 1.76, 0.18, GLOSS],
    [144, 143, 141, 1.85, 0.2, METAL],
    [66, 50, 45, 1.55, 0.42, LEATHER],
    [92, 73, 67, 1.3, 0.28, LEATHER],
    [60, 44, 39, 1.42, 0.03, GLOSS],
    [130, 102, 81, 1.048, 0, CLOTH],
    [127, 114, 97, 1, -0.04, CLOTH],
    [127, 121, 116, 1.03, 0.19, METAL],
    [103, 91, 88, 0.76, 0.1, CLOTH],
    [83, 56, 47, 0.76, 0, FUR],
    [107, 68, 48, 1.05, 0.58, FUR],
    [97, 55, 44, 1.03, -0.907, LEATHER],
  ] as const)
    expect(find(r, g, b, y, x), `${r}, ${g}, ${b} at ${y}, ${x}`).toBe(kind)
})

it("Koritsa's apron and shirt are cloth where their colours run together at the seams, her neck, arms and tail are fur", () => {
  const koritsa = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/events/models.json5').find((m) => m.id === 'events:koritsa')!
  const find = kindFinder(koritsa.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, kind] of [
    [186, 113, 96, 0.784, -0.361, CLOTH],
    [202, 145, 129, 0.975, 0.372, CLOTH],
    [175, 106, 87, 0.558, -0.104, CLOTH],
    [165, 139, 118, 0.853, -0.431, CLOTH],
    [164, 113, 78, 0.996, -0.179, FUR],
    [161, 108, 71, 0.948, -0.493, FUR],
    [175, 122, 83, 0.487, -0.048, FUR],
    [81, 52, 34, 0.887, -0.776, LEATHER],
    [218, 83, 75, 1.45, 0.2, GLOSS],
    [229, 204, 150, 1.7, 0.4, LEATHER],
  ] as const)
    expect(find(r, g, b, y, x), `${r}, ${g}, ${b} at ${y}, ${x}`).toBe(kind)
})

it("Runa's sweater is wool, her apron and its splashes are cloth, and her curls, tail, face, ears and hands grow fur", () => {
  const runa = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/workshops/models.json5').find((m) => m.id === 'workshops:runa')!
  const find = kindFinder(runa.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, kind] of [
    [228, 215, 184, 1.7, 0.1, FUR],
    [227, 214, 184, 0.6, 0.02, FUR],
    [223, 187, 155, 1.35, 0.05, FUR],
    [218, 182, 151, 1.42, 0.55, FUR],
    [212, 177, 147, 0.95, 0.75, FUR],
    [193, 142, 138, 1.15, 0.15, WOOL],
    [173, 117, 124, 0.95, 0.5, WOOL],
    [220, 166, 89, 0.93, 0.55, WOOL],
    [145, 94, 112, 0.85, 0.05, CLOTH],
    [70, 88, 114, 0.85, 0.1, CLOTH],
    [152, 55, 85, 0.6, 0.2, CLOTH],
    [98, 86, 72, 0.95, 0.165, METAL],
    [138, 36, 71, 0.08, 0.2, LEATHER],
  ] as const)
    expect(find(r, g, b, y, x), `${r}, ${g}, ${b} at ${y}, ${x}`).toBe(kind)
})

it("Lukyan's fur, knitted sleeves, apron and scaly tail are told apart, all of them brown", () => {
  const lukyan = repoJson5<{ id: string; skinned?: { surfaces: Surfaces } }[]>('content/workshops/models.json5').find((m) => m.id === 'workshops:lukyan')!
  const find = kindFinder(lukyan.skinned!.surfaces)
  // (colours read from the file)
  for (const [r, g, b, y, x, kind] of [
    [203, 165, 130, 1.332, -0.121, FUR],
    [123, 84, 54, 1.775, 0.241, FUR],
    [96, 63, 42, 0.928, 0.824, FUR],
    [67, 47, 34, 1.349, -0.037, GLOSS],
    [174, 85, 56, 1.034, -0.45, WOOL],
    [190, 109, 66, 0.944, 0.537, WOOL],
    [80, 101, 94, 0.813, -0.043, CLOTH],
    [155, 139, 106, 0.525, 0.117, CLOTH],
    [194, 159, 121, 0.687, 0.317, CLOTH],
    [131, 90, 60, 0.569, 0.291, CLOTH],
    [125, 84, 55, 0.317, 0.265, CLOTH],
    [86, 54, 34, 0.427, 0.325, LEATHER],
    [90, 55, 35, 0.185, 0.599, LEATHER],
    [66, 50, 36, 0.034, -0.155, LEATHER],
  ] as const)
    expect(find(r, g, b, y, x), `${r}, ${g}, ${b} at ${y}, ${x}`).toBe(kind)
})

it('without a picture every vertex still has its two sets of weights, empty', () => {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
  setKinds(g, null, [{ color: '#ffffff', is: 'fur' }])
  expect(g.getAttribute('kindA').count).toBe(3)
  expect(Math.max(...g.getAttribute('kindA').array, ...g.getAttribute('kindB').array)).toBe(0)
})

describe('thin places, which the sun shines through', () => {
  const softOf = (pack: string, id: string) =>
    ModelDefSchema.parse(repoJson5<{ id: string }[]>(`content/${pack}/models.json5`).find((m) => m.id === id)).skinned!.soft!
  const thinAt = (soft: ReturnType<typeof softOf>, ...places: [number, number, number][]) => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(places.flat()), 3))
    setThin(g, soft)
    return [...g.getAttribute('thin').array]
  }

  // (places read from the files)
  it("are Bruno's ears, both of them, and not his chest or his backpack", () => {
    const [left, right, chest, pack] = thinAt(softOf('events', 'events:bruno'), [0.317, 1.899, 0.12], [-0.317, 1.899, 0.12], [0, 0.95, 0.3], [0, 0.7, -0.5])
    expect(left).toBeGreaterThan(0.7)
    expect(right).toBeGreaterThan(0.7)
    expect([chest, pack]).toEqual([0, 0])
  })

  it("are not Pip's pompom, nor the bunches of hair that hang in a pair like ears", () => {
    expect(thinAt(softOf('events', 'events:pip'), [-0.007, 1.898, -0.064])).toEqual([0])
    expect(thinAt(softOf('player', 'player:curly'), [0.344, 1.897, -0.056], [-0.344, 1.897, -0.056])).toEqual([0, 0])
  })

  it("may be named one by one: of Kapa's two soft things one is an ear, the other a tangerine", () => {
    const [ear, tangerine] = thinAt(softOf('onboarding', 'onboarding:kapa'), [-0.25, 1.81, 0], [0.33, 1.9, -0.002])
    expect(ear).toBeGreaterThan(0.7)
    expect(tangerine).toBe(0)
  })

  it('are not what is over an ear: cloth, wool, leather, metal; the fur and the skin of it are', () => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(Array.from({ length: 7 }, () => [0.317, 1.899, 0.12]).flat()), 3))
    const [a, b] = [new Uint8Array(28), new Uint8Array(28)]
    ;[WOOL, CLOTH, LEATHER, METAL, SKIN, FUR].forEach((kind, i) => ((kind < 4 ? a : b)[i * 4 + (kind & 3)] = 255))
    // (half a hood, half an ear)
    a[24] = b[24] = 128
    g.setAttribute('kindA', new BufferAttribute(a, 4, true))
    g.setAttribute('kindB', new BufferAttribute(b, 4, true))
    setThin(g, softOf('events', 'events:bruno'))
    const thin = [...g.getAttribute('thin').array]
    expect(thin.slice(0, 4)).toEqual([0, 0, 0, 0])
    expect(thin[4]).toBeGreaterThan(0.7)
    expect(thin[5]).toBe(thin[4])
    expect(thin[6]).toBeCloseTo(thin[4]! / 2, 1)
  })

  it('are none in a character without soft parts, and the attribute is there all the same', () => {
    expect(thinAt([], [0, 1, 0], [0, 2, 0])).toEqual([0, 0])
  })
})

afterEach(() => void vi.unstubAllGlobals())

it('a light character is plain cloth all over, and still knows where it is bare', () => {
  // (a picture of hair alone)
  const data = new Uint8ClampedArray(256 * 256 * 4)
  for (let i = 0; i < data.length; i += 4) data.set([0x4a, 0x24, 0x14, 255], i)
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data }) }) }) })
  for (const plain of [false, true]) {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2))
    setKinds(g, new Texture({} as HTMLImageElement), [{ color: '#4a2414', is: 'hair' }], plain)
    expect([...g.getAttribute('bare').array]).toEqual([1, 1, 1])
    expect(g.getAttribute('kindA').array[HAIR]).toBe(plain ? 0 : 255)
    // its metal does not shine, and is told apart all the same: no lid is drawn over glasses
    setKinds(g, new Texture({} as HTMLImageElement), [{ color: '#4a2414', is: 'metal' }], plain)
    expect([...g.getAttribute('bare').array]).toEqual(plain ? [-1, -1, -1] : [0, 0, 0])
    expect(g.getAttribute('kindB').array[KINDS.indexOf('metal') - 4]).toBe(plain ? 0 : 255)
  }
})
