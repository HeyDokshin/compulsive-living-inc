/** Terraces as the island has them, for land.ts: meshed by the game's own mesher, so their turf, soil, stones and cuts are what it makes of blocks. */
import { BufferAttribute, BufferGeometry } from 'three'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { plainFirst } from '../../../src/engine/render/ground/kinds'
import { landParams } from '../../../src/engine/render/look'
import { LAND_PAD, meshLand } from '../../../src/engine/world/land/landMesher'

const [SIDE_X, SIDE_Z, TALL] = [30, 26, 6]
const [GRASS, STONE, SAND] = [1, 2, 3]

/** How high the land stands there (blocks), from the middle of the piece. */
function high(x: number, z: number): number {
  // (a pit in the lawn before the terraces, and one in the lowest of them)
  if (Math.hypot(x - 5, z - 5) < 1.7 || Math.hypot(x + 6.5, z + 0.5) < 1.2) return z > 2 ? 1 : 2
  const from = z + 1.6 * Math.sin(x * 0.5)
  return from < -7 ? 5 : from < -3 ? 4 : from < 1.5 ? 3 : 2
}
const made = (x: number) => (x > 6.5 ? SAND : x > 2 && x < 5 ? STONE : GRASS)

/** `colours` and slots by block: of its top, and of its side. Two groups: the plain land, and all other. */
export function terraces(colours: Record<'grass' | 'dirt' | 'stone' | 'sand', number[]>, slots: Record<keyof typeof colours, number>): BufferGeometry {
  const PX = SIDE_X + LAND_PAD * 2
  const PZ = SIDE_Z + LAND_PAD * 2
  const vol = new Uint16Array(PX * PZ * (TALL + 2))
  for (let z = 0; z < PZ; z++)
    for (let x = 0; x < PX; x++) {
      const [wx, wz] = [x - LAND_PAD - SIDE_X / 2 + 0.5, z - LAND_PAD - SIDE_Z / 2 + 0.5]
      for (let y = 0; y <= high(wx, wz); y++) vol[x + z * PX + y * PX * PZ] = made(wx)
    }
  const none = [0, 0, 0]
  const table = {
    kind: new Uint8Array([0, 1, 1, 1]),
    tiles: new Float32Array(4 * 24),
    liquid: new Uint8Array(4),
    topColor: new Float32Array([none, colours.grass, colours.stone, colours.sand].flat()),
    sideColor: new Float32Array([none, colours.dirt, colours.stone, colours.sand].flat()),
    detailTop: new Int16Array([-1, slots.grass, slots.stone, slots.sand]),
    detailSide: new Int16Array([-1, slots.dirt, slots.stone, slots.sand]),
  }
  const { opaque } = meshLand({
    vol,
    sx: SIDE_X,
    sy: TALL,
    sz: SIDE_Z,
    pad: LAND_PAD,
    table,
    land: landParams(EngineConfigSchema.parse({}).render.terrain)!,
  })
  const geometry = new BufferGeometry()
  const plain = plainFirst(opaque)
  geometry.addGroup(0, plain, 0)
  geometry.addGroup(plain, opaque.index.length - plain, 1)
  const lists = {
    position: [opaque.position, 3],
    normal: [opaque.normal, 3],
    color: [opaque.color, 3],
    color2: [opaque.color2!, 3],
    detail: [opaque.detail!, 1],
    groundPair: [opaque.mat2!, 2],
    wetness: [opaque.wetness!, 2],
    bank: [opaque.bank!, 1],
  } as const
  for (const [name, [data, size]] of Object.entries(lists)) geometry.setAttribute(name, new BufferAttribute(data, size))
  return geometry.setIndex(new BufferAttribute(opaque.index, 1)).translate(-SIDE_X / 2, -2, -SIDE_Z / 2)
}
