import { MathUtils, PerspectiveCamera, ShaderLib, Vector4 } from 'three'
import { describe, expect, it } from 'vitest'
import { aimAirDots, sizeAirDots, type AirDots } from '@shared/airDots'

describe('dots in the air', () => {
  it("replaces three's own size, which counts in pixels", () => {
    const shader = { ...ShaderLib.points, uniforms: {} } as Parameters<typeof sizeAirDots>[0]
    const dots = { uAirDot: { value: new Vector4() } }
    expect(sizeAirDots(shader, dots)).toBe(true)
    expect(shader.vertexShader).not.toContain('gl_PointSize = size;')
    expect(shader.fragmentShader).toContain('vAirClear')
    expect(shader.uniforms.uAirDot).toBe(dots.uAirDot)
  })

  it('that are lamps in their place are as bright from near', () => {
    const shader = { ...ShaderLib.points, uniforms: {} } as Parameters<typeof sizeAirDots>[0]
    expect(sizeAirDots(shader, { uAirDot: { value: new Vector4() } }, false)).toBe(true)
    expect(shader.fragmentShader).not.toContain('vAirClear')
  })

  it('knows the picture and how far the camera stands from its focus', () => {
    const camera = new PerspectiveCamera(22, 1.6)
    const away = 10.6
    const halfHeight = away * Math.tan(MathUtils.degToRad(11))
    const dots = { uAirDot: { value: new Vector4() } } satisfies AirDots
    aimAirDots(dots, { camera: { halfHeight, camera } as never, pixelsPerBlock: 1334 / (2 * halfHeight) }, 0.2, 0.03)
    const v = dots.uAirDot.value
    expect([v.x, v.y]).toEqual([0.2, 0.03])
    expect(v.z).toBeCloseTo(1334, 3)
    expect(v.w).toBeCloseTo(away, 6)
  })
})
