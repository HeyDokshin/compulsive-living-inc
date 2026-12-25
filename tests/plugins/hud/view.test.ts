/** The camera's view button: round the three views, never in a window or during a shot, and from above on a new island. */
import { signal } from '@preact/signals'
import { describe, expect, it } from 'vitest'
import { setupView } from '../../../src/plugins/hud/view'
import type { PluginApi } from '../../../src/sdk'

function hud() {
  const camera = { view: 'top', shotWeight: 0 }
  const modalOpen = signal(false)
  const toasts: string[] = []
  let press = () => {}
  let started = () => {}
  let moved = () => {}
  let draw: () => unknown = () => null
  const interiors = { current: null as string | null, outdoors: false }
  const api = {
    render: { camera },
    interiors,
    input: { action: (id: string) => `hud:${id}`, on: (_k: string, fn: () => void) => void (press = fn), keyLabel: () => 'Y', device: signal('keyboard') },
    ui: { modalOpen, toast: (text: string) => void toasts.push(text), slot: (_slot: string, fn: () => unknown) => void (draw = fn) },
    events: {
      on: (name: string, fn: () => void) => {
        if (name === 'session:started') started = fn
        if (name === 'interior:changed') moved = fn
      },
    },
  } as unknown as PluginApi
  const view = setupView(api)
  const go = (room: string | null, outdoors = false) => {
    Object.assign(interiors, { current: room, outdoors })
    moved()
  }
  /** An island loaded, the player already in a room (or on an islet): nobody tells of a change. */
  const wake = (room: string | null, outdoors = false) => {
    Object.assign(interiors, { current: room, outdoors })
    started()
  }
  return { camera, modalOpen, toasts, view, press: () => press(), start: () => started(), go, wake, shown: () => !!draw() }
}

describe('the camera view button', () => {
  it('goes round the three views and says which it is', () => {
    const h = hud()
    h.press()
    expect([h.camera.view, h.view.mode.value]).toEqual(['level', 'level'])
    h.press()
    expect(h.camera.view).toBe('eye')
    h.press()
    expect(h.camera.view).toBe('top')
    expect(h.toasts).toHaveLength(3)
    expect(new Set(h.toasts).size).toBe(3)
  })

  it('does nothing while a window is open or a shot is on', () => {
    const h = hud()
    h.modalOpen.value = true
    h.press()
    h.modalOpen.value = false
    h.camera.shotWeight = 0.4
    h.press()
    expect(h.camera.view).toBe('top')
    expect(h.toasts).toEqual([])
  })

  it('a new island is seen from above', () => {
    const h = hud()
    h.press()
    h.press()
    h.start()
    expect([h.camera.view, h.view.mode.value]).toEqual(['top', 'top'])
  })

  it('is not shown in a room, where the camera is the room’s own; an islet is out of doors', () => {
    const h = hud()
    expect(h.shown()).toBe(true)
    h.go('house:home')
    expect(h.shown()).toBe(false)
    h.go('expeditions:far_grove', true)
    expect(h.shown()).toBe(true)
    h.go(null)
    expect(h.shown()).toBe(true)
  })

  it('is not there either when the island was loaded in a room (the save was made there): the room never changed', () => {
    const h = hud()
    h.wake('house:home')
    expect(h.shown()).toBe(false)
    h.go(null)
    expect(h.shown()).toBe(true)
    h.wake('expeditions:far_grove', true)
    expect(h.shown()).toBe(true)
  })

  it('its key turns nothing in a room, where nothing would be seen of it till one is outside', () => {
    const h = hud()
    h.go('house:home')
    h.press()
    expect([h.camera.view, h.view.mode.value, h.toasts]).toEqual(['top', 'top', []])
    h.go('expeditions:far_grove', true)
    h.press()
    expect(h.camera.view).toBe('level')
  })
})
