import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { closeSeams, openEdges, type Skin } from '../../tools/models/seams.mjs'
import { readSkin, writeSkin } from '../../tools/models/skin_glb.mjs'
import { repoPath } from '../helpers/content'

/** A flat strip of two halves with a seam along x = 0, whose sides have different corners (a tear, `gap` wide). */
function torn(gap: number): Skin {
  const left = [
    [-1, 0],
    [0, 0],
    [-gap, 0.4],
    [0, 1],
    [-1, 1],
  ]
  const right = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
    [gap, 0.7],
  ]
  const at = [...left, ...right]
  return {
    position: at.flatMap(([x, y]) => [x!, y!, 0]),
    normal: at.flatMap(() => [0, 0, 1]),
    // the halves lie apart in the picture
    uv: at.flatMap(([x, y], i) => (i < 5 ? [0.4 + x! * 0.4, y!] : [0.6 + x! * 0.4, y!])),
    joints: at.flatMap((_, i) => [i < 5 ? 1 : 2, 0, 0, 0]),
    weights: at.flatMap(() => [1, 0, 0, 0]),
    index: [0, 1, 2, 0, 2, 4, 2, 3, 4, 5, 6, 9, 6, 7, 9, 7, 8, 9],
  }
}

describe('closing torn seams', () => {
  it('joins the sides of a tear and leaves the outline of the thing open', () => {
    const skin = torn(0.004)
    const { before, after } = closeSeams(skin)
    expect(before).toBe(10)
    // the strip's own rim: two sides along x on each half's bottom and top, one at each end
    expect(after).toBe(6)
  })

  it('keeps the corners it has, and gives a new one the bones of the corner it meets', () => {
    const was = torn(0.004)
    const skin = torn(0.004)
    closeSeams(skin)
    for (const part of ['position', 'normal', 'uv', 'joints', 'weights'] as const) expect(skin[part].slice(0, was[part].length)).toEqual(was[part])
    const { place } = openEdges(skin)
    expect(place.length).toBeGreaterThan(10)
    for (let i = 10; i < place.length; i++) {
      const met = place.indexOf(place[i]!)
      expect(met).toBeLessThan(10)
      expect(skin.joints.slice(i * 4, i * 4 + 4)).toEqual(skin.joints.slice(met * 4, met * 4 + 4))
      // its own side's part of the picture, not the other's
      expect(skin.uv[i * 2]! < 0.5).toBe(skin.uv[met * 2]! > 0.5)
    }
  })

  it('does not reach over a real gap', () => {
    const skin = torn(0.2)
    const corners = skin.position.length
    expect(closeSeams(skin)).toMatchObject({ before: 10, after: 10 })
    expect(skin.position).toHaveLength(corners)
  })
})

it('close_seams.mjs says how it is used when told where there are no quills, and not where they are', () => {
  const run = spawnSync(process.execPath, [repoPath('tools/models/close_seams.mjs'), '--skin=0,1,0,1,0,1', 'none.glb'], { encoding: 'utf8' })
  expect(run.stderr).toContain('usage: node tools/models/close_seams.mjs')
})

const CONTENT = repoPath('content')
const characters = readdirSync(CONTENT, { recursive: true, encoding: 'utf8' })
  .map((f) => f.split('\\').join('/'))
  .filter((f) => f.endsWith('_light.glb'))
  .flatMap((f) => [f, f.replace('_light', '')])
  .filter((f) => existsSync(join(CONTENT, f)))

/** A file as it is read: once, however many ask. */
const read = new Map<string, Skin>()
const skinOf = (file: string): Skin => read.get(file) ?? read.set(file, readSkin(readFileSync(join(CONTENT, file)))).get(file)!

/** Most of a character's sides that may be torn (percent). */
const TORN = 0.6

