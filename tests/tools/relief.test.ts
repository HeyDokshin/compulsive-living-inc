/** The relief of characters worked out from the source and the colour picture (tools/models/relief.mjs). */
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { open, packedPicture, withPictures } from '../../tools/models/pictures.mjs'
import { calmOf, missed } from '../../tools/models/relief.mjs'
import type { Skin } from '../../tools/models/seams.mjs'
import { compose, detailOf, grainOf, groundOf, insideOf, linesOf, reliefOf, shapeLost, slopesOf, tilt, type Slopes } from '../../tools/models/slopes.mjs'
import { placesOf } from '../../tools/models/texels.mjs'
import { repoPath } from '../helpers/content'
import { MADE_RELIEF } from '../helpers/madeRelief'

vi.setConfig({ testTimeout: 30_000 })

const SIZE = 512
/** A square of the front, x and y from 0 to 1, with a corner's normal of its own if asked. */
const square = (cells: number, normal: (x: number, y: number) => number[] = () => [0, 0, 1], turn = 0): Skin => {
  const skin: Skin = { position: [], normal: [], uv: [], joints: [], weights: [], index: [] }
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++) {
      const [x, y] = [i / cells, j / cells]
      const [nx, ny, nz] = normal(x, y) as [number, number, number]
      skin.position.push(x * c - y * s, x * s + y * c, 0)
      skin.normal.push(nx * c - ny * s, nx * s + ny * c, nz)
      skin.uv.push(x, 1 - y)
    }
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const a = j * (cells + 1) + i
      skin.index.push(a, a + 1, a + cells + 2, a, a + cells + 2, a + cells + 1)
    }
  return skin
}
const groundFor = (skin: Skin) => groundOf(placesOf(skin, SIZE), SIZE)
const normalsOf = (skin: Skin) => placesOf(skin, SIZE, skin.normal)
const flat = square(1)
const ground = groundFor(flat)
const paint = (at: (x: number, y: number) => number[]) => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255)
  for (let i = 0; i < SIZE * SIZE; i++) data.set(at(i % SIZE, Math.floor(i / SIZE)), i * 4)
  return { size: SIZE, data }
}
const RED = [170, 60, 50]
const at = (s: Slopes, x: number, y: number) => [s.at[(y * SIZE + x) * 2]!, s.at[(y * SIZE + x) * 2 + 1]!] as const
const steepest = (s: Slopes) => {
  let most = 0
  for (let i = 0; i < SIZE * SIZE; i++) most = Math.max(most, tilt(s.at[i * 2]!, s.at[i * 2 + 1]!))
  return most
}

it('the tool starts in plain node, with what it takes from the game', () => {
  expect(spawnSync(process.execPath, [repoPath('tools/models/relief.mjs')], { encoding: 'utf8' }).stderr).toContain('usage: node tools/models/relief.mjs')
})

it('says so when a file does not lean as it should, and nothing of what a character has none of', () => {
  const goal = { clothes: 12.2, fur: 8.5 }
  expect(missed(goal, { clothes: 12.1, fur: 8.6 })).toEqual([])
  expect(missed(goal, { clothes: 9.04, fur: NaN })).toEqual(['clothes 9.0 instead of 12.2'])
})

describe('fine lines of the colour picture', () => {
  it('a painted crease is a groove: its left side leans to the right, its upper side down', () => {
    const down = linesOf(
      paint((x) => RED.map((v) => (Math.abs(x - 256) <= 1 ? v * 0.7 : v))),
      ground,
    ).lines
    expect(at(down, 254, 200)[0]).toBeGreaterThan(0.05)
    expect(at(down, 258, 200)[0]).toBeLessThan(-0.05)
    expect(Math.abs(at(down, 254, 200)[1])).toBeLessThan(0.001)
    const across = linesOf(
      paint((_, y) => RED.map((v) => (Math.abs(y - 256) <= 1 ? v * 0.7 : v))),
      ground,
    ).lines
    expect(at(across, 200, 254)[1]).toBeLessThan(-0.05)
    expect(at(across, 200, 258)[1]).toBeGreaterThan(0.05)
  })

  it('on a piece twice as wide on the body as in the picture both ways are scaled alike, as the renderer does it', () => {
    const wide = groundFor({ ...flat, position: flat.position.map((v, i) => (i % 3 === 0 ? v * 2 : v)) })
    const dark = (off: number) => RED.map((v) => (Math.abs(off) <= 1 ? v * 0.7 : v))
    const [down, across] = [
      linesOf(
        paint((x) => dark(x - 256)),
        wide,
      ).lines,
      linesOf(
        paint((_, y) => dark(y - 256)),
        wide,
      ).lines,
    ]
    expect(at(down, 254, 200)[0]).toBeGreaterThan(0.05)
    expect(at(down, 254, 200)[0] / -at(across, 200, 254)[1]).toBeCloseTo(1, 1)
  })

  it.each([
    ['a badge', paint((x, y) => (Math.hypot(x - 256, y - 256) < 90 ? [230, 200, 60] : RED))],
    ['a line of another colour', paint((x) => (Math.abs(x - 256) <= 1 ? [40, 60, 150] : RED))],
  ])('%s is not', (_, picture) => expect(steepest(linesOf(picture, ground).lines)).toBeLessThan(1.5))

  it('nor is a painted check (where four squares meet a speck is left)', () => {
    const { lines } = linesOf(
      paint((x, y) => RED.map((v) => (((x >> 6) + (y >> 6)) % 2 ? v * 0.7 : v))),
      ground,
    )
    for (const near of [-2, -1, 0, 1]) for (const k of [0, 1] as const) expect(Math.abs(at(lines, 128 + near, 160)[k])).toBeLessThan(0.02)
  })
})

