import type { Entity, Finish, PluginApi } from '@sdk'
import { heldPlace, heldTip, onPalm, shownTilt, toolRecoil, wristLag } from './held'
import { heldItem, stillHas, type Inventory } from './inventory'

interface HeldLook {
  heldTurn: number
  heldScale: number
  smallScale: number
  heldPiece: number
  heldPieceLift: number
  shownTilt: number
  shownTiltRig: number
}

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>

export function setupHeldViews(api: PluginApi, cfg: HeldLook): void {
  const items = api.registry('items')
  type Holder = {
    id: string | null
    /** The pocket it is in. */
    slot?: number | null
    finish?: Finish
    obj?: Obj
    /** The tilt it is carried or worked with, eased; a plugin's lean is added on top at once. */
    tilt: number
    /** Tip relative to the palm, in holder units. */
    tip?: [number, number, number]
    motion?: ToolMotion
    /** It lies on the open palm; how far it is set upright over a raised hand (0…1). */
    palm?: boolean
    upright?: number
    /** The hand is on its way behind the back for another thing: seconds till it is in it. */
    due?: number
    next?: string | null
  }
  const T = api.render.three
  type ToolMotion = { last: InstanceType<typeof T.Quaternion>; seen: boolean; lag: number; angle: number }
  const holders = new WeakMap<object, Holder>()
  const leans = new WeakMap<Entity, number>()
  const stowed = new WeakSet<Entity>()
  const impacts = new WeakMap<Entity, { id: string; age: number }>()
  const tipAt = new T.Vector3()
  const wrist = new T.Quaternion()
  const delta = new T.Quaternion()
  const upright = new T.Quaternion()
  const UP = new T.Vector3(0, 1, 0)
  /** Shown to everyone, a thing on the palm stands upright, whichever way the raised hand has turned. */
  const stand = (e: Entity, h: Holder, dt: number) => {
    const shown = e.biped?.action?.name === 'present' ? 1 : 0
    h.upright = (h.upright ?? 0) + (shown - (h.upright ?? 0)) * (1 - Math.exp(-dt / cfg.heldTurn))
    if (h.upright < 0.01 || !h.obj?.parent) return
    h.obj.rotation.set(angle(h, leans.get(e) ?? 0), items.get(h.id!)?.held?.turn ?? 0, 0)
    h.obj.parent.getWorldQuaternion(wrist).invert()
    upright.setFromAxisAngle(UP, e.transform?.rotY ?? 0).premultiply(wrist)
    h.obj.quaternion.slerp(upright, h.upright)
  }
  /** What is drawn of a thing, in its own axes. */
  const drawnBox = (thing: Obj) => {
    const all = new T.Box3()
    const one = new T.Box3()
    const add = (o: Obj, from: InstanceType<typeof T.Matrix4>) => {
      const geo = (o as Partial<InstanceType<typeof T.Mesh>>).geometry
      if (geo && !geo.boundingBox) geo.computeBoundingBox()
      if (geo) all.union(one.copy(geo.boundingBox!).applyMatrix4(from))
      for (const c of o.children) {
        c.updateMatrix()
        add(c, from.clone().multiply(c.matrix))
      }
    }
    add(thing, new T.Matrix4())
    return all
  }
  const angle = (h: Holder, lean: number) => h.tilt + lean + (h.motion?.angle ?? 0)
  const actions = api.registry('interactions')
  api.events.on('interaction:performed', ({ id, ctx }) => {
    if (!ctx.held || (ctx.button ?? 'primary') !== 'primary') return
    const action = actions.get(id)
    const tuning = items.get(ctx.held)?.held
    if (!action?.tool || action.idle || !tuning?.recoil || (action.anim && action.anim !== (tuning.anim ?? 'swing'))) return
    impacts.set(ctx.actor, { id: ctx.held, age: 0 })
  })
  api.services.provide('items:held', {
    stow: (actor, on) => void (on ? stowed.add(actor) : stowed.delete(actor)),
    lean: (actor, radians) => {
      leans.set(actor, radians)
      // Fishing reads the tip immediately after changing the angle.
      const h = actor.view && holders.get(actor.view)
      if (h?.obj) h.obj.rotation.x = angle(h, radians)
    },
    tip(actor, out) {
      const h = actor.view && holders.get(actor.view)
      if (!h?.obj || !h.tip || !h.obj.visible) return false
      h.obj.localToWorld(tipAt.set(...h.tip))
      out.x = tipAt.x
      out.y = tipAt.y
      out.z = tipAt.z
      return true
    },
  })
  /** How the thing in someone's hand is tilted now: to work with it, shown to everyone, or carried. */
  const tiltOf = (e: Entity, id: string): number => {
    const held = items.get(id)?.held
    const act = e.biped?.action?.name
    const skinned = api.render.models.skinned(e.view!) !== null
    if (act === 'present') return shownTilt(skinned ? cfg.shownTilt : cfg.shownTiltRig, held?.tilt ?? 0)
    if (skinned && held?.use !== undefined && act !== undefined && act === (held.anim ?? 'swing')) return held.use
    return held?.tilt ?? 0
  }
  /** Another thing for the hand: it goes for it behind the back, and what it held is seen till then. Not in the middle of a move, nor for one just come into view, nor once it is gone (dropped, eaten): that is seen elsewhere. */
  const fetching = (e: Entity, inv: Inventory, h: Holder, id: string | null, dt: number): boolean => {
    const body = api.render.models.skinned(e.view!)
    if (h.id === id || !stillHas(inv, h.slot, h.id) || !body?.has('draw') || e.biped?.action || !e.view!.visible) {
      h.next = undefined
      return false
    }
    if (h.next !== id) {
      if (h.next === undefined) {
        body.once('draw')
        h.due = body.hit('draw')
      }
      h.next = id
    }
    h.due = (h.due ?? 0) - dt
    if (h.due > 0) return true
    h.next = undefined
    return false
  }
  const heldViews = api.entities.query('inventory', 'view')
  api.render.views?.afterPose?.((dt) => {
    for (const e of heldViews) {
      const h = holders.get(e.view)
      if (h?.palm && h.obj?.visible) stand(e, h, dt)
      const motion = h?.motion
      const hand = h?.obj?.parent
      if (!h?.id || !motion || !hand || !h.obj) continue
      if (!e.view.visible || !h.obj.visible) {
        motion.seen = false
        motion.angle = motion.lag = 0
        impacts.delete(e)
        continue
      }
      hand.getWorldQuaternion(wrist)
      delta.copy(motion.last).invert().multiply(wrist)
      const pitchSpeed = motion.seen && dt > 0 ? (2 * Math.atan2(delta.x * Math.sign(delta.w), Math.abs(delta.w))) / dt : 0
      const tuning = items.get(h.id)?.held
      motion.lag = wristLag(pitchSpeed, tuning?.lag ?? 0, motion.lag, dt)
      motion.last.copy(wrist)
      motion.seen = true
      const impact = impacts.get(e)
      let kick = 0
      if (impact) {
        if (impact.id === h.id && impact.age < 0.45) kick = toolRecoil((impact.age += dt), tuning?.recoil ?? 0)
        else impacts.delete(e)
      }
      motion.angle = motion.lag + kick
      h.obj.rotation.x = angle(h, leans.get(e) ?? 0)
    }
  })
  api.systems.add({
    id: 'heldModel',
    phase: 'render',
    after: ['characters:biped'], // in the hand as it is posed now
    run: ({ dt }) => {
      for (const e of heldViews) {
        const id = heldItem(e.inventory)
        const known = holders.get(e.view)
        const h = known ?? { id: null, tilt: 0 }
        if (!known) holders.set(e.view, h)
        // both hands are on something else
        const busy = !!e.biped?.grip || stowed.has(e)
        if (h.obj) h.obj.visible = !busy
        const finish = e.inventory.equipped === null ? undefined : e.inventory.slots[e.inventory.equipped]?.finish
        if (h.id === id && h.finish === finish && (h.obj || !id)) {
          h.slot = e.inventory.equipped
          if (h.obj && id) {
            h.tilt += (tiltOf(e, id) - h.tilt) * (1 - Math.exp(-dt / cfg.heldTurn))
            h.obj.rotation.x = angle(h, leans.get(e) ?? 0)
          }
          continue
        }
        if (known && fetching(e, e.inventory, h, id, dt)) continue
        h.obj?.removeFromParent()
        h.obj = undefined
        h.tip = undefined
        h.motion = undefined
        h.upright = 0
        h.id = id
        h.slot = e.inventory.equipped
        h.finish = finish
        const def = id ? items.get(id) : undefined
        const model = def?.model
        const hold = def?.held
        const piece = def?.ground?.parcel === true
        // what has a handle or a stem is held by it, the rest lies on the open palm (a rig has only its fist)
        const hand = e.view.getObjectByName(hold?.hang ? 'hangR' : hold?.grip ? 'armR' : 'palmR') ?? e.view.getObjectByName('armR')
        if (!hand || !model) continue
        h.palm = hand.name === 'palmR'
        const holder = new T.Group()
        if (hold?.lag || hold?.recoil) h.motion = { last: new T.Quaternion(), seen: false, lag: 0, angle: 0 }
        holder.name = 'held'
        // The arm lives in rig voxel space (arm → body → scaled rig root): undo the rig scale so the
        // item keeps its own size (models are 1/16 block per voxel), times `heldScale`.
        const rigScale = hand.parent?.parent?.scale.x ?? 1 / 12
        const own = hold?.scale ?? 1
        const size = piece ? 1 / cfg.heldScale : own === 1 && !items.isTagged(id!, '#core:tools') ? cfg.smallScale : own
        const scale = ((1 / 16) * cfg.heldScale * size) / rigScale
        holder.position.set(0, -3.4, 0.4) // the fist, at the end of the arm
        h.tilt = tiltOf(e, id!)
        holder.rotation.set(h.tilt + (leans.get(e) ?? 0), hold?.turn ?? 0, 0)
        const obj = api.render.models.voxel(model, { finish, scale, palette: def?.palette })
        holder.add(obj)
        if (hold?.second !== undefined) {
          const second = new T.Object3D()
          second.name = 'second' // the other hand goes there (the engine's `reach.ts`)
          second.position.y = hold.second * scale
          holder.add(second)
        }
        // Put the grip in the fist (e.g. a shovel by the top of its handle), whatever grid the model is drawn on.
        const grip = hold?.grip
        void api.render.models.info(model).then((info) => {
          if (!info) return
          const place = heldPlace(grip, info, scale)
          obj.scale.setScalar(place.size)
          obj.position.set(place.x, place.y, place.z)
          const box = piece ? drawnBox(obj) : null
          if (box && !box.isEmpty()) {
            // (a sofa is carried as a small copy of it, a vase as it is)
            const at = onPalm(box, rigScale * place.size, cfg.heldPiece)
            holder.scale.setScalar(at.size)
            // (over the bent fingers, not through them)
            const lift = cfg.heldPieceLift / (rigScale * at.size)
            obj.position.set(at.x * place.size, at.y * place.size + lift, at.z * place.size)
          }
          // (still this thing in this hand: the model's size came a moment later)
          if (h.obj === holder) h.tip = heldTip(place, scale, info.pivot, hold?.tip)
        })
        hand.add(holder)
        holder.visible = !busy
        h.obj = holder
      }
    },
  })
}
