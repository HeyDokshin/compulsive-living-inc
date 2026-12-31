import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
  type Object3D,
  type WebGLRenderer,
} from 'three'
import type { ReadBack } from './ReadBack'
import type { SceneUniforms } from './SceneUniforms'

/** The light icons are drawn in (the same everywhere: a thing's program is linked once for all of its pictures). */
export function studioLights(): Object3D[] {
  const sun = new DirectionalLight('#fff4e6', 2.2)
  sun.position.set(3, 6, 4)
  return [new HemisphereLight('#ffffff', '#c9b8a8', 1.6), new AmbientLight('#ffffff', 0.35), sun]
}

/** A thing to be turned about: `draw` when it is seen from elsewhere. */
export interface ItemView {
  /** Draws it (a frame or two later) as seen from `yaw` and `pitch` (radians; 0 and 0: straight from in front) into `canvas`, whose rows come out bottom first: show it flipped. */
  draw(canvas: HTMLCanvasElement, yaw: number, pitch: number): void
  dispose(): void
}

/** How narrow the view is, degrees: a thing in one's hands, not a building seen from below. */
const FOV = 22
/** Room round the thing at any turn. */
const MARGIN = 1.04

/**
 * One thing turned about in front of a still camera. It is drawn off screen by the game's renderer, only when the
 * turn has changed, and read back without waiting for it, so the frame of the island under the glass goes on.
 */
export class TurnView implements ItemView {
  private scene = new Scene()
  private camera = new PerspectiveCamera(FOV, 1, 0.01, 1000)
  private target: WebGLRenderTarget
  private pixels: Uint8ClampedArray<ArrayBuffer>
  private middle = new Vector3()
  private away: number
  private busy = false
  private wanted: [HTMLCanvasElement, number, number] | null = null
  private gone = false
  private clear = new Color()

  constructor(
    private renderer: WebGLRenderer,
    private uniforms: SceneUniforms,
    private back: Pick<ReadBack, 'read'>,
    obj: Object3D,
    private px: number,
  ) {
    this.target = new WebGLRenderTarget(px, px, { samples: 4 })
    this.target.texture.colorSpace = SRGBColorSpace
    this.pixels = new Uint8ClampedArray(px * px * 4)
    this.scene.add(...studioLights(), obj)
    this.scene.updateMatrixWorld(true)
    const box = new Box3().setFromObject(obj)
    box.getCenter(this.middle)
    // (the ball round it fits: it never grows or is cut as it turns)
    const r = box.getSize(new Vector3()).length() / 2
    this.away = (r * MARGIN) / Math.sin((FOV * Math.PI) / 360)
    Object.assign(this.camera, { near: Math.max(0.001, this.away - r * 2), far: this.away + r * 2 }).updateProjectionMatrix()
  }

  draw(canvas: HTMLCanvasElement, yaw: number, pitch: number): void {
    if (this.gone) return
    // the last picture is still on its way: this one goes after it
    if (this.busy) return void (this.wanted = [canvas, yaw, pitch])
    this.busy = true
    const { renderer: r, camera, middle, away, px, uniforms } = this
    const flat = Math.cos(pitch) * away
    camera.position.set(middle.x + Math.sin(yaw) * flat, middle.y + Math.sin(pitch) * away, middle.z + Math.cos(yaw) * flat)
    camera.lookAt(middle)
    camera.updateMatrixWorld(true)
    const before = r.getRenderTarget()
    const curve = uniforms.style.uCurve.value
    r.getClearColor(this.clear)
    const alpha = r.getClearAlpha()
    const { calls, triangles } = r.info.render
    uniforms.style.uCurve.value = 0
    r.setRenderTarget(this.target)
    r.setClearColor(0x000000, 0)
    r.clear()
    r.render(this.scene, camera)
    const read = this.back.read(this.target, this.pixels, true)
    r.setRenderTarget(before)
    r.setClearColor(this.clear, alpha)
    uniforms.style.uCurve.value = curve
    // the frame being counted for the game is not this one
    r.info.render.calls = calls
    r.info.render.triangles = triangles
    void read
      .then(() => {
        if (this.gone) return
        if (canvas.width !== px) canvas.width = canvas.height = px
        canvas.getContext('2d')?.putImageData(new ImageData(this.pixels, px, px), 0, 0)
      })
      .catch(() => {})
      .finally(() => {
        this.busy = false
        if (this.gone) return this.target.dispose()
        const next = this.wanted
        this.wanted = null
        if (next) this.draw(...next)
      })
  }

  dispose(): void {
    this.gone = true
    this.wanted = null
    if (!this.busy) this.target.dispose()
  }
}