describe("the source's relief", () => {
  it('says flat by 127 as well as by 128, and noise of its bytes is nothing', () => {
    for (const level of [127, 128])
      expect(
        steepest(
          slopesOf(
            paint(() => [level, level, 255]),
            SIZE,
          ),
        ),
      ).toBe(0)
    const none: Slopes = { size: SIZE, at: new Float32Array(SIZE * SIZE * 2) }
    const own = slopesOf(
      paint((x) => [x === 10 ? 148 : x % 2 ? 128 : 129, 128, 255]),
      SIZE,
    )
    const kept = detailOf(own, none, new Float32Array(SIZE * SIZE))
    expect(at(kept, 10, 5)[0]).toBeGreaterThan(0.14)
    expect(Math.abs(at(kept, 20, 5)[0])).toBeLessThan(at(own, 20, 5)[0] * 0.6)
  })

  it('counts no more where a patch of paint ends, and does at a stitch', () => {
    const own = slopesOf(
      paint(() => [148, 128, 255]),
      SIZE,
    )
    const kept = (of: Parameters<typeof linesOf>[0]) => {
      const { lines, edges } = linesOf(of, ground)
      return at(detailOf(own, { ...lines, at: lines.at.map(() => 0) }, edges), 256, 200)[0] / at(own, 256, 200)[0]
    }
    expect(kept(paint((x) => (x < 256 ? [220, 190, 60] : RED)))).toBeLessThan(0.1)
    expect(kept(paint((x) => (Math.abs(x - 256) <= 1 ? [230, 220, 190] : RED)))).toBeGreaterThan(0.9)
  })

  it('of a fold thinned away nothing is taken: the nearer to another skin it leans, the less counts', () => {
    const lean = (degrees: number) => {
      const a = (degrees * Math.PI) / 180
      const source = square(1, () => [Math.sin(a), 0, Math.cos(a)])
      return at(shapeLost(ground, normalsOf(flat), groundFor(source), normalsOf(source), false), 200, 200)[0]
    }
    expect(lean(15)).toBeCloseTo(Math.tan((15 * Math.PI) / 180), 2)
    expect(lean(40)).toBeLessThan(lean(30))
    expect(lean(48)).toBe(0)
  })

  it('gives back the shape the thinning took: a bump leans outwards', () => {
    const shape = lost(0, false)
    expect(at(shape, 384, 256)[0]).toBeCloseTo(0.15, 2)
    expect(Math.abs(at(shape, 384, 256)[1])).toBeLessThan(0.01)
    expect(at(shape, 256, 128)[1]).toBeCloseTo(0.15, 2)
    expect(at(shape, 128, 256)[0]).toBeCloseTo(-0.15, 2)
  })

  it('and does not take an arm raised for the skeleton for relief', () => {
    const [still, turned] = [0, 0.4].map((turn) => lost(turn, true))
    for (const [x, y] of [
      [384, 256],
      [256, 128],
      [128, 256],
    ] as const)
      for (const k of [0, 1] as const) expect(at(turned!, x, y)[k]).toBeCloseTo(at(still!, x, y)[k], 2)
  })
})

/** What is found of a dome thinned to a flat square and turned by so much. */
function lost(turn: number, turned: boolean): Slopes {
  const source = square(16, (x, y) => {
    const [dx, dy] = [(x - 0.5) * 0.6, (y - 0.5) * 0.6]
    const l = Math.hypot(dx, dy, 1)
    return [dx / l, dy / l, 1 / l]
  })
  const thin = square(1, undefined, turn)
  return shapeLost(groundFor(thin), normalsOf(thin), groundFor(source), normalsOf(source), turned)
}

