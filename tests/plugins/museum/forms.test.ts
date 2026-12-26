import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Forms } from '../../../src/plugins/museum/forms'

const BOX = { x0: 2, y0: 1, z0: -1, x1: 5, y1: 1.5, z1: 0 }
const at = (f: Forms, i: number) => new Vector3(f.position[i * 3], f.position[i * 3 + 1], f.position[i * 3 + 2])

it('makes a bar with its edges taken off: closed, inside its box, every face looking out', () => {
  const f = new Forms()
  f.bar(BOX, [1, 1, 1], 0.05)
  const middle = new Vector3(3.5, 1.25, -0.5)
  let volume = 0
  for (let i = 0; i < f.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(f, f.index[i + k]!)) as [Vector3, Vector3, Vector3]
    const face = b.clone().sub(a).cross(c.clone().sub(a))
    expect(face.dot(a.clone().sub(middle))).toBeGreaterThan(0)
    // (the normal it is lit by looks the same way)
    expect(face.dot(new Vector3(...f.normal.slice(f.index[i]! * 3, f.index[i]! * 3 + 3)))).toBeGreaterThan(0)
    volume += a.dot(b.clone().cross(c)) / 6
  }
  // (a corner is left open where three edges meet: too small to see)
  expect(volume).toBeGreaterThan(1.5 * 0.93)
  expect(volume).toBeLessThan(1.5)
  for (let i = 0; i < f.position.length / 3; i++) {
    const p = at(f, i)
    expect(p.x >= 2 && p.x <= 5 && p.y >= 1 && p.y <= 1.5 && p.z >= -1 && p.z <= 0).toBe(true)
  }
})

it('has the grain of a bar run along it on every side, whichever way it lies', () => {
  for (const [x1, y1, z1, long] of [
    [3, 0.1, 0.1, 0],
    [0.1, 3, 0.1, 1],
    [0.1, 0.1, 3, 2],
  ] as const) {
    const f = new Forms()
    f.bar({ x0: 0, y0: 0, z0: 0, x1, y1, z1 }, [1, 1, 1], 0.01)
    const runs: number[] = []
    for (let i = 0; i < f.index.length; i += 3) {
      const [a, b, c] = [f.index[i]!, f.index[i + 1]!, f.index[i + 2]!]
      for (const [p, q] of [
        [a, b],
        [b, c],
      ] as const) {
        const along = Math.abs(at(f, q).getComponent(long) - at(f, p).getComponent(long))
        if (along > 1) runs.push(Math.abs(f.uv[q * 2]! - f.uv[p * 2]!))
      }
    }
    expect(runs.length).toBeGreaterThan(6)
    expect(Math.min(...runs)).toBeGreaterThan(1)
  }
})

it('lays a ground as high as it is told, seen from above, and knows the box it is of', () => {
  const f = new Forms()
  f.ground(
    BOX,
    0.5,
    (x) => x * 0.1,
    () => [1, 1, 1],
  )
  for (let i = 0; i < f.position.length / 3; i++) {
    expect(at(f, i).y).toBeCloseTo(at(f, i).x * 0.1)
    expect(f.normal[i * 3 + 1]).toBeGreaterThan(0.9)
    expect(f.box.slice(i * 6, i * 6 + 6)).toEqual([2, 1, -1, 5, 1.5, 0])
  }
  const [a, b, c] = [0, 1, 2].map((k) => at(f, f.index[k]!)) as [Vector3, Vector3, Vector3]
  expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0)
})
