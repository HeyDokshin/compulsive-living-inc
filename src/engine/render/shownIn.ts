/**
 * Which drawings a mesh is in, by its layers: the picture, the shadow maps, or both. What is out of the picture and only
 * casts a shadow into it is not drawn in the picture; what is in it, but too far off for the shadow map, not in that.
 */
import type { Camera } from 'three'

/** Values for `object.layers.mask` (a new object's own, 1, is `Both`). */
export const Shown = { Nowhere: 0, Both: 1, Shadow: 2, Picture: 4 } as const

/** This camera draws the picture: everything but what only casts shadows. */
export function drawsPicture(camera: Camera): void {
  camera.layers.mask = Shown.Both | Shown.Picture
}

/** This is a light's shadow camera: it draws everything but what is only in the picture. */
export function drawsShadows(camera: Camera): void {
  camera.layers.mask = Shown.Both | Shown.Shadow
}
