import { describe, expect, it } from 'vitest'
import {
  DepthTexture,
  DirectionalLight,
  LessEqualCompare,
  PerspectiveCamera,
  PointLight,
  Vector2,
  Vector3,
  type Vector4,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'
import { HazeEffect } from '../../../src/engine/render/HazeEffect'
import { airInFront } from '../../../src/engine/render/volume'
import { mistAt, type MistLook } from '../../../src/engine/render/mist'

describe('ground mist', () => {
  const look: MistLook = { top: 0.5, falloff: 2, near: 0.2, range: 12, most: 0.7 }

  it('is nowhere without mist', () => {
    for (const h of [-2, 0, 5]) for (const d of [-10, 0, 40]) expect(mistAt(h, d, 0, look)).toBe(0)
  })

  it('lies low: thinner with height, even below its top', () => {
    expect(mistAt(0, 10, 1, look)).toBeCloseTo(mistAt(0.4, 10, 1, look), 6)
    expect(mistAt(2, 10, 1, look)).toBeLessThan(mistAt(0.5, 10, 1, look))
    expect(mistAt(6, 10, 1, look)).toBeLessThan(mistAt(2, 10, 1, look))
  })

  it('thickens with distance, the hero stays clear', () => {
    expect(mistAt(0, 10, 1, look)).toBeGreaterThan(mistAt(0, 0, 1, look))
    expect(mistAt(0, 30, 1, look)).toBeGreaterThan(mistAt(0, 10, 1, look))
    expect(mistAt(0, -8, 1, look)).toBeCloseTo(0.2 * 0.7, 6)
  })

  it('never hides everything', () => {
    expect(mistAt(-5, 1e4, 1, look)).toBeLessThanOrEqual(0.7)
    expect(mistAt(-5, 1e4, 3, look)).toBeLessThanOrEqual(0.7)
  })

  it('does not get into a room', () => {
    const haze = new HazeEffect()
    haze.setMist(1, look, true)
    expect(haze.uniforms.get('mist')!.value).toBe(1)
    haze.setMist(1, look, false)
    expect(haze.uniforms.get('mist')!.value).toBe(0)
  })
})

describe('experimental sun volume', () => {
  it('leaves the base shader free of the march and its extra sampler', () => {
    const effect = new HazeEffect()
    expect(effect.getFragmentShader()).not.toContain('scatterSun')
    expect(effect.uniforms.has('volumeDepth')).toBe(false)
  })

  it('binds the current raw depth only while available, including after a resize', () => {
    const sun = new DirectionalLight()
    sun.castShadow = true
    const effect = new HazeEffect(sun)
    const depth = effect.uniforms.get('volumeDepth')!
    effect.update()
    expect(depth.value).toBeNull()
    sun.shadow.map = new WebGLRenderTarget(16, 16)
    sun.shadow.map.depthTexture = new DepthTexture(16, 16)
    effect.update()
    expect(depth.value).toBe(sun.shadow.map.depthTexture)
    sun.shadow.map.depthTexture.compareFunction = LessEqualCompare
    effect.update()
    expect(depth.value).toBeNull()
    sun.shadow.map.depthTexture = new DepthTexture(32, 32)
    effect.update()
    expect(depth.value).toBe(sun.shadow.map.depthTexture)
    sun.castShadow = false
    effect.update()
    expect(depth.value).toBeNull()
    sun.dispose()
  })
})

describe('the air before the focus', () => {
  it('is clear in a close-up and whole from afar, with no step between', () => {
    expect(airInFront(10.6, 11, 22)).toBe(0)
    expect(airInFront(24, 11, 22)).toBe(1)
    let last = 0
    for (let d = 10; d <= 23; d += 0.5) {
      const k = airInFront(d, 11, 22)
      expect(k).toBeGreaterThanOrEqual(last)
      expect(k - last).toBeLessThan(0.08)
      last = k
    }
  })

  it('follows how far the camera stands from what it looks at', () => {
    const haze = new HazeEffect()
    const camera = new PerspectiveCamera()
    haze.setFront(11, 22)
    haze.setFocus(10, 0, camera)
    expect(haze.uniforms.get('volumeFront')!.value).toBe(0)
    haze.setFocus(30, 0, camera)
    expect(haze.uniforms.get('volumeFront')!.value).toBe(1)
  })
})

describe('the glow of a lamp in the haze', () => {
  it('clears the local scattering volume on room exit or when the light goes dark', () => {
    const effect = new HazeEffect(new DirectionalLight())
    const lamp = new PointLight(0xffcc88, 1, 4)
    const sphere = effect.uniforms.get('lampSphere')!.value
    effect.setLamp(lamp, 0.01)
    expect(sphere.w).toBe(2)
    effect.setLamp(undefined, 0.01)
    expect(sphere.w).toBe(0)
    lamp.intensity = 0
    effect.setLamp(lamp, 0.01)
    expect(sphere.w).toBe(0)
  })
})

describe('half resolution light buffers', () => {
  it('rounds odd dimensions up and does not draw a sun pass at night', () => {
    const sun = new DirectionalLight()
    sun.castShadow = true
    sun.shadow.map = new WebGLRenderTarget(16, 16)
    sun.shadow.map.depthTexture = new DepthTexture(16, 16)
    const haze = new HazeEffect(sun)
    const target = new WebGLRenderTarget(901, 603)
    const sizes: number[][] = []
    const renderer = { setRenderTarget: (t: typeof target) => sizes.push([t.width, t.height]), render: () => {} } as unknown as WebGLRenderer
    haze.setDepthTexture(new DepthTexture(901, 603))
    haze.update(renderer, target)
    expect(sizes).toHaveLength(0)
    haze.setSunShafts(1, 1, 1, 1, 0, 0.1, 0)
    haze.update(renderer, target)
    // the march, and the mean over its pattern: across, then up
    expect(sizes).toEqual([
      [451, 302],
      [451, 302],
      [451, 302],
    ])
    haze.dispose()
    sun.dispose()
    target.dispose()
  })
})

describe('haze over the open sea', () => {
  const roll = { uCurve: { value: 0.02 }, uCurveCenter: { value: new Vector3(0, 0, 4) }, uCurveDir: { value: new Vector2(0, -1) } }
  /** What the haze knows of the sea from an eye at this height (the sea at 1). */
  const seen = (y: number, level: number | null = 1) => {
    const camera = new PerspectiveCamera(40, 1, 0.1, 100)
    camera.position.set(0, y, 10)
    camera.updateMatrixWorld()
    const haze = new HazeEffect()
    haze.setFocus(10, 0, camera)
    haze.setSea(level, roll)
    return (haze.uniforms.get('seaRoll')!.value as Vector4).toArray()
  }

  it('knows how high the eye is over the rolled sea, and how far before its crest', () => {
    const [over, along, curve, is] = seen(6)
    expect(is).toBe(1)
    expect(along).toBeCloseTo(-6)
    expect(over).toBeCloseTo(5 + 0.02 * 36)
    expect(curve).toBe(0.02)
  })

  it('is off where there is no sea, and with the eye under the water', () => {
    expect(seen(6, null)[3]).toBe(0)
    expect(seen(-2)[3]).toBe(0)
  })
})
