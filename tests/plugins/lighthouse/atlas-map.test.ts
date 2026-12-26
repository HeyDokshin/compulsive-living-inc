/** The atlas is on the phone too: its map is of the whole island in whatever room it is opened. */
import { expect, it } from 'vitest'
import { drawMap } from '../../../src/plugins/lighthouse/atlasMap'

const ISLAND = 128
const ROOM = 32

it.each([
  ['on the island', ISLAND],
  ['in a room', ROOM],
])('the pins lie where the places are on the picture, %s', (_where, world) => {
  const pins: number[][] = []
  const picture: number[] = []
  const g = {
    arc: (x: number, z: number) => void pins.push([x, z]),
    drawImage: (_p: unknown, _x: number, _z: number, w: number, h: number) => void picture.push(w, h),
    ...Object.fromEntries(['fillRect', 'beginPath', 'fill', 'stroke', 'setLineDash'].map((f) => [f, () => {}])),
  }
  drawMap({ width: 256, getContext: () => g } as never, {
    api: {
      services: { find: () => ({ picture: () => ({}) }) },
      world: { sizeX: world, sizeZ: world },
      placement: { sizeX: ISLAND, sizeZ: ISLAND },
    } as never,
    cfg: { hintRadius: 8 },
    state: { value: { sites: { lighthouse: { x: 99.5, y: 8, z: 19.5 }, finds: { f: { x: 63.5, y: 8, z: 31.5 } } }, story: { finds: ['f'] } } } as never,
    opened: () => false,
    here: [{ id: 'f' }] as never,
  })
  expect(picture).toEqual([256, 256])
  expect(pins).toEqual([
    [200, 40],
    [128, 64],
  ])
})
