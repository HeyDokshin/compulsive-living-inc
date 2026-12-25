/** Stepping through a door: the eye takes the new place's own light, not a reading still on its way from the old one. */
import type { WebGLRenderer, WebGLRenderTarget } from 'three'
import { expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { Adaptation, exposureTarget, meanLogLuminance } from '../../../src/engine/render/exposure'
import { HdrFX } from '../../../src/engine/render/HdrFX'
import { LuminanceProbe } from '../../../src/engine/render/LuminanceProbe'

const LO = -10
const HI = 4
const ROOM = -4
const SUN = -1.5
const rule = EngineConfigSchema.parse({}).fx.adapt

/** The real probe and eye in HdrFX's own order of a frame (its passes aside), over a GPU that gives back what was copied. */
function picture() {
  let drawn = 0
  let copied = 0
  const gl = {
    TIMEOUT_EXPIRED: 6,
    WAIT_FAILED: 7,
    createBuffer: () => ({}),
    bindBuffer: () => undefined,
    bufferData: () => undefined,
    flush: () => undefined,
    deleteSync: () => undefined,
    deleteBuffer: () => undefined,
    fenceSync: () => ({}),
    clientWaitSync: () => 8,
    readPixels: () => void (copied = drawn),
    getBufferSubData: (_target: number, _offset: number, out: Uint8Array) => {
      const v = ((copied - LO) / (HI - LO)) * 255
      for (let i = 0; i < out.length; i += 4) {
        out[i] = Math.floor(v)
        out[i + 1] = Math.round((v % 1) * 255)
      }
    },
  }
  const renderer = { setRenderTarget: () => undefined, render: () => undefined, getContext: () => gl } as unknown as WebGLRenderer
  const input = { texture: null } as unknown as WebGLRenderTarget
  const probe = new LuminanceProbe(LO, HI)
  const eye = new Adaptation()
  const reads: number[] = []
  probe.onRead = (px, w, h) => {
    const m = meanLogLuminance(px, w, h, LO, HI, rule.centre)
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
    HdrFX.prototype.setIsland.call(fx, island, island)
    HdrFX.prototype.render.call(fx, 1 / 60)
  }
  return { eye, reads, frame }
}

it.each([0, 1, 5, 14, 15, 16])('out of a dark room into the sun, %i frames after the room was last looked at', (after) => {
  const { eye, reads, frame } = picture()
  for (let i = 0; i <= after; i++) frame(false, ROOM)
  reads.length = 0
  for (let i = 0; i < 3; i++) frame(true, SUN)
  expect(reads[0]).toBeCloseTo(SUN, 1)
  expect(eye.ev).toBeCloseTo(exposureTarget(SUN, rule), 1)
})
