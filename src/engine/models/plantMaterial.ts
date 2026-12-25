/** What little plants (`plant` on a model) are drawn with: a petal has two sides and lets the light through, and it moves with the wind. */
import { DoubleSide, MeshLambertMaterial, type Material } from 'three'
import type { SceneUniforms } from '../render/SceneUniforms'
import { stylize } from '../render/style'

/** How far one leans in a light breeze (a share of its height). */
const SWAY = 0.1

export const createPlantMaterial = (uniforms: SceneUniforms): Material =>
  stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), { sway: SWAY, thin: true })
