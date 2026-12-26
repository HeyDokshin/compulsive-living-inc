/** The small models of the islets at the boat: each painted from its own layout, all of it inside the picture. */
import { expect, it } from 'vitest'
import { layout, Top, type Shape } from '../../../src/plugins/expeditions/gen'
import { LOW, paintIslet, shallows } from '../../../src/plugins/expeditions/islet'

/** A pen that keeps where it went and with which colours. */
function pen() {
  const at: Array<[number, number]> = []
  const fills: string[] = []
  const go = (x: number, y: number) => void at.push([x, y])
  const g = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    beginPath: () => {},
    closePath: () => {},
    stroke: () => {},
    fill: () => void fills.push(g.fillStyle),
    moveTo: go,
    lineTo: go,
    arc: (x: number, y: number, r: number) => (go(x - r, y - r), go(x + r, y + r)),
    ellipse: () => {},
  }
  return { g, at, fills }
}

it.each<Shape>(['caves', 'cape', 'spring'])('%s fills its picture and stays inside it', (shape) => {
  const { g, at } = pen()
  paintIslet(g, layout(shape, 7, 44, 44), shape, 7, 400)
  const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])]
  expect(Math.min(...xs)).toBeGreaterThan(-12)
  expect(Math.max(...xs)).toBeLessThan(412)
  expect(Math.min(...ys)).toBeGreaterThan(-12)
  expect(Math.max(...ys)).toBeLessThan(400 * LOW + 12)
  expect(Math.max(...xs) - Math.min(...xs) > 300 || Math.max(...ys) - Math.min(...ys) > 220).toBe(true)
})

it('comes out the same every time, another seed another islet, white in winter', () => {
  const paint = (seed: number, snow = false) => {
    const { g, fills } = pen()
    paintIslet(g, layout('spring', seed, 44, 44), 'spring', seed, 400, snow)
    return fills
  }
  expect(paint(1)).toEqual(paint(1))
  expect(paint(1)).not.toEqual(paint(2))
  expect(paint(1, true)).not.toEqual(paint(1))
})

it('knows how far each water is from the land', () => {
  const l = layout('cape', 3, 30, 30)
  const near = shallows(l, 3)
  near.forEach((n, i) => {
    if (l.top[i] !== Top.Water) return expect(n).toBe(0)
    const x = i % l.w
    const z = (i - x) / l.w
    let steps = 4
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const [a, b] = [x + dx, z + dz]
        if (a >= 0 && b >= 0 && a < l.w && b < l.d && l.top[a + b * l.w] !== Top.Water) steps = Math.min(steps, Math.abs(dx) + Math.abs(dz))
      }
    expect(n).toBe(steps)
  })
})
