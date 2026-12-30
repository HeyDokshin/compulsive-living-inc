/** A model's definition as the library takes it: the voxels it stands for, whichever way it says them, and how it is told from another. */
import { readFile } from '../assets/files'
import type { ModelDef } from './defs'
import { fishModel } from './fishMesh'
import { insectModel } from './insectMesh'
import { madeModel } from './MadeModels'
import { plantModel } from './ModelGeometries'
import { sdfToVoxelModel } from './sdfBody'
import { parseLayers, parseVox, type VoxelModel } from './voxelModel'

export async function voxelModelOf(def: ModelDef): Promise<VoxelModel> {
  if (def.made) return madeModel(def)
  if (def.insect) return insectModel(def.insect, def.palette)
  if (def.fish) return fishModel(def.fish, def.palette)
  if (def.layers) return parseLayers(def.layers, def.palette)
  if (def.plant) return plantModel(def)
  if (def.sdf) return sdfToVoxelModel(def.sdf, def.palette)
  if (def.url) return parseVox(await readFile(def.url))
  throw new Error('needs `made`, `insect`, `fish`, `layers`, `plant`, `sdf`, `mesh` or `url`')
}

/** For `JSON.stringify`: of a file only that there is one (its address may be the whole of it: tens of megabytes). */
export const withoutFiles = (key: string, value: unknown): unknown => (key === 'url' && value ? 1 : value)
