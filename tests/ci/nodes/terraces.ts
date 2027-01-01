/** Terraces as the island has them, for land.ts: meshed by the game's own mesher, so their turf, soil, stones and cuts are what it makes of blocks. */
import { BufferAttribute, BufferGeometry } from 'three'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { waterCharacter, type WaterCharacter } from '../../../src/engine/render/waterCharacter'
import { plainFirst } from '../../../src/engine/render/ground/kinds'
import { landParams } from '../../../src/engine/render/look'
import { KIND_TRANSPARENT } from '../../../src/engine/world/mesher/mesher'
import { LAND_PAD, meshLand } from '../../../src/engine/world/land/landMesher'

const [SIDE_X, SIDE_Z, TALL] = [30, 26, 6]
const [GRASS, STONE, SAND, WATER] = [1, 2, 3, 4]

/** How high the land stands there (blocks), from the middle of the piece. */
function high(x: number, z: number): number {
  // (a pit in the lawn before the terraces, and one in the lowest of them)
  if (Math.hypot(x - 5, z - 5) < 1.7 || Math.hypot(x + 6.5, z + 0.5) < 1.2) return z > 2 ? 1 : 2
  const from = z + 1.6 * Math.sin(x * 0.5)
  return from < -7 ? 5 : from < -3 ? 4 : from < 1.5 ? 3 : 2
}
const made = (x: number) => (x > 6.5 ? SAND : x > 2 && x < 5 ? STONE : GRASS)

/** A shore in place of the terraces: the highest block there, the highest of water over it (0: dry), what it is of, and what water. */
function shoreAt(x: number, z: number): { top: number; water: number; of: number; kind: 'sea' | 'river' | 'pond' } {
  // (a pond in the lawn on a step above, a river down to the sea, the sea before it all)
  const pond = Math.hypot(x + 7, (z + 2) * 1.2) < 2.4
  const river = Math.abs(x - 1.5 - 0.8 * Math.sin(z * 0.6)) < 1.3
  const sea = z + Math.sin(x * 0.7) > 3.5
  const of = x > 6.5 || z > 1.5 ? SAND : x > 3.5 && z < -3 ? STONE : GRASS
  if (sea) return { top: z > 7 ? 0 : 1, water: 2, of: SAND, kind: 'sea' }
  if (river) return { top: 1, water: 2, of: SAND, kind: 'river' }
  const upper = z < 0.5 && x < -2.5
  if (pond) return { top: 2, water: 3, of: GRASS, kind: 'pond' }
  return { top: upper ? 3 : 2, water: 0, of, kind: 'pond' }
}
/** What the island's maps say of the water of that shore (one to a block). */
export const shoreMaps = (): { map: WaterCharacter; origin: [number, number] } => {
  const at = (x: number, z: number) => shoreAt(x - SIDE_X / 2 + 0.5, z - SIDE_Z / 2 + 0.5)
  const map = waterCharacter(SIDE_X, SIDE_Z, (x, z) => (at(x, z).water ? at(x, z).kind : null), {
    levelAt: (x, z) => at(x, z).water,
    groundAt: (x, z) => at(x, z).top,
    seaLevel: 2,
  })
  return { map, origin: [-SIDE_X / 2, -SIDE_Z / 2] }
}

/** `colours` and slots by block: of its top, and of its side. Two groups: the plain land, and all other. `shore`: with water, and as high as its maps tell. */
export function terraces(
  colours: Record<'grass' | 'dirt' | 'stone' | 'sand', number[]>,
  slots: Record<keyof typeof colours, number>,
  shore = false,
): BufferGeometry {
  const PX = SIDE_X + LAND_PAD * 2
  const PZ = SIDE_Z + LAND_PAD * 2
  const vol = new Uint16Array(PX * PZ * (TALL + 2))
  for (let z = 0; z < PZ; z++)
    for (let x = 0; x < PX; x++) {
      const [wx, wz] = [x - LAND_PAD - SIDE_X / 2 + 0.5, z - LAND_PAD - SIDE_Z / 2 + 0.5]
      const { top, water, of } = shore ? shoreAt(wx, wz) : { top: high(wx, wz), water: 0, of: made(wx) }
      for (let y = 0; y <= Math.max(top, water); y++) vol[x + z * PX + y * PX * PZ] = y > top ? WATER : of
    }
  const none = [0, 0, 0]
  const table = {
    kind: new Uint8Array([0, 1, 1, 1, KIND_TRANSPARENT]),
    tiles: new Float32Array(5 * 24),
    liquid: new Uint8Array([0, 0, 0, 0, 1]),
    topColor: new Float32Array([none, colours.grass, colours.stone, colours.sand, none].flat()),
    sideColor: new Float32Array([none, colours.dirt, colours.stone, colours.sand, none].flat()),
    detailTop: new Int16Array([-1, slots.grass, slots.stone, slots.sand, -1]),
    detailSide: new Int16Array([-1, slots.dirt, slots.stone, slots.sand, -1]),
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
  return geometry.setIndex(new BufferAttribute(opaque.index, 1)).translate(-SIDE_X / 2, shore ? 0 : -2, -SIDE_Z / 2)
}
