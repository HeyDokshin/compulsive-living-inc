/**
 * The view from the eyes has a body: whoever the camera follows is drawn without the head the camera is in, and still
 * casts a shadow with one. Where the eyes are comes from the head itself, so they sit, climb and duck with it.
 */
import { Vector3, type Material, type Mesh, type Object3D } from 'three'
import type { EngineConfig } from '../engineConfig'

/** The view from the eyes is so far blended in when the head goes: the camera is about to be inside it. */
export const HEAD_GOES = 0.9
/** A figure this far (blocks) from where it was was put there: the eyes are there at once. */
const PUT = 1.5

/** The head of a character from a file (`view.userData.head`, set once the file is there). */
export interface OwnHead {
  bone: Object3D
  /** How far over the bone the eyes are when it stands straight (blocks). */
  eyes: number
  /** Draw it in the picture (its shadow always is). */
  show(on: boolean): void
}

const ownHead = (view: Object3D): OwnHead | undefined => view.userData.head as OwnHead | undefined

/** Where the eyes of a figure are, without every nod of its head. */
export class OwnEyes {
  private readonly at = new Vector3()
  private readonly off = new Vector3()
  private readonly now = new Vector3()
  private view: Object3D | null = null
  private known = false
  private high = 0

  constructor(private readonly cfg: EngineConfig['camera']) {}

  /** Once a frame, the figure standing where it is drawn. The same vector each time. */
  of(view: Object3D, dt: number): Vector3 {
    const { cfg, at, off, now } = this
    const head = ownHead(view)
    const p = view.position
    if (head) {
      head.bone.getWorldPosition(now).sub(p)
      now.y += head.eyes + cfg.eyeUp
    } else now.set(0, cfg.focusHeight + cfg.eyeHeight, 0)
    if (view !== this.view || !!head !== this.known || Math.hypot(at.x - off.x - p.x, this.high - p.y, at.z - off.z - p.z) > PUT) {
      this.view = view
      this.known = !!head
      this.high = p.y
      off.copy(now)
    } else {
      this.high += (p.y - this.high) * (1 - Math.exp(-cfg.eyeStep * dt))
      off.lerp(now, 1 - Math.exp(-cfg.eyeNod * dt))
    }
    return at.set(p.x + off.x, this.high + off.y, p.z + off.z)
  }
}

/** A material of a thing on the head, its wearer's own (`wornThing`): out of the picture and back, its shadow stays. */
function out(m: Material): void {
  if (!m.colorWrite) return
  m.userData.deep = m.depthWrite
  m.colorWrite = m.depthWrite = false
}
function back(m: Material): void {
  if (m.colorWrite) return
  m.colorWrite = true
  m.depthWrite = m.userData.deep as boolean
}
const each = (to: (m: Material) => void) => (o: Object3D) => {
  const { isMesh, material } = o as Mesh
  if (!isMesh) return
  if (Array.isArray(material)) material.forEach(to)
  else to(material)
}
const thingsOut = each(out)
const thingsBack = each(back)

/** Whose head is not drawn now, nor what is worn on it: a hat's brim would hang before the eyes. */
export class HiddenHead {
  private of: Object3D | null = null

  /** Every frame: hide this one's (null: nobody's). */
  hide(view: Object3D | null): void {
    const was = this.of && this.of !== view ? ownHead(this.of) : undefined
    was?.show(true)
    was?.bone.traverse(thingsBack)
    this.of = view
    const head = view ? ownHead(view) : undefined
    head?.show(false)
    // (every frame: the model of a thing may come later than its wearer)
    head?.bone.traverse(thingsOut)
  }
}
