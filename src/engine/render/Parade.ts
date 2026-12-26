/**
 * A linked program is not all: what the graphics card itself draws with is made at the first draw, and what is drawn
 * (its corners, its pictures) goes to the card then too. When the camera comes to a place never seen, all of that falls
 * into one picture and it stops for up to half a second. So one thing of each program is drawn once beforehand, so small
 * that nobody sees it, one every few pictures.
 */
import { InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, SkinnedMesh, type Material, type Scene, type WebGLRenderer } from 'three'

/** Pictures between two of them. */
const APART = 3
const NOWHERE = new Matrix4().makeScale(0, 0, 0)

/** The same thing to draw, of no size. */
export function nothingOf(o: Mesh): Mesh {
  let m: Mesh
  if (o instanceof InstancedMesh) {
    const one = new InstancedMesh(o.geometry as Mesh['geometry'], o.material as Material, 1)
    one.setMatrixAt(0, NOWHERE)
    if (o.instanceColor) one.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3)
    m = one
  } else if (o instanceof SkinnedMesh) {
    const skinned = new SkinnedMesh(o.geometry as Mesh['geometry'], o.material as Material)
    skinned.bind(o.skeleton, o.bindMatrix)
    m = skinned
  } else m = new Mesh(o.geometry, o.material)
  m.scale.setScalar(0)
  m.frustumCulled = false
  m.castShadow = o.castShadow
  m.receiveShadow = o.receiveShadow
  m.customDepthMaterial = o.customDepthMaterial
  return m
}

export class Parade {
  /** Programs that have been drawn with, in each way of laying it over the picture. */
  private readonly shown = new Set<string>()
  private readonly queue: Mesh[] = []
  private on = false

  constructor(
    private renderer: Pick<WebGLRenderer, 'properties'>,
    private scene: Scene,
  ) {}

  /** Draw what is in the scene, shown or not, and has not been drawn with its program yet. Done when all have been. */
  async run(): Promise<void> {
    this.scene.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh || Array.isArray(m.material)) return
      const program = (this.renderer.properties.get(m.material) as { currentProgram?: { id: number } }).currentProgram
      if (!program) return // (not linked: another time)
      const key = `${program.id}|${m.material.blending}|${m.material.transparent}`
      if (this.shown.has(key)) return
      this.shown.add(key)
      this.queue.push(m)
    })
    if (this.on) return
    this.on = true
    for (let next = this.queue.shift(); next; next = this.queue.shift()) {
      const m = nothingOf(next)
      this.scene.add(m)
      for (let n = 0; n < APART; n++) {
        await new Promise((done) => requestAnimationFrame(done))
        if (n === 1) m.removeFromParent()
      }
      if (m instanceof InstancedMesh) m.dispose()
    }
    this.on = false
  }
}
