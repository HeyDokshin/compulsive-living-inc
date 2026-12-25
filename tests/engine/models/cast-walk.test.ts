/** Everyone in the game walks on their own legs: at their own pace one foot or the other stands, whatever clip they borrowed. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Vector3, type Object3D } from 'three'
import { cast } from './cast'

/** How fast they go (blocks/s), and what that is in walking paces (`biped.speed`): the hero's kind, everyone else. */
const HERO = { goes: 2.4, pace: 2.4 }
const VILLAGER = { goes: 1.7, pace: 3.1 }
const DT = 1 / 60

beforeEach(() => {
  // (a constant would give everything three.js makes one and the same id)
  let seed = 7
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
})
afterEach(() => void vi.restoreAllMocks())

it('nobody skates: the slower foot hardly moves, the knees do not snap and the hips do not dive', async () => {
  const all = cast()
  const at = new Vector3()
  for (const id of all.ids) {
    const a = await all.actor(id)
    const { goes, pace } = id.startsWith('player') ? HERO : VILLAGER
    const feet = ['toeL', 'toeR'].map((n) => ({ bone: a.bone(n), x: 0, z: 0 }))
    const knees = ['shinL', 'shinR'].map((n) => ({ bone: a.bone(n), was: a.bone(n).quaternion.clone() }))
    const hips = a.bone('thighL').parent as Object3D
    let slower = 0
    let skating = 0
    let snap = 0
    let low = Infinity
    let high = 0
    const settling = 90
    const frames = 240
    for (let i = 0; i < settling + frames; i++) {
      a.view.position.z += goes * DT
      a.anim.gait(goes / pace, goes)
      a.anim.update(DT, () => 0)
      a.view.updateMatrixWorld(true)
      let least = Infinity
      for (const f of feet) {
        f.bone.getWorldPosition(at)
        least = Math.min(least, Math.hypot(at.x - f.x, at.z - f.z) / DT / goes)
        f.x = at.x
        f.z = at.z
      }
      for (const k of knees) {
        if (i >= settling) snap = Math.max(snap, k.was.angleTo(k.bone.quaternion) / DT)
        k.was.copy(k.bone.quaternion)
      }
      if (i < settling) continue
      slower += least / frames
      if (least > 0.5) skating += 1 / frames
      const y = hips.getWorldPosition(at).y
      low = Math.min(low, y)
      high = Math.max(high, y)
    }
    expect(slower, `${id}: the slower foot, of the body's speed`).toBeLessThan(0.12)
    expect(skating, `${id}: both feet slide`).toBeLessThan(0.05)
    expect(snap, `${id}: a knee, radians a second`).toBeLessThan(60)
    expect((high - low) / high, `${id}: the hips bob`).toBeLessThan(0.22)
    a.anim.dispose()
  }
}, 60_000)
