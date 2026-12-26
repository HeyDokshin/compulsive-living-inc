import { describe, expect, it } from 'vitest'
import { MouseLook, type LockHost } from '../../../src/engine/input/mouseLook'

/** A page and a picture that hand the mouse over when asked, as a browser does after a click. */
function page(grants = true) {
  const host = Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown,
    exitPointerLock() {
      host.pointerLockElement = null
      host.dispatchEvent(new Event('pointerlockchange'))
    },
  })
  const target = {
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 800, height: 600 }),
    requestPointerLock() {
      if (!grants) return Promise.reject(new Error('no gesture'))
      host.pointerLockElement = target
      host.dispatchEvent(new Event('pointerlockchange'))
      return Promise.resolve()
    },
  }
  const pointer = { x: 7, y: 9, inside: false, movedAt: -Infinity }
  const look = new MouseLook(pointer)
  const stop = look.attach(target as unknown as HTMLElement, host as LockHost)
  return { host, look, pointer, stop }
}

describe('the mouse captured to look around', () => {
  it('gathers its movement and keeps the pointer in the middle of the picture', () => {
    const { look, pointer } = page()
    expect(look.moved({ movementX: 5, movementY: 5 })).toBe(false) // free: the cursor's own business
    look.capture()
    expect(look.locked).toBe(true)
    expect([pointer.x, pointer.y, pointer.inside]).toEqual([500, 350, true])
    expect(look.moved({ movementX: 12, movementY: -3 })).toBe(true)
    look.moved({ movementX: 4, movementY: 1 })
    expect([look.dx, look.dy]).toEqual([16, -2])
    expect([pointer.x, pointer.y]).toEqual([500, 350])
  })

  it('gathers a drag too, by the cursor where the browser tells no movement, and nothing of it once captured', () => {
    const { look } = page()
    look.dragFrom({ clientX: 100, clientY: 100 })
    look.dragged({ clientX: 110, clientY: 95, movementX: 0, movementY: 0 })
    look.dragged({ clientX: 110, clientY: 95, movementX: 3, movementY: 0 }) // (at the edge of the screen the cursor stands)
    expect([look.dx, look.dy]).toEqual([13, -5])
    look.capture()
    look.dragged({ clientX: 200, clientY: 200, movementX: 5, movementY: 5 })
    expect([look.dx, look.dy]).toEqual([0, 0])
  })

  it('tells when the browser took the mouse back (Escape), not when it was given back', () => {
    const { host, look } = page()
    let lost = 0
    look.onLost = () => lost++
    look.capture()
    look.release()
    expect([look.locked, lost]).toEqual([false, 0])
    look.capture()
    host.exitPointerLock()
    expect([look.locked, lost]).toEqual([false, 1])
  })

  it('stays free when the browser refuses, and lets go when the game closes', async () => {
    const refused = page(false)
    refused.look.capture()
    await Promise.resolve()
    expect(refused.look.locked).toBe(false)
    const { look, stop } = page()
    look.capture()
    stop()
    expect(look.locked).toBe(false)
  })
})
