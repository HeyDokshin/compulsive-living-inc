import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { CameraController } from '../../../src/engine/render/CameraController'

type Args = ConstructorParameters<typeof CameraController>
const frame = { dt: 1 / 60, alpha: 1 } as Parameters<CameraController['update']>[0]

/** A camera seen from the eyes, and a browser that hands the mouse over when `grants` (at once, or when told to). */
function rig(grants = true) {
  const looks: Array<[number, number]> = []
  const orbits: Array<[number, number]> = []
  const quarters: number[] = []
  const held = new Set<string>()
  const iso = {
    target: new Vector3(),
    view: 'eye',
    level: false,
    shotWeight: 0,
    tiltBy() {},
    rotate: (way: number) => quarters.push(way),
    lookBy: (turn: number, up: number) => looks.push([turn, up]),
    orbitBy: (turn: number, up: number) => orbits.push([turn, up]),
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
    isDown: (action: string) => held.has(action),
    look: { x: 0, y: 0 },
    onLookEnd: undefined as undefined | (() => void),
    pointer: { x: 0, y: 0 },
    mouseLook,
    consumeWheel: () => 0,
    consumePinch: () => 1,
  }
  const cfg = {
    eyeLook: 0.2,
    eyeStick: 120,
    eyeStickUp: 60,
    turnDrag: 0.25,
    turnStick: 90,
    tiltDrag: 0.2,
    tiltSpeed: 50,
    stickStraight: 0.3,
    panSpeed: 10,
    zoom: 4,
  }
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
  return {
    cam,
    iso,
    mouseLook,
    looks,
    orbits,
    quarters,
    held,
    look: input.look,
    press: (action: string) => fns.get(action)!(),
    windows,
    /** Down and up again between two frames. */
    rightButton: () => {
      fns.get('camera:lookDrag')!()
      input.onLookEnd!()
    },
    /** The button comes up. */
    letGo: () => {
      held.clear()
      input.onLookEnd!()
    },
  }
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

describe('the right stick', () => {
  it('looks around from the eyes, both ways at once, and makes no quarter turns', () => {
    const { cam, looks, orbits, quarters, look, press } = rig()
    Object.assign(look, { x: 1, y: -0.5 })
    press('camera:rotateRight') // (pushed sideways the stick is that button too)
    cam.update(frame)
    expect([quarters, orbits]).toEqual([[], []])
    expect(looks).toHaveLength(1)
    expect(looks[0]![0]).toBeCloseTo(120 / 60)
    expect(looks[0]![1]).toBeCloseTo((0.5 * 60) / 60)
  })

  it('goes round the player from above as freely; the keys still turn by quarters', () => {
    const { cam, iso, looks, orbits, quarters, look, press } = rig()
    iso.view = 'top'
    press('camera:rotateLeft') // the key: the stick is at rest
    Object.assign(look, { x: 1, y: -1 })
    press('camera:rotateRight')
    cam.update(frame)
    expect([quarters, looks]).toEqual([[-1], []])
    expect(orbits).toHaveLength(1)
    expect(orbits[0]![0]).toBeCloseTo(90 / 60)
    expect(orbits[0]![1]).toBeCloseTo(50 / 60)
  })

  it('goes straight when it is pushed almost straight', () => {
    const { cam, iso, orbits, look } = rig()
    iso.view = 'top'
    Object.assign(look, { x: 1, y: 0.2 })
    cam.update(frame)
    Object.assign(look, { x: -0.2, y: 1 })
    cam.update(frame)
    expect(orbits.map(([x, y]) => [Math.sign(x), Math.sign(y)].map((n) => n + 0))).toEqual([
      [1, 0],
      [0, -1],
    ])
  })

  it('leaves the view alone while a window is open, a shot is taken or the title turns', () => {
    const { cam, iso, orbits, look } = rig()
    iso.view = 'top'
    look.x = 1
    cam.still = () => true
    cam.update(frame)
    cam.still = () => false
    iso.shotWeight = 0.5
    cam.update(frame)
    iso.shotWeight = 0
    expect(orbits).toEqual([])
    cam.update(frame)
    expect(orbits).toHaveLength(1)
  })
})

describe('dragging with the right button', () => {
  it('goes round the player and tilts; without the button the mouse turns nothing', () => {
    const { cam, iso, mouseLook, orbits, held, press } = rig()
    iso.view = 'top'
    Object.assign(mouseLook, { dx: 30, dy: 10 })
    cam.update(frame)
    expect(orbits).toEqual([])
    held.add('camera:lookDrag')
    press('camera:lookDrag')
    Object.assign(mouseLook, { dx: 30, dy: 10 })
    cam.update(frame)
    expect(orbits).toEqual([[7.5, -2]])
  })

  it('looks around from the eyes where the mouse is not captured, and asks for nothing when let go', () => {
    const { cam, mouseLook, looks, held, press } = rig(false)
    cam.update(frame)
    held.add('camera:lookDrag')
    press('camera:lookDrag')
    Object.assign(mouseLook, { dx: 100, dy: -50 })
    cam.update(frame)
    expect(looks).toEqual([[20, 10]])
    held.clear()
    cam.update(frame)
    expect(mouseLook.asks).toBe(1)
  })

  it('is no click, and what the mouse went just before a click is no drag', () => {
    const { cam, mouseLook, held, press, letGo } = rig()
    cam.update(frame)
    const button = (before: number, after: number) => {
      mouseLook.dx = before
      press('camera:lookDrag')
      held.add('camera:lookDrag')
      mouseLook.dx += after
      cam.update(frame)
      letGo()
    }
    button(0, 60)
    expect(mouseLook.locked).toBe(true)
    button(60, 0)
    expect(mouseLook.locked).toBe(false) // (at once, in the event: Safari gives the mouse only there)
  })

  it('is no click when the window lost the button, nor when all of it went between two frames', () => {
    const { cam, mouseLook, held, press, letGo } = rig()
    cam.update(frame)
    press('camera:lookDrag')
    held.add('camera:lookDrag')
    held.clear() // (the window went to the back)
    cam.update(frame)
    letGo()
    expect(mouseLook.locked).toBe(true)
    press('camera:lookDrag')
    mouseLook.dx += 60
    letGo()
    expect(mouseLook.locked).toBe(true)
  })
})
