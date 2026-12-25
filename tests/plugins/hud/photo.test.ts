/** A photo's framing stays where a picture can be taken from, and every filter is one of a kind. */
import { Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { clampPhotoShot, PHOTO_FILTERS, setupPhotoMode } from '../../../src/plugins/hud/photo'
import { fakeGame } from '../../helpers/fakeApi'

describe('photo mode', () => {
  it('holds the tilt and the zoom within what frames well', () => {
    expect(clampPhotoShot(2, 0.5)).toEqual({ pitch: 10, zoom: 1.8 })
    expect(clampPhotoShot(85, 20)).toEqual({ pitch: 62, zoom: 9.0 })
    expect(clampPhotoShot(30, 4)).toEqual({ pitch: 30, zoom: 4 })
  })

  it('has the plain picture first, and no filter twice', () => {
    expect(PHOTO_FILTERS[0]).toMatchObject({ id: 'natural', css: 'none' })
    const ids = PHOTO_FILTERS.map((f) => f.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(PHOTO_FILTERS.slice(1).every((f) => f.css !== 'none')).toBe(true)
  })
})

describe('the keys of the photo mode', () => {
  /** Photo mode on, over a camera whose shot and pictures a test can look at. */
  function shooting() {
    const page = new EventTarget()
    vi.stubGlobal('window', page)
    vi.stubGlobal('document', { querySelector: () => null })
    const shot = { target: new Vector3(), yaw: 45, pitch: 44, zoom: 4, end: () => {} }
    let pictures = 0
    const g = fakeGame()
    g.api.render = { camera: { shot: () => shot }, snapshot: async () => void pictures++ }
    g.load({ id: 'hud', setup: (api) => setupPhotoMode(api).open() })
    const press = (code: string, mods: object = {}) => {
      const e = Object.assign(new Event('keydown', { cancelable: true }), { code, metaKey: false, ctrlKey: false, altKey: false, repeat: false, ...mods })
      page.dispatchEvent(e)
      return e.defaultPrevented
    }
    return { shot, press, pictures: () => pictures }
  }

  it('turn and zoom, held too; with Cmd, Ctrl or Alt they are the browser’s', () => {
    const { shot, press } = shooting()
    expect(press('KeyA')).toBe(true)
    expect(press('KeyA', { repeat: true })).toBe(true)
    expect(shot.yaw).toBe(15)
    for (const mods of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }])
      for (const code of ['KeyA', 'Equal', 'Enter']) expect(press(code, mods)).toBe(false)
    expect(shot).toMatchObject({ yaw: 15, zoom: 4 })
  })

  it('one press takes one picture, however long it is held (the one that opened the mode takes none)', async () => {
    const { press, pictures } = shooting()
    expect(press('Enter', { repeat: true })).toBe(true)
    await Promise.resolve()
    expect(pictures()).toBe(0)
    press('Enter')
    await vi.waitFor(() => expect(pictures()).toBe(1))
  })
})
