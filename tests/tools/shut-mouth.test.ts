import { describe, expect, it } from 'vitest'
import { closeHoles, dropBacks, shutMouth, smoothOver } from '../../tools/models/hollow.mjs'
import { placesOf } from '../../tools/models/texels.mjs'

describe('an open mouth of a model shut', () => {
  it('lies level with the face round it, and nothing else moves', () => {
    // a round face, with a hollow in the middle
    const position: number[] = []
    const normal: number[] = []
    const form = (x: number, y: number) => 0.5 - 0.6 * (x * x + y * y)
    const mark = { x: 0, y: 0, rx: 0.1, ry: 0.06 }
    const inside: number[] = []
    for (let i = -12; i <= 12; i++)
      for (let j = -12; j <= 12; j++) {
        const [x, y] = [i / 50, j / 50]
        const r = Math.hypot(x / mark.rx, y / mark.ry)
        if (r < 0.75) inside.push(position.length / 3)
        position.push(x, y, form(x, y) - (r < 0.75 ? 0.05 : 0))
        normal.push(0, 0, 1)
      }
    const was = [...position]
    const skin = { position: new Float32Array(position), normal: new Float32Array(normal) }
    smoothOver(skin as never, mark as never)
    for (let i = 0; i < position.length / 3; i++) {
      const [x, y, z] = skin.position.slice(i * 3, i * 3 + 3) as unknown as [number, number, number]
      if (Math.hypot(x / mark.rx, y / mark.ry) >= 1) expect(z).toBeCloseTo(was[i * 3 + 2]!, 6)
      else if (Math.hypot(x / mark.rx, y / mark.ry) < 0.75) expect(z).toBeGreaterThan(form(x, y) - 0.03)
    }
    const middle = inside.find((i) => position[i * 3] === 0 && position[i * 3 + 1] === 0)!
    expect(skin.position[middle * 3 + 2]).toBeCloseTo(0.5, 2)
  })

  it('as another file has it: a light copy is laid on the form of the full one; what lies deeper than the groove stays', () => {
    const mark = { x: 0, y: 0, rx: 0.1, ry: 0.06, deep: 0.04 }
    const sheet = (form: (x: number, y: number) => number) => {
      const skin = { position: [] as number[], normal: [] as number[] }
      for (let i = -12; i <= 12; i++)
        for (let j = -12; j <= 12; j++) {
          skin.position.push(i / 50, j / 50, form(i / 50, j / 50))
          skin.normal.push(0, 0, 1)
        }
      return skin
    }
    const full = sheet((x, y) => 0.5 - 0.6 * (x * x + y * y))
    // the copy is a little off, with a groove along the mouth and a wall inside the head behind it
    const light = sheet((x, y) => 0.501 - 0.6 * (x * x + y * y) - (y === 0 ? 0.02 : 0))
    light.position.push(0, 0, 0.44)
    light.normal.push(0, 0, -1)
    smoothOver(light as never, mark as never, full as never)
    const middle = light.position.findIndex((v, i) => i % 3 === 0 && v === 0 && light.position[i + 1] === 0)
    expect(light.position[middle + 2]).toBeCloseTo(0.5, 6)
    expect(light.position.at(-1)).toBe(0.44)
  })

  it('has nothing left of its inside: what faces back goes, what faces front and what is elsewhere stays', () => {
    const position = [0, 0, 1, 0.02, 0, 1, 0, 0.02, 1, 0, 0, -1, 0.02, 0, -1, 0, 0.02, -1, 0.5, 0, 1, 0.52, 0, 1, 0.5, 0.02, 1]
    // (facing front, back; the back of the head; back again, beside the mouth)
    const skin = { position, index: [0, 1, 2, 0, 2, 1, 3, 5, 4, 6, 8, 7] }
    expect(dropBacks(skin as never, { x: 0, y: 0, rx: 0.05, ry: 0.05 })).toBe(1)
    expect(skin.index).toEqual([0, 1, 2, 3, 5, 4, 6, 8, 7])
  })

  /** Two squares round a hole of three corners each, the second far from the first; one corner stands there twice (a seam). */
  const torn = () => {
    const ring = [-1, -1, 1, 1, -1, 1, 0, 1, 1]
    const hole = [-0.2, -0.2, 1, 0.2, -0.2, 1, 0, 0.2, 1]
    const band = (o: number) => [o, o + 1, o + 4, o, o + 4, o + 3, o + 1, o + 2, o + 6, o + 1, o + 6, o + 4, o + 2, o, o + 3, o + 2, o + 3, o + 5]
    const one = [...ring, ...hole, ...hole.slice(6)]
    const position = [...one, ...one.map((v, i) => (i % 3 === 0 ? v + 9 : v))]
    const every = <T>(each: (i: number) => T[]) => position.filter((_, i) => i % 3 === 0).flatMap((_, i) => each(i))
    return {
      position,
      normal: every(() => [0, 0, 1]),
      uv: every((i) => [i / 20, i / 20]),
      joints: every((i) => [i, 0, 0, 0]),
      weights: every(() => [1, 0, 0, 0]),
      index: [...band(0), ...band(7)],
    }
  }
  const mark = { x: 0, y: 0, rx: 0.2, ry: 0.2 }

  it('a corner torn open is closed facing front, held by the bones round it, of one colour; holes elsewhere are left', () => {
    const skin = torn()
    const [was, corners] = [skin.index.length, skin.uv.length / 2]
    expect(closeHoles(skin as never, mark)).toBe(1)
    const added = skin.index.slice(was)
    expect(added.every((i) => i >= corners)).toBe(true)
    const at = added.map((i) => skin.position.slice(i * 3, i * 3 + 3)) as [number[], number[], number[]]
    expect(new Set(at.map(String))).toEqual(new Set(['-0.2,-0.2,1', '0.2,-0.2,1', '0,0.2,1']))
    const [a, b, c] = at
    expect((b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!)).toBeGreaterThan(0)
    // (its corners may be far apart in the picture: stretched over it, it would hide what lies between)
    expect(new Set(added.map((i) => String(skin.uv.slice(i * 2, i * 2 + 2)))).size).toBe(1)
    expect(new Set(added.map((i) => skin.joints[i * 4]! % 7).map((i) => (i === 6 ? 5 : i)))).toEqual(new Set([3, 4, 5]))
    expect([skin.normal.length / 3, skin.joints.length / 4, skin.weights.length / 4]).toEqual([corners + 3, corners + 3, corners + 3])
  })

  it('so is one whose third side is a side of the skin already', () => {
    const skin = torn()
    // (a scrap from inside on the first side of the hole, facing front)
    skin.index.push(3, 4, 2)
    expect(closeHoles(skin as never, mark)).toBe(1)
  })
})

