/** The lawn's single flowers: a stalk with leaves like threads, and a head of notched petals round a grainy heart. Pure; tested in tests/plugins/flora/shapes.test.ts. */
import { leafSheet, stalk, type SheetSpec } from '@sdk'

/** Triangles, and per vertex its colour and how many times brighter it is than that. */
export interface FlowerPart {
  position: number[]
  normal: number[]
  color: Array<[string, number]>
  index: number[]
}

/** How high a flower's head stands (blocks). */
export const STEM = 0.3
/** How far its normals turn to the sky: thin things are lit as the lawn they stand in. */
const SOFT = 0.5
const PETALS = 7
const HEART = { petals: '#ffffff', dark: '#a86a22', light: '#ffd66a' }

function part() {
  const o: FlowerPart = { position: [], normal: [], color: [], index: [] }
  const triangle = (a: number, b: number, c: number) => void o.index.push(a, b, c)
  const vertex =
    (hex: string, tone: (u: number, v: number) => number) => (u: number, v: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      const up = ny * (1 - SOFT) + SOFT
      const l = Math.hypot(nx * (1 - SOFT), up, nz * (1 - SOFT)) || 1
      o.position.push(x, y, z)
      o.normal.push((nx * (1 - SOFT)) / l, up / l, (nz * (1 - SOFT)) / l)
      o.color.push([hex, tone(u, v)])
      return o.position.length / 3 - 1
    }
  return {
    o,
    sheet: (s: SheetSpec, hex: string, tone: (u: number, v: number) => number) => leafSheet(s, vertex(hex, tone), triangle),
    stalk: (through: ReadonlyArray<readonly [number, number, number, number]>, hex: string, sides = 4) =>
      stalk(
        through,
        sides,
        vertex(hex, (u) => 0.55 + 0.45 * u),
        triangle,
      ),
  }
}

export function greenery(green: string): FlowerPart {
  const { o, sheet, stalk } = part()
  stalk(
    [
      [0, -0.02, 0, 0.011],
      [0.014, STEM * 0.5, 0.008, 0.009],
      [0, STEM + 0.005, 0, 0.008],
    ],
    green,
  )
  // (yaw, how high it starts, its length)
  for (const [yaw, y, length] of [
    [0.4, 0.01, 0.2],
    [2.4, 0.02, 0.17],
    [4.3, 0.01, 0.19],
    [1.2, 0.13, 0.13],
    [3.9, 0.15, 0.12],
  ] as const)
    sheet(
      { x: 0.006, y, z: 0.003, yaw, rise: 1.05, curl: -1.05, length, width: 0.034, cup: 0.4, outline: 'blade', rows: 4, cols: 1 },
      green,
      (u) => 0.55 + 0.55 * u,
    )
  // the green cup under the head
  for (let k = 0; k < 5; k++)
    sheet(
      { x: 0, y: STEM - 0.004, z: 0, yaw: k * 1.257, rise: 0.05, curl: 0.35, length: 0.06, width: 0.03, cup: 0.3, outline: 'leaf', rows: 2, cols: 1 },
      green,
      () => 0.85,
    )
  return o
}

/** Coloured per flower: its petals are white here. */
export function blossom(): FlowerPart {
  const { o, sheet, stalk } = part()
  for (let k = 0; k < PETALS; k++) {
    const uneven = Math.sin(k * 5.1)
    sheet(
      {
        x: 0,
        y: STEM + (k % 2) * 0.004,
        z: 0,
        yaw: (k / PETALS) * Math.PI * 2 + uneven * 0.05,
        rise: 0.42 + uneven * 0.06,
        curl: -0.42,
        length: 0.15 + uneven * 0.006,
        width: 0.1,
        cup: 0.24,
        outline: 'petal',
        rows: 5,
        cols: 2,
      },
      HEART.petals,
      // (darker in the throat and down the middle)
      (u, v) => (0.62 + 0.38 * Math.min(1, u * 1.6)) * (0.88 + 0.12 * Math.abs(v)) * (1 + uneven * 0.03),
    )
  }
  // the heart: a low dome, seven grains standing up round it
  stalk(
    [0.036, 0.034, 0.024, 0.003].map((r, k) => [0, STEM + 0.006 + k * 0.009, 0, r] as const),
    HEART.light,
    9,
  )
  for (let k = 0; k < 7; k++) {
    const yaw = k * 0.898
    sheet(
      {
        x: Math.cos(yaw) * 0.026,
        y: STEM + 0.014,
        z: Math.sin(yaw) * 0.026,
        yaw,
        rise: 1.1,
        curl: -0.5,
        length: 0.034,
        width: 0.012,
        cup: 0,
        outline: 'leaf',
        rows: 2,
        cols: 1,
      },
      HEART.dark,
      (u) => 0.9 + 0.5 * u,
    )
  }
  return o
}
