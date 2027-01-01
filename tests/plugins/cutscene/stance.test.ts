/** Where the player stands for a talk: by whom they talk to, and not with their face over the edge of a counter. */
import { expect, it } from 'vitest'
import { stance } from '../../../src/plugins/cutscene/stance'

const RADIUS = 0.3
/** Counters fill these cells; nobody's body goes into them. */
const room = (...cells: [x: number, z: number][]) => {
  const solid = (x: number, _y: number, z: number) => cells.some(([u, v]) => u === x && v === z)
  const fits = (x: number, z: number) => [-RADIUS, RADIUS].every((a) => [-RADIUS, RADIUS].every((b) => !solid(Math.floor(x + a), 8, Math.floor(z + b))))
  const move = (body: { x: number; z: number }, dx: number, dz: number) => {
    if (fits(body.x + dx, body.z)) body.x += dx
    if (fits(body.x, body.z + dz)) body.z += dz
  }
  return { solid, walker: { move } }
}
const stand = (from: [number, number], to: [number, number], { solid, walker }: ReturnType<typeof room>, indoors = true) => {
  const out = { x: from[0], y: 8, z: from[1] }
  stance(out, { x: to[0], y: 8, z: to[1] }, walker, 1.35, 0.45, indoors ? solid : null)
  return [out.x, out.z] as const
}

it('at the talking distance where nothing is between, come nearer or gone back', () => {
  for (const x of [2, 4.5]) {
    const [u, v] = stand([x, 5.5], [5.5, 5.5], room())
    expect(Math.hypot(5.5 - u, 5.5 - v)).toBeCloseTo(1.35, 1)
  }
  expect(stand([20, 5.5], [5.5, 5.5], room())).toEqual([20, 5.5])
})

it('before a counter between them, a little off it', () => {
  const [x, z] = stand([7.5, 8], [7.5, 5.1], room([7, 6], [6, 6], [8, 6]))
  expect(x).toBeCloseTo(7.5)
  expect(z).toBeCloseTo(7.45)
})

it('off the end of a bench they were pressed to, but for outdoors', () => {
  const bench = room([6, 6], [7, 6], [8, 6])
  const from = [5.7, 6.7] as [number, number]
  expect(stand(from, [7.5, 5.12], bench)[0]).toBeLessThanOrEqual(5.55 + 1e-6)
  expect(stand(from, [7.5, 5.12], bench, false)[0]).toBeGreaterThan(5.6)
})

it('in the middle of an aisle with counters on both sides', () => {
  const [, z] = stand([5.5, 4.7], [5.5, 2.5], room([5, 3], [5, 5], [4, 3], [4, 5], [6, 3], [6, 5]))
  expect(z).toBeGreaterThanOrEqual(4.45 - 1e-6)
  expect(z).toBeLessThanOrEqual(4.55 + 1e-6)
})
