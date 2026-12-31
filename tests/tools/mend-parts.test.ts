import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dropHidden } from '../../tools/models/hollow.mjs'
import { halved } from '../../tools/models/halve.mjs'
import { legBridges, partLegs } from '../../tools/models/legs.mjs'
import { level } from '../../tools/models/level.mjs'
import { closeWide, mirrorPieces, openEdges, smoothSeams, tuckIn, type Skin } from '../../tools/models/seams.mjs'
import { boneNames, readSkin } from '../../tools/models/skin_glb.mjs'
import { mapOf, smears, unsmear } from '../../tools/models/smears.mjs'
import { modelsOf, PACKS } from '../helpers/models'
import { repoPath } from '../helpers/content'

/** A mesh of these corners (x, y, z), all facing the front, of one bone; each shows the spot of the picture at its x and y. */
function skinOf(at: number[][], index: number[]): Skin {
  return {
    position: at.flat(),
    normal: at.flatMap(() => [0, 0, 1]),
    uv: at.flatMap(([x, y]) => [x!, y!]),
    joints: at.flatMap(() => [1, 0, 0, 0]),
    weights: at.flatMap(() => [1, 0, 0, 0]),
    index,
  }
}
/** A flat sheet of `n` by `n` squares over 0…1, at a depth. */
function sheet(n: number, z = 0.5): Skin {
  const at: number[][] = []
  const index: number[] = []
  for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) at.push([x / n, y / n, z])
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = y * (n + 1) + x
      index.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1)
    }
  return skinOf(at, index)
}
const everywhere = () => true

