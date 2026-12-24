/** A photo's framing stays where a picture can be taken from, and every filter is one of a kind. */
import { describe, expect, it } from 'vitest'
import { clampPhotoShot, PHOTO_FILTERS } from '../../../src/plugins/hud/photo'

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
