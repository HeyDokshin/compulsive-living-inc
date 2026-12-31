/** Whom `EntityRenderer` looks through every frame. */
import type { Object3D } from 'three'
import type { Entities } from '../ecs/Entities'

export const placedQuery = (entities: Entities) => entities.world.with('transform')
export const walkerQuery = (entities: Entities) => entities.world.with('biped', 'transform', 'view')
export const modelQuery = (entities: Entities) => entities.world.with('model')
export const playerQuery = (entities: Entities) => entities.world.with('player', 'transform')

/** What is in the picture is decided on the rolled world, not by three's own check of the flat one. */
export function neverCulled(o: Object3D): void {
  o.frustumCulled = false
}
