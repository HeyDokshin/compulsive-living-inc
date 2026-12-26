/** Others who stand before the two in a shot, or come to: they fade out of the picture while it lasts, and are back after it. */
import type { Entity, PluginApi } from '@sdk'
import type { Shot } from './shot'

type Spot = { readonly x: number; readonly z: number }

/** Someone seen from the front is about so wide (blocks), with all they wear. */
const WIDE = 0.8
/** Nearer to the camera than one of the two by so much, one stands before them, not beside. */
const BEFORE = 0.25
/** Half of someone from front to back: the cut goes through them when it is nearer than this. Beyond it, they are not drawn at all. */
const DEEP = 0.6
/** Further than this from the middle of the shot (blocks), nobody is in it. */
const FAR = 14

/** Is someone at (x, z) in the way of the shot of `a` and `b`: before one of them, or where the cut goes through? (pure) */
export function before(s: Shot, a: Spot, b: Spot, x: number, z: number): boolean {
  const yaw = (s.yaw * Math.PI) / 180
  const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)]
  // how much nearer to the camera they are, and how far to the side
  const covers = (f: Spot) => (x - f.x) * ux + (z - f.z) * uz > BEFORE && Math.abs((x - f.x) * uz - (z - f.z) * ux) < WIDE
  const near = (x - s.x) * ux + (z - s.z) * uz - s.clip
  return near < DEEP && (near > -DEEP || covers(a) || covers(b))
}

export function passers(api: PluginApi, seconds: () => number) {
  const people = api.entities.query('biped', 'transform')
  /** How much of whom is drawn, while it is not all. */
  const shown = new Map<Entity, { share: number; view: Entity['view']; ready: Entity['view'] }>()
  /** Everyone else fades by a frame: out while in the way of the shot (null: there is none), in again when not. */
  return (s: Shot | null, a: Entity, b: unknown, faceA: Spot, faceB: Spot, dt: number): void => {
    if (s)
      for (const e of people) {
        if (e === a || e === b || shown.has(e) || Math.hypot(e.transform.x - s.x, e.transform.z - s.z) > FAR) continue
        if (before(s, faceA, faceB, e.transform.x, e.transform.z)) shown.set(e, { share: 1, view: undefined, ready: undefined })
      }
    for (const [e, d] of shown) {
      const { transform: at, view } = e
      if (view && view !== d.view) {
        // (someone who has changed is drawn anew, whole)
        d.view = view
        d.share = 1
        void api.render.models.readyToDissolve(view).then(() => void (d.ready = view))
      }
      const away = s && at && e !== b && before(s, faceA, faceB, at.x, at.z)
      if (away && d.ready !== view) continue
      const share = Math.max(0, Math.min(1, d.share + ((away ? -1 : 1) * dt) / Math.max(0.01, seconds())))
      if (view && share !== d.share) api.render.models.dissolve(view, share)
      // (whoever draws the island shows them again every frame)
      else if (view && share === 0) view.visible = false
      d.share = share
      if (share === 1 || !view) shown.delete(e)
    }
  }
}
