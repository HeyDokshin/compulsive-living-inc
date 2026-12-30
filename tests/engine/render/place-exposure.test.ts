/** Stepping through a door: the eye takes the new place's own light, not a reading still on its way from the old one. */
import type { WebGLRenderer, WebGLRenderTarget } from 'three'
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { Adaptation, exposureTarget } from '../../../src/engine/render/exposure'
import { HdrFX } from '../../../src/engine/render/HdrFX'
import { LuminanceProbe } from '../../../src/engine/render/LuminanceProbe'

const LO = -10
const HI = 4
const ROOM = -4
const SUN = -1.5
type Telling = 'queries' | 'pixel'
const rule = EngineConfigSchema.parse({}).fx.adapt

/**
 * The real probe and eye in HdrFX's own order of a frame (its passes aside), over a GPU `behind` by so many frames. It
 * has only what the way of `telling` needs: queries (a buffer to read, which would wait, is not there to be called), or
 * a pixel behind a fence for Safari (a query, which could hang it for good, is not there).
 */
function picture(telling: Telling, behind = 0) {
  let drawn = 0
  let copied = 0
  let now = 0
  let open: { hit: boolean; at: number } | null = null
  let told = 0
  const queries = {
    ANY_SAMPLES_PASSED: 1,
    QUERY_RESULT_AVAILABLE: 2,
    QUERY_RESULT: 3,
    createQuery: () => ({ hit: false, at: 0 }),
    deleteQuery: () => undefined,
    beginQuery: (_target: number, q: { hit: boolean; at: number }) => {
      open = q
      q.hit = false
      q.at = now
    },
    endQuery: () => void (open = null),
    getQueryParameter: (q: { hit: boolean; at: number }, what: number) => (what === 2 ? now >= q.at + behind : q.hit),
    isContextLost: () => false,
    flush: () => undefined,
  }
  const pixel = {
    TIMEOUT_EXPIRED: 1,
    WAIT_FAILED: 2,
    createBuffer: () => ({}),
    deleteBuffer: () => undefined,
    bindBuffer: () => undefined,
    bufferData: () => undefined,
    readPixels: () => undefined,
    fenceSync: () => ({ at: now, told }),
    deleteSync: () => undefined,
    clientWaitSync: (s: { at: number; told: number }) => {
      ready = s.told
      return now >= s.at + behind ? 0 : 1
    },
    getBufferSubData: (_t: number, _o: number, out: Uint8Array) => out.set([ready >> 8, ready & 255]),
    flush: () => undefined,
  }
  let ready = 0
  const gl = telling === 'pixel' ? pixel : queries
  const probe = new LuminanceProbe(LO, HI, telling === 'pixel')
  // the shaders in short: the scene is shrunk to one brightness, then a bit of it is asked for, or all of it
  const draw = () => {
    const { bit } = (probe.fullscreenMaterial as unknown as { uniforms: Record<string, { value: number }> }).uniforms
    const level = Math.round(((copied - LO) / (HI - LO)) * 1023)
    if (!bit) copied = drawn
    else if (bit.value < 0) told = level
    else if ((level >> bit.value) & 1) open!.hit = true
  }
  const renderer = { setRenderTarget: () => undefined, render: draw, getContext: () => gl } as unknown as WebGLRenderer
  const input = { texture: null } as unknown as WebGLRenderTarget
  const eye = new Adaptation()
  const reads: number[] = []
  probe.onRead = (m) => {
    reads.push(m)
    eye.measured(m, rule)
  }
  const fx = {
    eye,
    probe,
    island: true,
    adapt: (dt: number) => eye.step(dt, rule, rule.gradeSpeed),
    draw: (dt: number) => probe.render(renderer, input, input, dt),
  } as unknown as HdrFX
  const frame = (island: boolean, light: number) => {
    drawn = light
    now++
    HdrFX.prototype.setIsland.call(fx, island, island)
    HdrFX.prototype.render.call(fx, 1 / 60)
  }
  return { eye, reads, frame }
}

describe.each<Telling>(['queries', 'pixel'])('told by %s', (telling) => {
  it.each([0, 1, 5, 14, 15, 16])('out of a dark room into the sun, %i frames after the room was last looked at', (after) => {
    const { eye, reads, frame } = picture(telling)
    for (let i = 0; i <= after; i++) frame(false, ROOM)
    reads.length = 0
    for (let i = 0; i < 3; i++) frame(true, SUN)
    expect(reads[0]).toBeCloseTo(SUN, 1)
    expect(eye.ev).toBeCloseTo(exposureTarget(SUN, rule), 1)
  })

  it('the same with a GPU half a second behind: what it still had to say of the room is not taken for the sun', () => {
    const { eye, reads, frame } = picture(telling, 30)
    for (let i = 0; i < 40; i++) frame(false, ROOM)
    reads.length = 0
    for (let i = 0; i < 35; i++) frame(true, SUN)
    expect(reads[0]).toBeCloseTo(SUN, 1)
    expect(eye.ev).toBeCloseTo(exposureTarget(SUN, rule), 1)
  })

  it('the eye goes on getting used to the light with a GPU that never catches up', () => {
    const { eye, reads, frame } = picture(telling, 20)
    for (let i = 0; i < 60; i++) frame(true, SUN)
    // dusk
    for (let i = 0; i < 240; i++) frame(true, ROOM)
    expect(reads.length).toBeGreaterThan(8)
    expect(eye.ev).toBeCloseTo(exposureTarget(ROOM, rule), 2)
  })
})
