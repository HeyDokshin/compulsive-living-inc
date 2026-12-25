import { describe, expect, it } from 'vitest'
import { aroundObstacle, sampleWaterFlow, waterCharacter, waterCharacterSteps, type WaterObstacle } from '../../../src/engine/render/waterCharacter'
import { createTerrainMaterial, createWaterMaterial } from '../../../src/engine/render/terrainMaterial'
import { ShaderLib, type Material, type WebGLRenderer } from 'three'
import type { WaterKind } from '../../../src/engine/world/places'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const river = (x: number, z: number): WaterKind | null => (x >= 12 ? 'sea' : x >= 1 && z >= 1 && z < 7 ? 'river' : null)
const options = (kind: (x: number, z: number) => WaterKind | null, obstacles: WaterObstacle[] = []) => ({
  levelAt: (x: number, z: number) => (kind(x, z) ? 6 : 0),
  groundAt: (x: number, z: number) => (kind(x, z) ? 5 : 6),
  obstacles,
})
const boulder = { x: 6.5, z: 3.5, radius: 0.65, low: 4.8, high: 6.4 }

describe('visual river current', () => {
  it('has no normal flow into a solid circle and slows directly behind it', () => {
    for (let i = 0; i < 36; i++) {
      const a = (i * Math.PI) / 18,
        x = Math.cos(a),
        z = Math.sin(a)
      const v = aroundObstacle(1, 0, x * 1.00000001, z * 1.00000001, 1)
      expect(v[0] * x + v[1] * z).toBeCloseTo(0, 6)
    }
    expect(aroundObstacle(1, 0, 0.1, 0.1, 1)).toEqual([0, 0])
    expect(aroundObstacle(1, 0, 1.7, 0, 1)[0]).toBeLessThan(aroundObstacle(1, 0, -1.7, 0, 1)[0])
    expect(aroundObstacle(1, 0, -1.2, 0.8, 1)[1]).toBeGreaterThan(0)
    expect(aroundObstacle(1, 0, -1.2, -0.8, 1)[1]).toBeLessThan(0)
    expect(aroundObstacle(1, 0, 8, 0, 1)).toEqual([1, 0])
  })

  it('is worked out in many small steps, to the same end', () => {
    const steps = waterCharacterSteps(15, 8, river, options(river, [boulder]))
    let n = 0
    let step = steps.next()
    for (; !step.done; step = steps.next()) n++
    expect(n).toBeGreaterThan(8 * 6)
    expect(step.value).toEqual(waterCharacter(15, 8, river, options(river, [boulder])))
  })

  it('uses a subcell velocity field that bends around the stone and lets the lee settle', () => {
    const m = waterCharacter(15, 8, river, options(river, [boulder]))
    expect(m.resolution).toBeGreaterThan(1)
    expect(sampleWaterFlow(m, 6.5, 3.5).strength).toBe(0)
    const upstream = sampleWaterFlow(m, 3.5, 3.5)
    const lee = sampleWaterFlow(m, 7.4, 3.5)
    expect(upstream.x).toBeGreaterThan(0.95)
    expect(lee.strength).toBeLessThan(upstream.strength * 0.6)
    expect(sampleWaterFlow(m, 5.9, 4.05).z).toBeGreaterThan(0.08)
    expect(sampleWaterFlow(m, 5.9, 2.95).z).toBeLessThan(-0.08)
    expect(sampleWaterFlow(m, 10.8, 3.5).x).toBeGreaterThan(0.95)
    const res = m.resolution!,
      w = m.sizeX * res
    expect(m.contact![Math.floor(6.5 * res) + Math.floor(3.5 * res) * w]).toBeLessThan(64)
    expect(m.contact![Math.floor(3.5 * res) + Math.floor(3.5 * res) * w]).toBe(255)
  })

  it('ignores obstacles above or below the water plane and never makes a pond flow', () => {
    const noContact = waterCharacter(
      15,
      8,
      river,
      options(river, [
        { ...boulder, low: 6.5, high: 8 },
        { ...boulder, low: 1, high: 3 },
      ]),
    )
    expect(noContact.contact!.filter((n) => n !== 255)).toHaveLength(0)
    expect(sampleWaterFlow(noContact, 6.5, 3.5).strength).toBeCloseTo(1, 1)
    const pond = () => 'pond' as const
    const m = waterCharacter(15, 8, pond, options(pond, [boulder]))
    expect(sampleWaterFlow(m, 6.5, 4.3).strength).toBe(0)
    expect(m.contact!.some((n) => n < 64)).toBe(true)
  })

  it('keeps sea drift local to piles while leaving the open sea to the existing swell', () => {
    const sea = () => 'sea' as const
    const pile = { x: 6.25, z: 3.25, radius: 0.19, low: 3, high: 8 }
    const m = waterCharacter(15, 8, sea, options(sea, [pile]))
    expect(sampleWaterFlow(m, 1.5, 1.5).strength).toBe(0)
    expect(sampleWaterFlow(m, 6.25, 3.25).strength).toBeLessThan(0.05)
    expect(sampleWaterFlow(m, 6.55, 3.5).strength).toBeGreaterThan(0.03)
  })

  it('does not leak flow into an adjacent, disconnected channel', () => {
    const kind = (x: number, z: number): WaterKind | null =>
      z === 1 && x >= 1 && x < 10 ? 'river' : z === 1 && x >= 10 ? 'sea' : z === 3 && x >= 2 && x < 7 ? 'river' : null
    const m = waterCharacter(12, 5, kind, options(kind))
    expect(sampleWaterFlow(m, 4.5, 3.5).strength).toBe(0)
    expect(sampleWaterFlow(m, 4.5, 1.5).x).toBeGreaterThan(0.95)
  })
})

