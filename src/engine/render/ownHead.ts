/**
 * The view from the eyes has a body: whoever the camera follows is drawn without the head the camera is in, and still
 * casts a shadow with one. Where the eyes are comes from the head itself, so they sit, climb and duck with it.
 */
import { Vector3, type Object3D } from 'three'
import type { EngineConfig } from '../engineConfig'
import { Shown } from './shownIn'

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

/** Whose head is not drawn now. */
export class HiddenHead {
  private of: Object3D | null = null

  /** Every frame, after the views were put into their drawings: hide this one's (null: nobody's). */
  hide(view: Object3D | null): void {
    if (this.of && this.of !== view) this.set(this.of, true)
    this.of = view
    if (view) this.set(view, false)
  }

  private set(view: Object3D, on: boolean): void {
    ownHead(view)?.show(on)
    if (!view.userData.rig) return
    // (one made of parts: its head with all it wears goes into the shadows' drawing only, and back with the next look at the view)
    if (on) view.userData.shown = undefined
    else view.getObjectByName('head')?.traverse(onlyShadow)
  }
}

function onlyShadow(o: Object3D): void {
  o.layers.mask = Shown.Shadow
}
