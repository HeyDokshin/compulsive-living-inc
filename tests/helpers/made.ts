import { buildMade } from '../../src/engine/models/made'
import type { ModelDef } from '../../src/engine/models/defs'

/** The corners of a thing made of shapes, as it is drawn close up, and the box round them (its own units, from its middle). */
export function madeCorners(def: ModelDef): { corners: [number, number, number][]; min: [number, number, number]; size: [number, number, number] } {
  const corners: [number, number, number][] = []
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (const { data } of buildMade(def.made!, { chars: Object.keys(def.palette), fine: 1 }))
    for (let i = 0; i < data.position.length; i += 3) {
      const p: [number, number, number] = [data.position[i]!, data.position[i + 1]!, data.position[i + 2]!]
      corners.push(p)
      for (let d = 0; d < 3; d++) {
        min[d] = Math.min(min[d]!, p[d]!)
        max[d] = Math.max(max[d]!, p[d]!)
      }
    }
  return { corners, min, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] }
}
