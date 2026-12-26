import { describe, expect, it } from 'vitest'
import { LampCells } from '../../../src/engine/render/lampCells'
import { LampList } from '../../../src/engine/render/lamps'
import { LAMP_DECLS, createWeatherUniforms, lampLight } from '../../../src/engine/render/surfaceWeather'

const settings = { mode: 'clustered' as 'top' | 'all' | 'clustered', most: 16, cells: 48, span: 96, island: 4 }
const lamps = () => {
  const l = new LampList()
  for (let i = 0; i < 20; i++) l.add(100 + i * 6, 12, 50, 1, 0.8, 0.5, 1, 5)
  return l
}

describe("the lamps as the island's materials read them", () => {
  it('listed by cells: the grid, the lamps and where the grid lies reach the uniforms', () => {
    const u = createWeatherUniforms()
    const cells = new LampCells(u)
    cells.update(lamps(), { x: 130, y: 12, z: 50 }, settings, 0.5, true)
    expect(u.uLampGrid.value.w).toBe(2)
    expect(u.uLampGridCount.value).toBe(16)
    expect(u.uLampGrid.value.z).toBeCloseTo(1 / 96, 9)
    expect(u.uLampCells.value!.image.width).toBe(48)
    expect(u.uLampData.value!.image.width).toBe(32)
    expect(u.uLampData.value!.image.height).toBe(2)
    // the first lamp's place, and its colour at half brightness, in the two rows of the texture
    const texels = u.uLampData.value!.image.data as Float32Array
    expect(texels[3]).toBe(5)
    expect(texels[32 * 4]).toBeCloseTo(0.5, 6)
  })

  it('all of them for every pixel (the yardstick), or the old four: the mode says which', () => {
    const u = createWeatherUniforms()
    const cells = new LampCells(u)
    cells.update(lamps(), { x: 130, y: 12, z: 50 }, { ...settings, mode: 'all' }, 1, true)
    expect(u.uLampGrid.value.w).toBe(1)
    cells.update(lamps(), { x: 130, y: 12, z: 50 }, { ...settings, mode: 'top' }, 1, true)
    expect(u.uLampGrid.value.w).toBe(0)
    // by day no lamp is on: the materials are not sent to the grid at all
    cells.update(new LampList(), { x: 130, y: 12, z: 50 }, settings, 1, true)
    expect(u.uLampGrid.value.w).toBe(0)
    // lamps switched off in the graphics settings stay off whichever way they are chosen
    cells.update(lamps(), { x: 130, y: 12, z: 50 }, { ...settings, island: 0 }, 1, true)
    expect(u.uLampGrid.value.w).toBe(0)
    // in a room the island's lamps are not these
    cells.update(lamps(), { x: 130, y: 12, z: 50 }, settings, 1, false)
    expect(u.uLampGrid.value.w).toBe(0)
  })

  it('a grid of another size is made anew, the old textures freed', () => {
    const u = createWeatherUniforms()
    const cells = new LampCells(u)
    cells.update(lamps(), { x: 130, y: 12, z: 50 }, settings, 1, true)
    const old = u.uLampCells.value!
    let freed = false
    old.addEventListener('dispose', () => (freed = true))
    cells.update(lamps(), { x: 130, y: 12, z: 50 }, { ...settings, cells: 32 }, 1, true)
    expect(freed).toBe(true)
    expect(u.uLampCells.value!.image.width).toBe(32)
  })

  it("the shader has the three ways, and a cell's lamps are read from the grid", () => {
    expect(LAMP_DECLS).toContain('uniform highp sampler2D uLampCells;')
    const glsl = lampLight('vWorld', 'n', 'wet')
    expect(glsl).toContain('texture2D(uLampCells, (vWorld.xz - uLampGrid.xy) * uLampGrid.z)')
    expect(glsl).toContain('if (i >= uLampGridCount) break;')
    expect(glsl).toContain('if (i >= uLampCount) break;')
  })
})
