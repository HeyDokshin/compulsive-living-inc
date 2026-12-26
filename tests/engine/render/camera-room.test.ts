import { Object3D, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { CameraController } from '../../../src/engine/render/CameraController'
import type { Entity } from '../../../src/engine/types'

type Args = ConstructorParameters<typeof CameraController>

/** A player in a room of so many blocks across, the camera at `zoom`. */
function inRoom(size: number, zoom: number) {
  const { camera, interior } = EngineConfigSchema.parse({})
  camera.zoom = zoom
  const iso = {
    target: new Vector3(),
    halfWidth: 8,
    halfHeight: 4.5,
    viewYaw: 45,
    targetYaw: 45,
    viewPitch: camera.pitch,
    shotWeight: 0,
    tiltBy() {},
    rotate() {},
    zoomTimes: (f: number) => (camera.zoom = Math.min(camera.maxZoom, Math.max(camera.minZoom, camera.zoom * f))),
    zoomBy: (wheel: number) => iso.zoomTimes(Math.exp(-wheel * camera.zoomSpeed)),
  }
  const input = {
    wheel: 0,
    define() {},
    on() {},
    isDown: () => false,
    look: { x: 0, y: 0 },
    pointer: { y: 0 },
    mouseLook: { locked: false, dx: 0, dy: 0, capture() {}, release() {} },
    consumeWheel: () => input.wheel,
    consumePinch: () => 1,
  }
  const world = { surfaceY: () => 5, voxels: { sizeX: 64, sizeZ: 64 } }
  const cam = new CameraController(
    iso as unknown as Args[0],
    camera,
    input as unknown as Args[2],
    { world: { has: () => true } } as unknown as Args[3],
    world as unknown as Args[4],
    interior,
  )
  cam.insideRoom = () => true
  cam.follow = { transform: { x: 4, y: 8, z: 4, rotY: 0 }, view: new Object3D() } as Entity
  const leave = cam.keepIn({ x0: 0, z0: 0, x1: size, z1: size, y0: 8, y1: 11 })
  const step = () => cam.update({ dt: 1 / 60, alpha: 1 } as Parameters<CameraController['update']>[0])
  return { cam, camera, iso, input, leave, step }
}

it('in a room the wheel goes no farther out than the room fills the picture', () => {
  const { cam, camera, input, step } = inRoom(6.6, 5)
  const fills = cam.roomZoom()!
  input.wheel = 10_000
  step()
  expect(fills).toBeGreaterThan(camera.minZoom)
  expect(camera.zoom).toBeCloseTo(Math.min(fills, camera.maxZoom))
})

it('a window grown wider brings the camera as near again; nearer still is the player’s choice', () => {
  const { cam, camera, iso, step } = inRoom(12, 0)
  iso.halfWidth = 3
  step()
  const narrow = camera.zoom
  iso.halfWidth = 8
  step()
  expect(camera.zoom).toBeGreaterThan(narrow)
  expect(camera.zoom).toBeCloseTo(cam.roomZoom()!)
  camera.zoom = camera.maxZoom
  step()
  expect(camera.zoom).toBe(camera.maxZoom)
})

it('out of the room the zoom is the player’s own again', () => {
  const { camera, leave, step } = inRoom(6.6, 2)
  leave()
  step()
  expect(camera.zoom).toBe(2)
})

it('turned about by hand the room stays as near, and the next room is entered straight', () => {
  const { cam, camera, iso, step } = inRoom(6.6, 0)
  let straight = 0
  Object.assign(iso, { straighten: () => straight++ })
  step()
  const { zoom } = camera
  for (let yaw = 45; yaw <= 405; yaw += 15) {
    iso.targetYaw = yaw
    step()
    expect(camera.zoom).toBe(zoom)
  }
  expect(straight).toBe(0)
  cam.keepIn({ x0: 20, z0: 0, x1: 30, z1: 10, y0: 8, y1: 11 })
  expect(straight).toBe(1)
})
