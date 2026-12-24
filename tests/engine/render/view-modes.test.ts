/** The camera's three views: from above, level with the horizon, and from the eyes of whoever it follows. */
import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { createCameraView } from '../../../src/engine/plugins/api/camera'
import { IsoCamera } from '../../../src/engine/render/IsoCamera'
import { nextView, VIEW_MODES, viewTilt } from '../../../src/engine/render/viewModes'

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
  const view = createCameraView(iso, (fn) => fn)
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