describe('water levels and geometry', () => {
  it('keeps the nearest water type and height on the matching bank, never on tall terraces', () => {
    const kind = (x: number, z: number): WaterKind | null => (x === 1 && z === 2 ? 'pond' : x === 5 && z === 2 ? 'sea' : null)
    const m = waterCharacter(7, 5, kind, {
      levelAt: (x, z) => (kind(x, z) === 'pond' ? 8 : kind(x, z) === 'sea' ? 5 : 0),
      groundAt: (x) => (x < 3 ? 8 : x > 3 ? 5 : 11),
    })
    const at = (x: number, z: number) => Array.from(m.shore!.slice((x + z * 7) * 4, (x + z * 7) * 4 + 3))
    expect(at(1, 2)).toEqual([8, 85, 255])
    expect(at(2, 2)).toEqual([8, 85, 0])
    expect(at(4, 2)).toEqual([5, 255, 0])
    expect(at(3, 2)).toEqual([0, 0, 0])
  })
})

describe('shared surface shader controls', () => {
  it('uses the same flow, contact and shoreline textures in both passes', () => {
    const uniforms = createSceneUniforms()
    const ground = createTerrainMaterial(uniforms),
      water = createWaterMaterial(uniforms)
    const compile = (m: Material, base: typeof ShaderLib.lambert) => {
      const shader = { ...base, uniforms: {} } as Parameters<Material['onBeforeCompile']>[0]
      m.onBeforeCompile(shader, {} as WebGLRenderer)
      return shader
    }
    const a = compile(ground, ShaderLib.lambert),
      b = compile(water, ShaderLib.standard)
    for (const key of ['uWaterMap', 'uShoreMap', 'uContactMap', 'uWaterMapOrigin', 'uSwellOffset'] as const) expect(a.uniforms[key]).toBe(b.uniforms[key])
    expect(b.uniforms.uBobberContact).toBe(uniforms.water.uBobberContact)
    expect(a.fragmentShader).toContain('shoreMemory(swellPhase(vWPos.xz)')
    expect(b.fragmentShader).toContain('washHeight(phase,waterKind)')
    expect(b.fragmentShader).toContain('contact.xy * (1.-ice)')
    expect(b.fragmentShader).toContain('flowDir * (turn * 4.0 * flow)')
    expect(b.fragmentShader).toContain('lip * uFoam * 0.85 * surfFactor')
    ground.dispose()
    water.dispose()
  })
})