describe('a mouth shut whole', () => {
  /** A square of twelve by twelve over the front, with a hole in the middle and, behind it, a scrap of the inside facing back. */
  const face = () => {
    const position: number[] = []
    const index: number[] = []
    for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) position.push((x - 6) / 20, (y - 6) / 20, 1)
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        const a = y * 13 + x
        if (x !== 6 || y !== 6) index.push(a, a + 1, a + 14)
        index.push(a, a + 14, a + 13)
      }
    const inside = position.length / 3
    position.push(0.02, 0.02, 0.98, 0.04, 0.02, 0.98, 0.02, 0.04, 0.98)
    index.push(inside, inside + 2, inside + 1)
    const every = (each: readonly number[]) => position.filter((_, i) => i % 3 === 0).flatMap(() => each)
    return { position, normal: every([0, 0, 1]), uv: every([0, 0]), joints: every([0, 0, 0, 0]), weights: every([1, 0, 0, 0]), index }
  }
  const mark = { x: 0.03, y: 0.02, rx: 0.15, ry: 0.15 }

  it('loses its inside and the tears at its corners', () => {
    const skin = face()
    const was = skin.index.length
    const { gone, added } = shutMouth(skin as never, mark)
    expect([gone, added]).toEqual([1, 1])
    expect(skin.index).toHaveLength(was)
  })

  it('a groove has no inside: with `deep` the triangles stay the same', () => {
    const skin = face()
    const was = [...skin.index]
    const { laid, gone, added } = shutMouth(skin as never, { ...mark, deep: 0.05 })
    expect([gone, added]).toEqual([0, 0])
    expect(laid).toBeGreaterThan(0)
    expect(skin.index).toEqual(was)
  })
})

describe('the texels of a picture', () => {
  it('are found for a sliver too thin to have the middle of one in it', () => {
    const skin = { position: [0, 0, 0, 1, 0, 0, 1, 0.01, 0], uv: [0.1, 0.27, 0.9, 0.27, 0.9, 0.275], index: [0, 1, 2] }
    const at = placesOf(skin as never, 16) as Float32Array
    expect([...at].filter((v) => !Number.isNaN(v)).length).toBeGreaterThan(3 * 8)
  })
})