describe("the characters' files", () => {
  it('are found', () => {
    expect(characters.length).toBeGreaterThan(0)
  })

  it.each(characters)('%s has no holes along the seams (tools/models/close_seams.mjs)', (file) => {
    const { open, total } = openEdges(skinOf(file))
    expect((open.length / total) * 100).toBeLessThanOrEqual(TORN)
  })

  /** What characters.json asks of a finished file: boxes [x0, x1, y0, y1, z0, z1], z up and the front at -y. */
  const table = JSON.parse(readFileSync(repoPath('tools/models/characters.json'), 'utf8')) as Record<
    string,
    { keepLight?: number[][]; drop?: number[][]; lining?: number[][]; rims?: number[][]; sharp?: number }
  >
  const asked = (what: 'keepLight' | 'drop' | 'lining' | 'rims') =>
    Object.entries(table).flatMap(([key, c]) => (c[what] ? [[key, c[what], characters.find((f) => f.endsWith(`/${key}.glb`))!] as const] : []))
  const isIn = ([x0, x1, y0, y1, z0, z1]: number[], [x, y, z]: number[]) => x! >= x0! && x! <= x1! && y! >= z0! && y! <= z1! && z! >= -y1! && z! <= -y0!
  const placesOf = (file: string) => {
    const { position } = skinOf(file)
    return Array.from({ length: position.length / 3 }, (_, i) => position.slice(i * 3, i * 3 + 3))
  }

  it.each(asked('keepLight'))('%s: the light copy has every corner of the full one where a strap lies on a sleeve, and at the eyes', (_, boxes, file) => {
    const light = new Set(placesOf(file.replace('.glb', '_light.glb')).map(String))
    for (const box of boxes) {
      const full = placesOf(file).filter((p) => isIn(box, p))
      expect(full.length).toBeGreaterThan(50)
      expect(full.filter((p) => !light.has(String(p))).length, String(box)).toBe(0)
    }
  })

  it.each(asked('drop'))('%s: no loose piece is left where the source had solid lashes', (_, boxes, file) => {
    for (const path of [file, file.replace('.glb', '_light.glb')]) {
      const skin = skinOf(path)
      const { place } = openEdges(skin)
      // (a triangle joins its corners into one piece)
      const piece = place.map((_, i) => i)
      const root = (i: number): number => (piece[i] === i ? i : (piece[i] = root(piece[i]!)))
      for (let t = 0; t < skin.index.length; t += 3) for (const k of [1, 2]) piece[root(place[skin.index[t + k]!]!)] = root(place[skin.index[t]!]!)
      const [inside, outside] = [new Set<number>(), new Set<number>()]
      placesOf(path).forEach((p, i) => (boxes.some((box) => isIn(box, p)) ? inside : outside).add(root(place[i]!)))
      expect(
        [...inside].filter((r) => !outside.has(r)),
        path,
      ).toEqual([])
    }
  })

  it.each(asked('lining'))('%s: the top of a hollow hat is whole, seen from above', (_, boxes, file) => {
    /** Steps of the look over the middle of the crown, and how far down the next one may be: under a hole it was the head, 0.07 lower. */
    const [STEP, DOWN] = [0.01, 0.03]
    for (const path of [file, file.replace('.glb', '_light.glb')]) {
      const { index } = skinOf(path)
      const places = placesOf(path)
      for (const [x0, x1, y0, y1, z0] of boxes as [number, number, number, number, number, number][]) {
        const near = Array.from({ length: index.length / 3 }, (_, t) => [0, 1, 2].map((k) => places[index[t * 3 + k]!]!)).filter((t) =>
          t.some((p) => p[1]! > z0),
        )
        /** The highest skin that faces up over a spot. */
        const top = (x: number, z: number) => {
          let high = -Infinity
          for (const [a, b, c] of near as number[][][]) {
            const side = (p: number[], q: number[]) => (q[2]! - p[2]!) * (x - p[0]!) - (q[0]! - p[0]!) * (z - p[2]!)
            const [u, v, w] = [side(b!, c!), side(c!, a!), side(a!, b!)]
            const all = u + v + w
            if (u >= 0 && v >= 0 && w >= 0 && all > 0) high = Math.max(high, (u * a![1]! + v * b![1]! + w * c![1]!) / all)
          }
          return high
        }
        const [x, z, r] = [(x0 + x1) / 2, -(y0 + y1) / 2, (x1 - x0) / 5]
        for (let i = -r; i <= r; i += STEP)
          for (let j = -r, was = top(x + i, z - r); j <= r; j += STEP) {
            const now = top(x + i, z + j)
            expect(Math.abs(now - was), `${path} at ${(x + i).toFixed(2)}, ${(z + j).toFixed(2)}`).toBeLessThan(DOWN)
            was = now
          }
      }
    }
  })

  it.each(asked('rims'))('%s: the rim that is a real opening has not been closed with the holes', (_, boxes, file) => {
    for (const path of [file, file.replace('.glb', '_light.glb')]) {
      const skin = skinOf(path)
      const rim = openEdges(skin).open.map(({ corner }) => skin.position.slice(skin.index[corner]! * 3, skin.index[corner]! * 3 + 3))
      for (const box of boxes) expect(rim.filter((p) => isIn(box, p)).length, `${path}: ${box}`).toBeGreaterThan(2)
    }
  })

  /** Degrees between two ways. */
  const angle = (a: number[], b: number[]) =>
    (Math.acos(Math.min(1, Math.max(-1, a.reduce((sum, v, i) => sum + v * b[i]!, 0) / (Math.hypot(...a) * Math.hypot(...b) || 1)))) * 180) / Math.PI
  const three = (list: ArrayLike<number>, i: number) => [list[i * 3]!, list[i * 3 + 1]!, list[i * 3 + 2]!]
  /** The skin with one normal for all the corners at a place. */
  const shadedSmooth = (skin: Skin): Skin => {
    const { place } = openEdges(skin)
    const sums = new Map<number, number[]>()
    place.forEach((p, i) =>
      sums.set(
        p,
        three(skin.normal, i).map((v, k) => v + (sums.get(p)?.[k] ?? 0)),
      ),
    )
    return { ...skin, normal: place.flatMap((p) => sums.get(p)!) }
  }
  /** Of the folds between two faces clearly sharper than `sharp` (and of no face lying on another's back), the share that is shaded as an edge. */
  const edgedFolds = (skin: Skin, sharp: number) => {
    const { place } = openEdges(skin)
    const met = new Map<string, { from: number; ends: [number, number]; facing: number[] }>()
    let [folds, edges] = [0, 0]
    for (let f = 0; f < skin.index.length; f += 3) {
      const face = skin.index.slice(f, f + 3)
      const [a, b, c] = face.map((i) => three(skin.position, i)) as [number[], number[], number[]]
      const [u, v] = [b, c].map((p) => p.map((x, k) => x - a[k]!)) as [number[], number[]]
      const facing = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      for (let k = 0; k < 3; k++) {
        const [i, j] = [face[k]!, face[(k + 1) % 3]!]
        const side = [place[i]!, place[j]!].sort((x, y) => x - y).join()
        const other = met.get(side)
        if (!other) {
          met.set(side, { from: place[i]!, ends: [i, j], facing })
          continue
        }
        const fold = angle(facing, other.facing)
        if (fold < sharp + 10 || fold > 150) continue
        folds++
        const [x, y] = other.from === place[i] ? other.ends : [other.ends[1], other.ends[0]]
        if (Math.max(angle(three(skin.normal, i), three(skin.normal, x)), angle(three(skin.normal, j), three(skin.normal, y))) > sharp / 3) edges++
      }
    }
    return edges / folds
  }
  const edged = Object.entries(table).flatMap(([key, { sharp }]) => (sharp ? [[key, sharp, characters.find((f) => f.endsWith(`/${key}.glb`))!] as const] : []))
  it.each(edged)('%s: a fold sharper than %d° has an edge, no smooth shade over it', (_, sharp, file) => {
    for (const path of [file, file.replace('.glb', '_light.glb')]) {
      const skin = skinOf(path)
      // (a light copy is thinned after it is shaded, and loses some; the same skin shaded smooth has none)
      expect(edgedFolds(skin, sharp), path).toBeGreaterThan(path === file ? 0.8 : 0.5)
      expect(edgedFolds(shadedSmooth(skin), sharp), path).toBeLessThan(0.01)
    }
  })

  it('are written back with the same mesh, skeleton and pictures', () => {
    const file = readFileSync(join(CONTENT, 'onboarding/models/kapa_light.glb'))
    const again = writeSkin(file, readSkin(file))
    const json = (b: Buffer) => JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)))
    expect(json(again).nodes).toEqual(json(file).nodes)
    expect(json(again).skins).toEqual(json(file).skins)
    const own = (b: Buffer) => {
      const j = json(b)
      const bin = b.subarray(28 + b.readUInt32LE(12))
      const views = [...j.images.map((i: { bufferView: number }) => i.bufferView), j.accessors[j.skins[0].inverseBindMatrices].bufferView]
      return views.map((v: number) => bin.subarray(j.bufferViews[v].byteOffset, j.bufferViews[v].byteOffset + j.bufferViews[v].byteLength).toString('base64'))
    }
    expect(own(again)).toEqual(own(file))
    const corners = (b: Buffer) => {
      const s = readSkin(b)
      return s.index.map((i) => [s.position.slice(i * 3, i * 3 + 3), s.uv.slice(i * 2, i * 2 + 2), s.weights.slice(i * 4, i * 4 + 4)].join()).sort()
    }
    expect(corners(again)).toEqual(corners(file))
  })
})
