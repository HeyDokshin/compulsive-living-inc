/** How smoothly a character moves: its bones' turns and its soles measured frame by frame (tests/helpers/cast.ts brings it). */
import { Quaternion, Vector3 } from 'three'
import type { FootGround } from '../../src/engine/models/footPlacement'
import type { Actor } from './cast'

export interface Worst {
  bone: string
  value: number
  at: number
}
export interface Motion {
  /** The furthest a bone turned in a frame (radians), and the greatest change of its turning speed (radians/s in one frame). */
  step: Worst
  jolt: Worst
  /** How far a planted sole crept (blocks, all its creeping over one stance added up). */
  slip: number
  jolts: Map<string, Worst>
}

const at = new Vector3()

/** Play `seconds` in frames of `dt`; `each` moves the view and tells the character what to do. */
export function play(a: Actor, seconds: number, dt: number, each: (time: number, dt: number) => void, ground?: FootGround): Motion {
  const was = a.bones.map((b) => b.quaternion.clone())
  const speed = a.bones.map(() => new Vector3())
  const turn = new Quaternion()
  const now = new Vector3()
  const jolts = new Map<string, Worst>()
  const step: Worst = { bone: '', value: 0, at: 0 }
  const feet = ['toeL', 'toeR'].map((n) => ({ bone: a.bone(n), last: new Vector3(), far: 0, stood: false }))
  let slip = 0
  const frames = Math.round(seconds / dt)
  for (let i = 0; i < frames; i++) {
    const time = i * dt
    each(time, dt)
    a.anim.update(dt, ground)
    a.view.updateMatrixWorld(true)
    for (const [k, b] of a.bones.entries()) {
      turn.copy(was[k]!).invert().multiply(b.quaternion)
      if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w)
      const sin = Math.hypot(turn.x, turn.y, turn.z)
      const angle = 2 * Math.atan2(sin, turn.w)
      now.set(turn.x, turn.y, turn.z).multiplyScalar(sin > 1e-9 ? angle / sin / dt : 0)
      if (angle > step.value && i > 0) Object.assign(step, { bone: b.name, value: angle, at: time })
      if (i > 1) {
        const jolt = now.distanceTo(speed[k]!)
        const worst = jolts.get(b.name)
        if (!worst || jolt > worst.value) jolts.set(b.name, { bone: b.name, value: jolt, at: time })
      }
      speed[k]!.copy(now)
      was[k]!.copy(b.quaternion)
    }
    for (const [k, f] of feet.entries()) {
      f.bone.getWorldPosition(at)
      const leg = (a.anim as unknown as { feet: { legs: Array<{ planted: boolean; weight: number }> } | null }).feet?.legs[k]
      const stands = !!ground && !!leg?.planted && leg.weight >= 0.5
      if (stands && f.stood) slip = Math.max(slip, (f.far += Math.hypot(at.x - f.last.x, at.z - f.last.z)))
      else f.far = 0
      f.stood = stands
      f.last.copy(at)
    }
  }
  let jolt: Worst = { bone: '', value: 0, at: 0 }
  for (const w of jolts.values()) if (w.value > jolt.value) jolt = w
  return { step, jolt, slip, jolts }
}