describe('parts of a finished file', () => {
  it('a wide hole is closed, one outside the place named is not', () => {
    const skin = sheet(6)
    const rim = openEdges(skin).open.length
    skin.index.splice(6 * (2 * 6 + 2), 12)
    const torn = openEdges(skin).open.length
    expect(torn).toBeGreaterThan(rim)
    const inner = (x: number, y: number) => x > 0.1 && x < 0.9 && y > 0.1 && y < 0.9
    expect(closeWide(skin, (x) => x > 2)).toEqual({ holes: 0, cut: 0 })
    expect(openEdges(skin).open).toHaveLength(torn)
    expect(closeWide(skin, inner)).toEqual({ holes: 1, cut: 0 })
    expect(openEdges(skin).open).toHaveLength(rim)
    // it faces the way the skin round it does
    const [a, b, c] = skin.index.slice(-3).map((i) => skin.position.slice(i * 3, i * 3 + 3)) as [number[], number[], number[]]
    expect((b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!)).toBeGreaterThan(0)
  })

  it.each([
    [5, 5],
    [2, 5],
    [5, 2],
    [2, 2],
  ])('a hole is closed also where it touches one that goes on outside the place named (%d, %d)', (x, y) => {
    const skin = sheet(10)
    const gone = new Set([[4, 4], ...[0, 1, 2, 3].map((k) => [x + (k & 1), y + (k >> 1)])].map(([cx, cy]) => cy! * 10 + cx!))
    skin.index = skin.index.filter((_, i) => !gone.has(Math.floor(i / 6)))
    const near = (v: number) => v > 0.25 && v < 0.65
    // (that one is told of: the place named is too tight for it)
    expect(closeWide(skin, (px, py) => near(px) && near(py))).toEqual({ holes: 1, cut: 1 })
  })

  it("corners at the edge of a piece take their paint from further in, so that the next piece's does not run in", () => {
    const skin = sheet(10)
    const was = skin.uv.slice()
    expect(tuckIn(skin, (x, y) => x > 0.95 && y > 0.45 && y < 0.55)).toBe(1)
    const at = 5 * 11 + 10
    expect(Math.hypot(skin.uv[at * 2]! - was[at * 2]!, skin.uv[at * 2 + 1]! - was[at * 2 + 1]!)).toBeCloseTo(1.25 / 512)
    expect(skin.uv[at * 2]!).toBeLessThan(was[at * 2]!)
    expect(skin.uv.filter((v, i) => v !== was[i]).length).toBeLessThanOrEqual(2)
    expect(skin.position).toEqual(sheet(10).position)
  })

  it('corners that meet at a seam turn one way, those of a sharp edge do not', () => {
    const skin = skinOf(
      [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
      [],
    )
    skin.normal = [0, 0, 1, 0.6, 0, 0.8, 0, -1, 0]
    expect(smoothSeams(skin, everywhere)).toBe(2)
    expect(skin.normal.slice(0, 3)).toEqual(skin.normal.slice(3, 6))
    expect(skin.normal[0]).toBeGreaterThan(0)
    expect(skin.normal.slice(6)).toEqual([0, -1, 0])
  })

  it('loose pieces stand on the other side too, held by its bones and facing outwards', () => {
    const skin = skinOf(
      [
        [0.2, 0, 0.5],
        [0.4, 0, 0.5],
        [0.3, 0.1, 0.5],
        [0.4, 0, 0.6],
        [0.9, 0, 0.6],
        [0.4, 0.5, 0.6],
      ],
      [0, 1, 2, 3, 4, 5],
    )
    expect(mirrorPieces(skin, (x) => x < 0.5, ['spine', 'hand.L', 'hand.R'])).toBe(1)
    expect(skin.index).toHaveLength(9)
    const added = skin.index.slice(6)
    expect(added.map((i) => skin.position[i * 3])).toEqual([-0.2, -0.3, -0.4])
    expect(added.map((i) => skin.joints[i * 4])).toEqual([2, 2, 2])
  })

  it('what a lip hides goes, what lies deeper stays', () => {
    const [lip, chin, neck] = [sheet(4, 0.5), sheet(4, 0.48), sheet(4, 0.2)]
    const skin = skinOf([], [])
    for (const s of [lip, chin, neck]) {
      const from = skin.position.length / 3
      for (const part of ['position', 'normal', 'uv', 'joints', 'weights'] as const) skin[part].push(...s[part])
      skin.index.push(...s.index.map((i) => i + from))
    }
    expect(dropHidden(skin, { x: 0.5, y: 0.5, rx: 2, ry: 2, deep: 0.05 })).toBe(32)
    const depths = new Set(skin.index.map((i) => skin.position[i * 3 + 2]))
    expect([...depths]).toEqual([0.5, 0.2])
  })

  it('a triangle across another part of the picture shows the place it lies on again', () => {
    const full = sheet(8)
    const thin = { ...sheet(2) }
    // one corner comes from the far end of the picture
    const [corner] = thin.index
    thin.uv = thin.uv.map((v, k) => (k === corner! * 2 || k === corner! * 2 + 1 ? 1 : v))
    const map = mapOf(full)
    expect(smears(sheet(2), map)).toEqual([])
    const bad = smears(thin, map).length
    expect(bad).toBeGreaterThan(0)
    expect(unsmear(thin, full)).toBe(bad)
    expect(smears(thin, map)).toEqual([])
  })
})

describe('pictures', () => {
  /** A square picture 32 wide on a flat sheet. */
  const [size, places] = [32, new Float32Array(32 * 32 * 3).map((_, k) => (k % 3 === 2 ? 0 : (k % 3 ? Math.floor(k / 96) : ((k - (k % 3)) / 3) % 32) / 320))]

  it('a relief that leans as a whole loses the lean and keeps its threads', () => {
    const thread = (i: number) => (i % 2 ? 20 : -20)
    const data = new Uint8ClampedArray(size * size * 4).map((_, k) => [158 + thread(Math.floor(k / 4)), 128, 240, 255][k % 4]!)
    level({ size, data }, places, { x: 0.05, y: 0.05, z: 0, rx: 1, ry: 1, rz: 1 })
    const middle = (16 * size + 16) * 4
    const [one, next] = [data[middle]!, data[middle + 4]!]
    expect((one + next) / 2).toBeGreaterThan(120)
    expect((one + next) / 2).toBeLessThan(136)
    expect(Math.abs(one - next)).toBeGreaterThan(30)
  })

  it('halved, a piece does not take the ground beside it', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4).map((_, k) => (Math.floor(k / 4) % 4 < 3 ? 200 : 0))
    const { size: half, data: out } = halved({ size: 4, data }, (i) => i % 4 < 3)
    expect(half).toBe(2)
    expect([out[0], out[4]]).toEqual([200, 200])
  })
})

