/**
 * The island generator as it was in 0.74…0.93 (src/plugins/terrain/gen*.ts of those releases, unchanged): islands made by
 * it are still played, and today's generator makes other ones of the same seeds. Never edited — only such islands are made with it.
 */
import type { WorldGenContext } from '@sdk'
import type { Config, TerrainData } from './genConfig'
import { connect } from './genPaths'
import { shape } from './genShape'
import { surface, voxels } from './genSurface'
import { ponds, rivers, WATER_POND } from './genWater'

export { Config } from './genConfig'

export const STEPS: ReadonlyArray<(ctx: WorldGenContext, cfg: Config) => void> = [shape, rivers, ponds, connect, surface, voxels]

export function waterKindAt(t: Pick<TerrainData, 'land' | 'river'>, i: number): 'sea' | 'river' | 'pond' | null {
  if (!t.land[i]) return 'sea'
  if (!t.river[i]) return null
  return t.river[i] === WATER_POND ? 'pond' : 'river'
}
