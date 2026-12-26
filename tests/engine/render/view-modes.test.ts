/** The camera's three views: from above, level with the horizon, and from the eyes of whoever it follows. */
import { Object3D, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { createCameraView } from '../../../src/engine/plugins/api/camera'
import { CameraController } from '../../../src/engine/render/CameraController'
import { IsoCamera } from '../../../src/engine/render/IsoCamera'
import { nextView, VIEW_MODES, viewTilt } from '../../../src/engine/render/viewModes'
import type { Entity } from '../../../src/engine/types'

const cfg = EngineConfigSchema.parse({}).camera
const camera = () => {
  const iso = new IsoCamera(cfg)
  iso.target.set(30, 5, 40)
  iso.update(1)
  return iso
}
const settle = (iso: IsoCamera) => {
  for (let i = 0; i < 200; i++) iso.update(0.1)
}

it('the views come round one after another', () => {
  expect(VIEW_MODES).toEqual(['top', 'level', 'eye'])
  expect(nextView('top')).toBe('level')
  expect(nextView('level')).toBe('eye')
  expect(nextView('eye')).toBe('top')
})

it('from above is the usual pitch; level tilts as far up as the camera goes', () => {
  expect(viewTilt('top', 30, 8)).toBe(0)
  expect(viewTilt('level', 30, 8)).toBe(22)
  expect(viewTilt('eye', 30, 8)).toBe(0)
  expect(viewTilt('level', 8, 30)).toBe(0)
})

it('level: the camera comes down to its lowest pitch', () => {
  const iso = camera()
  iso.setView('level')
  settle(iso)
  expect(iso.view).toBe('level')
  expect(iso.viewPitch).toBeCloseTo(cfg.minPitch, 1)
  iso.setView('top')
  settle(iso)
  expect(iso.viewPitch).toBeCloseTo(cfg.pitch, 1)
})

it('from the eyes: the camera stands where the head is and looks ahead, level; what it follows stays where it was', () => {
  const iso = camera()
  const before = iso.target.clone()
  iso.setView('eye')
  settle(iso)
  expect(iso.eyeShown).toBeCloseTo(1, 2)
  expect(iso.target.toArray()).toEqual(before.toArray())
  const pos = iso.camera.position
  expect(pos.y).toBeCloseTo(before.y + cfg.eyeHeight, 1)
  expect(Math.hypot(pos.x - before.x, pos.z - before.z)).toBeLessThan(1)
  const looks = iso.camera.getWorldDirection(new Vector3())
  const f = iso.forwardXZ()
  expect(Math.abs(looks.y)).toBeLessThan(0.05)
  expect(looks.x * f.x + looks.z * f.z).toBeGreaterThan(0.99)
  iso.setView('top')
  settle(iso)
  expect(iso.eyeShown).toBeCloseTo(0, 2)
  expect(iso.camera.position.y).toBeGreaterThan(before.y + 5)
})

it('the eyes are `eyeHeight` above what the camera follows, and that is `focusHeight` above the feet', () => {
  const iso = new IsoCamera(cfg)
  const input = {
    define() {},
    on() {},
    isDown: () => false,
    look: { x: 0, y: 0 },
    pointer: { x: 0, y: 0 },
    mouseLook: { locked: false, dx: 0, dy: 0, capture() {}, release() {} },
    consumeWheel: () => 0,
    consumePinch: () => 1,
  }
  type Args = ConstructorParameters<typeof CameraController>
  const world = { surfaceY: () => 5, voxels: { sizeX: 64, sizeZ: 64 } }
  const entities = { world: { has: () => true } }
  const controller = new CameraController(iso, cfg, input as unknown as Args[2], entities as unknown as Args[3], world as unknown as Args[4], {} as Args[5])
  const feet = 5
  controller.follow = { transform: { x: 30, y: feet, z: 30, rotY: 0 }, view: new Object3D() } as Entity
  controller.snap()
  iso.setView('eye')
  for (let i = 0; i < 600; i++) {
    controller.update({ dt: 1 / 60, alpha: 1 } as Parameters<CameraController['update']>[0])
    iso.update(1 / 60)
  }
  expect(iso.camera.position.y - feet).toBeCloseTo(cfg.focusHeight + cfg.eyeHeight, 2)
})

it('in a room and during a shot the camera is the usual one, and comes back to the eyes after', () => {
  const iso = camera()
  iso.setView('eye')
  settle(iso)
  iso.level = true
  settle(iso)
  expect(iso.eyeShown).toBeCloseTo(0, 2)
  iso.level = false
  const shot = iso.take(0.1)
  settle(iso)
  expect(iso.eyeShown).toBeCloseTo(0, 2)
  shot.end(0.1)
  settle(iso)
  expect(iso.eyeShown).toBeCloseTo(1, 2)
})

it('a plugin reads the view and sets it', () => {
  const iso = camera()
  const view = createCameraView(
    iso,
    (fn) => fn,
    () => () => {},
  )
  expect(view.view).toBe('top')
  view.view = 'eye'
  expect(iso.view).toBe('eye')
  expect(view.eyeShown).toBe(iso.eyeShown)
})

it('from the eyes the lens is a wide one, not the far lens of the view from above; it comes back with the view', () => {
  const iso = camera()
  expect(iso.camera.fov).toBe(cfg.fov)
  iso.setView('eye')
  settle(iso)
  expect(cfg.eyeFov).toBeGreaterThan(cfg.fov * 2)
  expect(iso.camera.fov).toBeCloseTo(cfg.eyeFov, 1)
  expect(iso.camera.near).toBe(cfg.eyeNear)
  iso.setView('top')
  settle(iso)
  expect(iso.camera.fov).toBeCloseTo(cfg.fov, 1)
})

it('from the eyes: looking around turns the view freely and tilts it, within its limit', () => {
  const iso = camera()
  iso.setView('eye')
  settle(iso)
  const before = { ...iso.forwardXZ() }
  iso.lookBy(30, 20)
  iso.update(0.016)
  const f = iso.forwardXZ()
  // (at once, no easing: the look follows the hand)
  expect(Math.acos(f.x * before.x + f.z * before.z)).toBeCloseTo(Math.PI / 6, 3)
  settle(iso)
  const looks = iso.camera.getWorldDirection(new Vector3())
  expect(Math.asin(looks.y)).toBeCloseTo((20 * Math.PI) / 180, 2)
  expect((looks.x * f.x + looks.z * f.z) / Math.hypot(looks.x, looks.z)).toBeGreaterThan(0.99)
  iso.lookBy(0, 500)
  expect(iso.eyePitch).toBe(cfg.eyePitchMax)
  iso.lookBy(0, -1000)
  expect(iso.eyePitch).toBe(-cfg.eyePitchMax)
})

it('looking around is for the eyes only; the other views take the nearest quarter and look level again', () => {
  const iso = camera()
  iso.lookBy(30, 20)
  expect([iso.turned, iso.eyePitch]).toEqual([0, 0])
  iso.setView('eye')
  const quarter = iso.quarter
  iso.lookBy(-100, 20)
  expect(iso.targetYaw).toBe(45 + quarter * 90 + 100)
  iso.setView('top')
  expect(iso.quarter).toBe(quarter + 1)
  expect([iso.turned, iso.eyePitch]).toEqual([0, 0])
  expect(iso.targetYaw).toBe(45 + (quarter + 1) * 90)
})

it('from above the camera goes round freely and tilts both ways, within its limits; the keys take the next of the four views', () => {
  const iso = camera()
  settle(iso)
  iso.orbitBy(30, 10)
  iso.update(0.016)
  expect(iso.viewYaw).toBeCloseTo(15, 5) // (at once: it follows the hand)
  settle(iso)
  expect(iso.viewPitch).toBeCloseTo(cfg.pitch - 10, 1)
  iso.orbitBy(0, -500)
  settle(iso)
  expect(iso.viewPitch).toBeCloseTo(cfg.maxPitch, 1)
  iso.orbitBy(0, 500)
  settle(iso)
  expect(iso.viewPitch).toBeCloseTo(cfg.minPitch, 1)
  const { quarter } = iso
  iso.rotate(1)
  expect(iso.targetYaw).toBe(45)
  iso.orbitBy(30, 0)
  iso.rotate(-1)
  expect([iso.targetYaw, iso.quarter]).toEqual([-45, quarter - 1])
})

it('is turned to one of the four views the short way, however it was turned by hand', () => {
  for (let from = 0; from < 4; from++)
    for (const turned of [-60, -30, 0, 30, 60])
      for (let want = 0; want < 4; want++) {
        const iso = camera()
        iso.quarter = from
        iso.orbitBy(-turned, 0)
        const was = iso.targetYaw
        iso.face(want)
        expect((((iso.targetYaw - 45) % 360) + 360) % 360).toBe(want * 90)
        expect(Math.abs(iso.targetYaw - was)).toBeLessThanOrEqual(180)
      }
  const iso = camera()
  iso.orbitBy(-30, 0)
  iso.rotate(0)
  expect(iso.targetYaw).toBe(75)
})

it('a little tilt of the hand does not stop it from looking over a house; tilted to the sky it does', () => {
  const iso = camera()
  iso.groundAt = () => 0
  iso.roofAt = (x, z) => (Math.hypot(x - iso.target.x, z - iso.target.z) > 2 ? iso.target.y + 5 : 0)
  settle(iso)
  const over = iso.viewPitch
  expect(over).toBeGreaterThan(cfg.pitch + 20)
  iso.orbitBy(0, cfg.seeOverTilt / 3)
  settle(iso)
  expect(iso.viewPitch).toBeCloseTo(over, 0)
  iso.orbitBy(0, cfg.seeOverTilt)
  settle(iso)
  expect(iso.viewPitch).toBeLessThan(cfg.pitch)
})

it('a room is entered with one of the four views, turns freely too, and is left looking the way one did', () => {
  const iso = camera()
  iso.orbitBy(-70, 0)
  iso.level = true
  expect(iso.targetYaw).toBe(135)
  iso.level = false
  expect(iso.targetYaw).toBe(115)
  iso.level = true
  iso.orbitBy(20, 15)
  expect([iso.targetYaw, iso.tilt]).toEqual([115, 0]) // (no tilting there)
})

it('during a shot nothing turns, and from the eyes the way round the player is not theirs', () => {
  const iso = camera()
  iso.take(0.1)
  iso.orbitBy(30, 10)
  expect([iso.turned, iso.tilt]).toEqual([0, 0])
  const eyes = camera()
  eyes.setView('eye')
  eyes.orbitBy(30, 10)
  expect([eyes.turned, eyes.eyePitch]).toEqual([0, 0])
})

/** So many degrees looked round with the mouse, settled; `travel` is how far the picture is then seen to turn. */
const lookedRound = (degrees: number) => {
  const iso = camera()
  iso.setView('eye')
  settle(iso)
  for (let i = 0; i < Math.abs(degrees); i++) {
    iso.lookBy(-Math.sign(degrees), 0)
    iso.update(1 / 60)
  }
  const travel = () => {
    let sum = 0
    let was = iso.viewYaw
    for (let i = 0; i < 90; i++) {
      iso.update(1 / 60)
      // (whole turns within a frame are not seen)
      sum += Math.abs(((((iso.viewYaw - was) % 360) + 540) % 360) - 180)
      was = iso.viewYaw
    }
    return sum
  }
  return { iso, travel }
}

it.each([360, 720, -720, 1000])('looked round by %i degrees: a shot or a room is never more than half a turn away', (degrees) => {
  const { iso, travel } = lookedRound(degrees)
  const f = iso.forwardXZ()
  const yaw = ((45 + degrees) * Math.PI) / 180
  // the look itself is where the hand turned it
  expect(f.x * -Math.sin(yaw) + f.z * -Math.cos(yaw)).toBeCloseTo(1, 4)
  const shot = iso.take(0.9)
  shot.yaw = 45
  expect(travel()).toBeLessThanOrEqual(181)
  shot.end(0.7)
  expect(travel()).toBeLessThanOrEqual(181)
  iso.level = true
  expect(travel()).toBeLessThanOrEqual(181)
  iso.level = false
  expect(travel()).toBeLessThanOrEqual(181)
  // and back at the eyes it looks where it looked before
  const back = iso.forwardXZ()
  expect(back.x * f.x + back.z * f.z).toBeCloseTo(1, 2)
})