describe('the files of the cast', () => {
  const CAST = PACKS.flatMap((pack) => modelsOf(pack).map((m) => ({ ...m, pack }))).filter((m) => m.skinned?.height)
  const files = CAST.flatMap(({ id, pack, skinned }) =>
    ['', '_light'].map((light) => ({ file: repoPath(`content/${pack}/models/${id.split(':')[1]}${light}.glb`), name: id + light, skinned: skinned! })),
  )

  it('are all there, both of everyone', () => {
    expect(files.length).toBeGreaterThanOrEqual(58)
    expect(files.filter(({ file }) => !existsSync(file))).toEqual([])
  })

  it.each(files.map((f) => [f.name, f] as const))('%s: no open side on the front of the face', (_, { file, skinned }) => {
    const { position, index } = readSkin(readFileSync(file))
    const { left, size, front } = skinned.eyes!
    const [side, low, high] = [left[0] + size[0], skinned.mouth!.at[1] - 0.04, left[1] + size[1]]
    const onFace = (i: number) => Math.abs(position[i * 3]!) < side && position[i * 3 + 1]! > low && position[i * 3 + 1]! < high && position[i * 3 + 2]! > front
    const open = openEdges({ position, index }).open.filter(({ corner: c }) => onFace(index[c]!) && onFace(index[c - (c % 3) + ((c + 1) % 3)]!))
    expect(open.map(({ corner }) => position.slice(index[corner]! * 3, index[corner]! * 3 + 3))).toEqual([])
  })

  it("Kolyuchka's light copy: hardly a triangle runs across unrelated parts of the picture", () => {
    const [full, light] = ['', '_light'].map((l) => readSkin(readFileSync(repoPath(`content/villagers/models/kolyuchka${l}.glb`)))) as [Skin, Skin]
    // (it was 27 %; what is left are scraps smaller than a texel)
    expect(smears(light, mapOf(full)).length / (light.index.length / 3)).toBeLessThan(0.07)
  })
})

describe('legs that a file has grown together', () => {
  const BONES = ['spine', 'shin.L', 'shin.R']
  /** A sheet as high as wide round the middle, each half held by its leg, and what lies in the middle by both. */
  function cuffs(): Skin {
    const skin = sheet(6)
    for (let i = 0; i < skin.position.length / 3; i++) {
      const x = (skin.position[i * 3]! -= 0.48)
      const left = Math.min(1, Math.max(0, 0.5 + x * 2))
      skin.joints.splice(i * 4, 4, 1, 2, 0, 0)
      skin.weights.splice(i * 4, 4, left, 1 - left, 0, 0)
    }
    return skin
  }

  it('go each its own way, and nothing is left between them', () => {
    const skin = cuffs()
    expect(legBridges(skin, BONES)).toHaveLength(12)
    expect(partLegs(skin, (_x, y) => y < 0.4, BONES)).toBe(4)
    expect(partLegs(skin, everywhere, BONES)).toBe(8)
    expect(legBridges(skin, BONES)).toEqual([])
    for (let i = 0; i < skin.position.length / 3; i++) {
      expect(BONES[skin.joints[i * 4]!]).toBe(skin.position[i * 3]! > 0 ? 'shin.L' : 'shin.R')
      expect(skin.weights.slice(i * 4, i * 4 + 4)).toEqual([1, 0, 0, 0])
    }
  })

  it('no character has its legs joined again below the crotch', () => {
    const joined: string[] = []
    for (const { id, pack } of PACKS.flatMap((pack) => modelsOf(pack).map((m) => ({ ...m, pack }))).filter((m) => m.skinned?.height))
      for (const copy of ['', '_light']) {
        const file = repoPath(`content/${pack}/models/${id.split(':')[1]}${copy}.glb`)
        if (!existsSync(file)) continue
        const bytes = readFileSync(file)
        const skin = readSkin(bytes)
        const across = (which: (x: number[]) => boolean, of: number[]) =>
          of.map((t) => [0, 1, 2].map((k) => skin.index[t + k]! * 3)).filter((c) => which(c.map((i) => skin.position[i]!)))
        const highs = (corners: number[][]) => corners.map((c) => c.map((i) => skin.position[i + 1]!))
        const all = highs(
          across(
            (x) => Math.min(...x) < 0 && Math.max(...x) > 0,
            Array.from({ length: skin.index.length / 3 }, (_, i) => i * 3),
          ),
        )
        // from the hips down: the first level with nothing across is where the legs part
        let parts = 0.55
        while (parts > 0 && all.some((y) => Math.min(...y) <= parts && Math.max(...y) >= parts)) parts -= 0.01
        const below = highs(across(() => true, legBridges(skin, boneNames(bytes)))).filter((y) => Math.max(...y) < parts).length
        if (below) joined.push(`${id}${copy}: ${below} triangles below ${parts.toFixed(2)}`)
      }
    expect(joined).toEqual([])
  })
})
