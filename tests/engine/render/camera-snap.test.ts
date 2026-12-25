import { Object3D, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { CameraController } from '../../../src/engine/render/CameraController'
import type { Entity } from '../../../src/engine/types'

type Args = ConstructorParameters<typeof CameraController>

describe('the camera after a teleport', () => {
  it('stays with the hero on the next frame, though they were last drawn where they left', () => {
    const iso = { target: new Vector3(), tiltBy() {}, rotate() {}, shotWeight: 0 }
    const mouseLook = { locked: false, dx: 0, dy: 0, capture() {}, release() {} }
    const input = {
      define() {},
      on() {},
      isDown: () => false,
      look: { x: 0, y: 0 },
      pointer: { y: 0 },
      mouseLook,
      consumeWheel: () => 0,
      consumePinch: () => 1,
    }
    const cfg = { focusHeight: 0.5, lookAhead: 0.2, lookAheadSmoothing: 4, followSmoothing: 8 }
    const world = { surfaceY: () => 5, voxels: { sizeX: 64, sizeZ: 64 } }
    const cam = new CameraController(
      iso as unknown as Args[0],
      cfg as Args[1],
      input as unknown as Args[2],
      { world: { has: () => true } } as unknown as Args[3],
      world as unknown as Args[4],
      { frame: { edge: 0.25, safe: 0.6, crop: 0.1, high: 0.8 } } as Args[5],
    )
    const view = new Object3D()
    view.position.set(1200, 5, 1200) // in a room, far off
    cam.follow = { transform: { x: 66.5, y: 8, z: 79.5, rotY: 0 }, view } as Entity
    cam.snap()
    for (let i = 0; i < 3; i++) cam.update({ dt: 1 / 60, alpha: 1 } as Parameters<CameraController['update']>[0])
    expect(iso.target.x).toBeCloseTo(66.5)
    expect(iso.target.z).toBeCloseTo(79.5)
  })
})
