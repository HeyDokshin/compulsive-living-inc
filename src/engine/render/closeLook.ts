/** How closely one is looked at: how large a block of them is in the picture (`models/pictures.ts` goes by it). */
import { Vector3, type PerspectiveCamera } from 'three'

/** A face is about so high above the feet (blocks). */
const FACE = 1

export class CloseLook {
  private camera: PerspectiveCamera | null = null
  /** How many pixels a block takes one block away from the camera. */
  private lens = 0
  private readonly face = new Vector3()

  /** Once a frame; `height`: how many pixels the picture is drawn with from top to bottom. */
  aim(camera: PerspectiveCamera, height: number): void {
    this.camera = camera
    this.lens = (camera.projectionMatrix.elements[5]! * height) / 2
  }

  /** Pixels a block takes of one who stands at `feet`; 0: their face is not in the picture (whoever is beside it on the camera's side is nearer than anybody one sees). */
  at(feet: Vector3): number {
    const { camera, face } = this
    if (!camera) return 0
    face
      .copy(feet)
      .setY(feet.y + FACE)
      .project(camera)
    if (Math.abs(face.x) > 1 || Math.abs(face.y) > 1 || Math.abs(face.z) > 1) return 0
    return this.lens / Math.max(0.1, camera.position.distanceTo(feet))
  }
}
