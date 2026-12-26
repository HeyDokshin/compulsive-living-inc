import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { CameraController } from '../../../src/engine/render/CameraController'

type Args = ConstructorParameters<typeof CameraController>
const frame = { dt: 1 / 60, alpha: 1 } as Parameters<CameraController['update']>[0]

/** A camera seen from the eyes, and a browser that hands the mouse over when `grants` (at once, or when told to). */
function rig(grants = true) {
  const looks: Array<[number, number]> = []
  const iso = {
    target: new Vector3(),
    view: 'eye',
    level: false,
    shotWeight: 0,
    tiltBy() {},
    rotate() {},
    lookBy: (turn: number, up: number) => looks.push([turn, up]),
  }
  const mouseLook = {
    locked: false,
    dx: 0,
    dy: 0,
    asks: 0,
    onLost: undefined as undefined | (() => void),
    capture() {
      this.asks++
      if (grants) this.locked = true
    },
    release() {
      this.locked = false
    },
  }
  const fns = new Map<string, () => void>()
  const input = {
    define() {},
    on: (action: string, fn: () => void) => void fns.set(action, fn),
    isDown: () => false,
    look: { x: 0, y: 0 },
    pointer: { x: 0, y: 0 },
    mouseLook,
    consumeWheel: () => 0,
    consumePinch: () => 1,
  }
  const cfg = { eyeLook: 0.2, tiltSpeed: 50, panSpeed: 10, zoom: 4 }
  const world = { surfaceY: () => 5, voxels: { sizeX: 64, sizeZ: 64 } }
  const cam = new CameraController(
    iso as unknown as Args[0],
    cfg as Args[1],
    input as unknown as Args[2],
    { world: { has: () => false } } as unknown as Args[3],
    world as unknown as Args[4],
    {} as Args[5],
  )
  const windows = { open: false }
  cam.busy = () => windows.open
  return { cam, iso, mouseLook, looks, windows, rightButton: () => fns.get('camera:tiltDrag')!() }
}

describe('the mouse in the view from the eyes', () => {
  it('is captured and turns the look; the right button gives the cursor back and takes the mouse again', () => {
    const { cam, mouseLook, looks, rightButton } = rig()
    cam.update(frame)
    expect(mouseLook.locked).toBe(true)
    mouseLook.dx = 100
    mouseLook.dy = -50
    cam.update(frame)
    expect(looks).toEqual([[20, 10]])
    expect([mouseLook.dx, mouseLook.dy]).toEqual([0, 0])
    rightButton()
    cam.update(frame)
    expect(mouseLook.locked).toBe(false) // …and stays free: the cursor was asked for
    rightButton()
    expect(mouseLook.locked).toBe(true)
  })

  it('stays free after Escape until the right button', () => {
    const { cam, mouseLook, rightButton } = rig()
    cam.update(frame)
    mouseLook.locked = false
    mouseLook.onLost!()
    cam.update(frame)
    expect(mouseLook.locked).toBe(false)
    rightButton()
    expect(mouseLook.locked).toBe(true)
  })

  it('is let go while a window is open, even one that opened before the browser handed the mouse over', () => {
    const { cam, mouseLook, windows } = rig()
    cam.update(frame)
    windows.open = true
    cam.update(frame)
    expect(mouseLook.locked).toBe(false)
    // (the browser answers an earlier request now)
    mouseLook.locked = true
    cam.update(frame)
    expect(mouseLook.locked).toBe(false)
    windows.open = false
    cam.update(frame)
    expect(mouseLook.locked).toBe(true)
  })

  it('is asked for once, not every frame, when the browser refuses; and not at all in the other views', () => {
    const { cam, mouseLook, iso } = rig(false)
    for (let i = 0; i < 5; i++) cam.update(frame)
    expect(mouseLook.asks).toBe(1)
    iso.view = 'top'
    cam.update(frame)
    expect(mouseLook.asks).toBe(1)
  })
})
