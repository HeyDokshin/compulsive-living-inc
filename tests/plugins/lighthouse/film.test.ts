/** The pictures of the night fit the screen they are seen on. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setupFilm } from '../../../src/plugins/lighthouse/film'
import { Night } from '../../../src/plugins/lighthouse/nightConfig'
import type { PluginApi } from '../../../src/sdk'

afterEach(() => void vi.unstubAllGlobals())

const cfg = Night.parse({})
/** The picture of everybody on a screen of this size, cut to at once. */
function crowd(innerWidth: number, innerHeight: number, mist = true) {
  vi.stubGlobal('window', { innerWidth, innerHeight })
  const take = { target: { x: 0, y: 0, z: 0 }, zoom: 1, pitch: 0, yaw: 0, end: () => {} }
  let run!: (tick: { dt: number }) => void
  const api = {
    engineConfig: { camera: { viewSize: 24 } },
    render: { camera: { shot: () => take }, weather: { drawsMist: mist } },
    services: { find: () => undefined },
    systems: { add: (s: { run: typeof run }) => void (run = s.run) },
  } as unknown as PluginApi
  setupFilm(api, cfg).show('crowd', { x: 5, y: 8, z: 5 }, { now: true })
  run({ dt: 0.016 })
  return take
}

describe('a picture of the night', () => {
  it('is as it is set on a usual screen', () => {
    const take = crowd(1280, 800)
    expect(take.target.y).toBeCloseTo(8 + cfg.shots.crowd.up)
    expect(take.zoom).toBeCloseTo(cfg.shots.crowd.zoom)
  })
  it('on a phone on its side shows them higher, over the words, by as much of the picture as is set', () => {
    const take = crowd(844, 390)
    expect(take.target.y).toBeCloseTo(8 + cfg.shots.crowd.up - (12 / take.zoom) * cfg.low.raise)
    expect(take.zoom).toBeCloseTo(cfg.shots.crowd.zoom)
  })
  it('on an upright one takes in as much from further off', () => {
    expect(crowd(390, 844).zoom).toBeLessThan(cfg.shots.crowd.zoom / 2)
  })
  it('without mist is nearer and more from above', () => {
    const take = crowd(1280, 800, false)
    expect(take.zoom).toBeCloseTo(cfg.shots.crowd.zoom * cfg.plain.zoom)
    expect(take.pitch).toBeCloseTo(cfg.shots.crowd.pitch + cfg.plain.pitch)
  })
})
