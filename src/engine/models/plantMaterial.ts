/** What little plants (`plant` on a model) are drawn with: a petal has two sides and lets the light through, and it moves with the wind. */
import { DoubleSide, MeshLambertMaterial, type Material } from 'three'
import type { SceneUniforms } from '../render/SceneUniforms'
import { stylize } from '../render/style'
import { PLANT_SWAY } from '../render/wind'

export const createPlantMaterial = (uniforms: SceneUniforms): Material =>
  stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), { sway: PLANT_SWAY, thin: true })