describe('the relief put together', () => {
  const none = (): Slopes => ({ size: SIZE, at: new Float32Array(SIZE * SIZE * 2) })
  const [CLOTH, METAL] = [4, 6]
  const kinds = new Int8Array(SIZE * SIZE).map((_, i) => (i < (SIZE * SIZE) / 2 ? CLOTH : METAL))
  const calm = new Float32Array(SIZE * SIZE).map((_, i) => (i % SIZE < 40 ? 0 : 1))
  const grain = grainOf(ground, normalsOf(flat), () => 'strands')
  const { slopes, strength } = compose({ shape: none(), detail: none(), grain, kinds, goals: new Map([[CLOTH, 10]]), calm })

  it('leans as much as asked, by the grain where the pictures are blank, and not on metal or round the eyes', () => {
    let [sum, n] = [0, 0]
    for (let i = 0; i < SIZE * SIZE; i++) {
      const lean = tilt(slopes.at[i * 2]!, slopes.at[i * 2 + 1]!)
      if (kinds[i] === METAL || !calm[i]) expect(lean).toBe(0)
      else {
        sum += lean
        n++
      }
    }
    expect(sum / n).toBeCloseTo(10, 0)
    expect(strength.get(CLOTH)!.grain).toBeGreaterThan(0)
  })

  it('the grain has no step where one stuff meets another, or something without a grain', () => {
    const only = { strands: grainOf(ground, normalsOf(flat), () => 'strands'), threads: grainOf(ground, normalsOf(flat), () => 'threads') }
    const half = grainOf(ground, normalsOf(flat), (i) => (i % SIZE < 200 ? 'strands' : i % SIZE < 300 ? 'threads' : null))
    for (let y = 3; y < SIZE; y += 7) {
      expect(at(half, 199, y)).toEqual(at(only.strands, 199, y))
      expect(at(half, 200, y)).toEqual(at(only.threads, 200, y))
      expect(at(half, 299, y)).toEqual(at(only.threads, 299, y))
      expect(at(half, 300, y)).toEqual([0, 0])
    }
  })

  it('is read back from the picture as it was laid', () => {
    const back = slopesOf(reliefOf(slopes), SIZE)
    for (const x of [60, 133, 350]) for (const k of [0, 1] as const) expect(at(back, x, 9)[k]).toBeCloseTo(at(slopes, x, 9)[k], 1)
  })

  it('keeps clear of the borders of the picture', () => {
    const inside = insideOf(ground)
    expect(inside[10 * SIZE]).toBe(0)
    expect(inside[256 * SIZE + 256]).toBe(1)
  })
})

it('the face is smooth where the game draws the eyes and the mouth, and only there', () => {
  const face = { eyes: { left: [0.2, 1.5], right: [-0.2, 1.5], size: [0.045, 0.05] }, mouth: { at: [0, 1.28], wide: 0.07 } }
  const spots = Float32Array.from([0.2, 1.5, 0.3, -0.23, 1.53, 0.3, 0, 1.28, 0.4, 0, 1.4, 0.4, 0.2, 1.5, -0.3, 0.2, 0.6, 0.3])
  const [left, right, mouth, nose, nape, belly] = calmOf(spots, face)
  expect([left, right, mouth]).toEqual([0, 0, 0])
  expect(nose).toBeGreaterThan(0)
  expect(nose).toBeLessThan(0.6)
  expect([nape, belly]).toEqual([1, 1])
})

describe("characters' files", () => {
  it('get another relief and nothing else', () => {
    const file = readFileSync(repoPath('content/workshops/models/iya_light.glb'))
    const before = open(file)
    const after = open(withPictures(file, new Map([[before.relief, Buffer.from('another relief')]])))
    expect(packedPicture(after, after.relief).data.toString()).toBe('another relief')
    expect(after.json.accessors).toEqual(before.json.accessors)
    expect(after.json.nodes).toEqual(before.json.nodes)
    before.json.bufferViews.forEach((view: { extensions?: Record<string, object> }, i: number) => {
      if (i === before.json.images[before.relief].bufferView) return
      const [a, b] = [view, after.json.bufferViews[i]].map((v) => v.extensions?.EXT_meshopt_compression ?? v)
      const [was, is] = [before.bin.subarray(a.byteOffset ?? 0), after.bin.subarray(b.byteOffset ?? 0)].map((d) => d.subarray(0, a.byteLength))
      expect(b.byteLength).toBe(a.byteLength)
      expect(is!.equals(was!), `view ${i}`).toBe(true)
    })
  })

  // (what it leans is measured in a browser, tests/ci/relief.e2e.ts; here only that it is there: a flat one packs to
  // nothing, and these are packed a little harder than the villagers')
  it.each(['', '_light'])('have a relief that is not blank%s', (light) => {
    const packed = (path: string) => {
      const pictures = open(readFileSync(path))
      return packedPicture(pictures, pictures.relief).data.length
    }
    const folder = repoPath('content/villagers/models')
    const names = readdirSync(repoPath('content/villagers/models')).filter((n) => n.endsWith('_light.glb'))
    const least = Math.min(...names.map((n) => packed(`${folder}/${light ? n : n.replace('_light', '')}`)))
    for (const file of MADE_RELIEF) expect(packed(repoPath(`content/${file}${light}.glb`)), file).toBeGreaterThan(least * 0.8)
  })
})
