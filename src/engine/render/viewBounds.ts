/** The ball round all that a view draws, in its own frame: what is asked whether it is in the picture. */
import { Box3, Matrix4, Sphere, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three'

export interface Ball {
  x: number
  y: number
  z: number
  r: number
}

const box = new Box3()
const part = new Box3()
const inverse = new Matrix4()
const local = new Matrix4()
const sphere = new Sphere()
const point = new Vector3()

/** Measured as it stands now; null if there is nothing to measure yet (its model is still loading). */
export function ballOf(view: Object3D): Ball | null {
  view.updateWorldMatrix(true, true)
  inverse.copy(view.matrixWorld).invert()
  box.makeEmpty()
  view.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.geometry?.getAttribute('position')) return
    // (copies placed by matrices: the box round them all)
    const measured = (o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh) : mesh.geometry
    if (!measured.boundingBox) measured.computeBoundingBox()
    box.union(part.copy(measured.boundingBox!).applyMatrix4(local.multiplyMatrices(inverse, mesh.matrixWorld)))
  })
  if (box.isEmpty()) return null
  box.getBoundingSphere(sphere)
  return { x: sphere.center.x, y: sphere.center.y, z: sphere.center.z, r: sphere.radius }
}

/** Grow `ball` to hold the geometry's, placed at (x, y, z) `scale` times as large. */
export function growBall(ball: Ball | null, center: Vector3, radius: number, x: number, y: number, z: number, scale: number): Ball {
  point.copy(center).multiplyScalar(scale)
  const bx = point.x + x
  const by = point.y + y
  const bz = point.z + z
  const br = radius * scale
  if (!ball) return { x: bx, y: by, z: bz, r: br }
  const d = Math.hypot(bx - ball.x, by - ball.y, bz - ball.z)
  if (d + br <= ball.r) return ball
  if (d + ball.r <= br) return { x: bx, y: by, z: bz, r: br }
  const r = (d + br + ball.r) / 2
  const k = (r - ball.r) / d
  return { x: ball.x + (bx - ball.x) * k, y: ball.y + (by - ball.y) * k, z: ball.z + (bz - ball.z) * k, r }
}
