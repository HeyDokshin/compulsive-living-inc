import { describe, expect, it } from 'vitest'
import { TouchGestures, type GestureOut } from '../../../src/engine/input/touch'
import { Input } from '../../../src/engine/input/Input'

function recorder() {
  const log: string[] = []
  let zoom = 1
  let tilted = 0
  const out: GestureOut = {
    point: (x, y) => log.push(`point ${x},${y}`),
    down: () => log.push('down'),
    up: () => log.push('up'),
    pinch: (f) => (zoom *= f),
    twist: (d) => log.push(`twist ${d}`),
    tilt: (dy) => (tilted += dy),
    gesture: () => log.push('gesture'),
  }
  return { log, out, zoom: () => zoom, tilted: () => tilted }
}

describe('touch gestures', () => {
  it('one finger is the left button where it is: tap, or hold and drag', () => {
    const r = recorder()
    const g = new TouchGestures(r.out)
    g.start(1, 10, 20)
    g.move(1, 30, 20)
    g.end(1)
    expect(r.log).toEqual(['point 10,20', 'down', 'point 30,20', 'up'])
  })

  it('a second finger ends the press and pinches: apart is closer', () => {
    const r = recorder()
    const g = new TouchGestures(r.out)
    g.start(1, 100, 100)
    g.start(2, 200, 100)
    expect(r.log).toEqual(['point 100,100', 'down', 'gesture', 'up'])
    g.move(2, 300, 100) // 100 → 200 apart
    expect(r.zoom()).toBeCloseTo(2)
    g.move(2, 150, 100) // 200 → 50
    expect(r.zoom()).toBeCloseTo(0.5)
  })

  it('the finger left after a pinch does nothing until all are up', () => {
    const r = recorder()
    const g = new TouchGestures(r.out)
    g.start(1, 0, 0)
    g.start(2, 100, 0)
    g.end(2)
    g.move(1, 50, 50)
    g.end(1)
    expect(r.log).toEqual(['point 0,0', 'down', 'gesture', 'up'])
    // and a new touch presses again
    g.start(3, 5, 5)
    expect(r.log.slice(-2)).toEqual(['point 5,5', 'down'])
  })

  it('two fingers turned past a step rotate the camera once per step', () => {
    const r = recorder()
    const g = new TouchGestures(r.out, 0.6)
    g.start(1, 0, 0)
    g.start(2, 100, 0)
    // turn the second finger around the first by small steps: 0 → ~0.9 rad
    for (let a = 0.1; a <= 0.9; a += 0.1) g.move(2, Math.cos(a) * 100, Math.sin(a) * 100)
    expect(r.log.filter((l) => l.startsWith('twist'))).toEqual(['twist 1'])
    for (let a = 0.8; a >= -0.85; a -= 0.1) g.move(2, Math.cos(a) * 100, Math.sin(a) * 100)
    expect(r.log.filter((l) => l.startsWith('twist'))).toEqual(['twist 1', 'twist -1', 'twist -1'])
  })

  it('two fingers slid up or down together tilt, without zooming or turning', () => {
    const r = recorder()
    const g = new TouchGestures(r.out)
    g.start(1, 100, 300)
    g.start(2, 200, 310)
    for (let d = 5; d <= 100; d += 5) {
      g.move(1, 100, 300 - d)
      g.move(2, 202, 310 - d)
    }
    expect(r.tilted()).toBeCloseTo(-100)
    expect(r.zoom()).toBe(1)
    expect(r.log.some((l) => l.startsWith('twist'))).toBe(false)
  })

  it('a fast slide heard of one finger at a time is still a tilt', () => {
    const r = recorder()
    const g = new TouchGestures(r.out)
    g.start(1, 100, 300)
    g.start(2, 220, 300)
    g.move(1, 100, 320)
    g.move(2, 220, 320)
    g.move(1, 100, 350)
    g.move(2, 220, 350)
    expect(r.tilted()).toBeCloseTo(50)
    expect(r.zoom()).toBe(1)
  })

  it('a pinch with the hand drifting does not tilt', () => {
    const r = recorder()
    const g = new TouchGestures(r.out)
    g.start(1, 100, 300)
    g.start(2, 200, 300)
    for (let d = 4; d <= 60; d += 4) {
      g.move(1, 100 - d, 300 + d / 4)
      g.move(2, 200 + d, 300 + d / 4)
    }
    expect(r.tilted()).toBe(0)
    expect(r.zoom()).toBeCloseTo(2.2)
  })

  it('cancel lets go of a press', () => {
    const r = recorder()
    const g = new TouchGestures(r.out)
    g.start(1, 1, 1)
    g.cancel()
    expect(r.log).toEqual(['point 1,1', 'down', 'up'])
    expect(g.active).toBe(0)
  })
})

describe('on-screen buttons', () => {
  it('hold an action down like its key: isDown, wasPressed, listeners once', () => {
    const input = new Input()
    input.define('player:use', ['KeyE'], 'player')
    let fired = 0
    input.on('player:use', () => fired++)
    input.hold('player:use', true)
    input.hold('player:use', true) // still held: no second press
    expect(input.isDown('player:use')).toBe(true)
    expect(input.wasPressed('player:use')).toBe(true)
    expect(fired).toBe(1)
    expect(input.device.value).toBe('keyboard') // a mouse can press it too
    input.endTick()
    expect(input.wasPressed('player:use')).toBe(false)
    input.hold('player:use', false)
    expect(input.isDown('player:use')).toBe(false)
  })
})
