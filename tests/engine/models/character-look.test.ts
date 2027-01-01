/** The knobs of `render.characters` on their way to who draws and moves characters: the light on them, and the wind. */
import { afterEach, describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { applyCharacterLook } from '../../../src/engine/render/look'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { WIND_DIR } from '../../../src/engine/render/wind'

const open: ModelLibrary[] = []
afterEach(() => {
  for (const lib of open.splice(0)) lib.dispose()
})

/** A library with these knobs turned, as the game does it. */
function turned(knobs: object, feet = { strength: 0 }) {
  const lib = new ModelLibrary(createSceneUniforms(), new Registry('models', ModelDefSchema), new Registry('rigs', RigDefSchema))
  open.push(lib)
  applyCharacterLook(lib.uniforms, lib, { batches: {}, worn: {}, feet } as never, EngineConfigSchema.parse({ render: { characters: knobs } }).render)
  return lib
}

it('every knob of the light on characters reaches its uniform', () => {
  const knobs = ['rim', 'rimBack', 'sheen', 'bump', 'shade', 'fill', 'fillFeet', 'fillDark', 'rimSun', 'rimLamp', 'earGlow', 'furWind'] as const
  // (each its own number, none of them the default)
  const values = Object.fromEntries(knobs.map((knob, i) => [knob, (i + 1) / 32]))
  const lib = turned(values)
  lib.updateFur(20, 1 / 60, true)
  const { plush } = lib.uniforms
  const told = Object.fromEntries(Object.entries(plush).map(([name, u]) => [name[1]!.toLowerCase() + name.slice(2), u.value]))
  // (all of them: a new uniform is a new knob here)
  expect(told).toEqual(values)
})

it('the shade under the feet is as strong, in the sun and beside the round one, as its knobs say', () => {
  const feet = { strength: 0 }
  turned({ footShade: 0.21, footShadeSun: 0.12, footShadeRound: 0.55 }, feet)
  expect(feet).toEqual({ strength: 0.21, sunTakes: 0.12, round: 0.55 })
})

describe('the wind on characters', () => {
  const wind = (lib: ModelLibrary) => {
    const { windX, windZ } = lib.skinned.blending
    return { ears: Math.hypot(windX, windZ), fur: lib.uniforms.plush.uFurWind.value }
  }

  it("is the island's, times its knobs, and blows where the gusts go", () => {
    const lib = turned({ softWind: 0.5, furWind: 0.8 })
    lib.uniforms.style.uWind.value = 1.6
    lib.uniforms.style.uTime.value = 7
    lib.updateFur(20, 1 / 60, true)
    expect(wind(lib).ears).toBeCloseTo(0.8)
    expect(wind(lib).fur).toBe(0.8)
    const { windX, windZ, windTime, windWave } = lib.skinned.blending
    expect(windX * WIND_DIR[0] + windZ * WIND_DIR[1]).toBeCloseTo(0.8)
    expect(windTime).toBe(7)
    expect(windWave).toBe(lib.uniforms.style.uGust.value)
  })

  it('is not in a room, and a portrait is taken in one', () => {
    const lib = turned({})
    lib.updateFur(20, 1 / 60, true)
    expect(wind(lib)).toEqual({ ears: expect.closeTo(1) as number, fur: 1 })
    lib.updateFur(20, 1 / 60, false)
    expect(wind(lib)).toEqual({ ears: 0, fur: 0 })
    lib.updateFur(20, 1 / 60, true)
    lib.updateFur(20) // (as portraits ask for their fur)
    expect(wind(lib)).toEqual({ ears: 0, fur: 0 })
  })

  it('is off at 0', () => {
    const lib = turned({ softWind: 0, furWind: 0 })
    lib.updateFur(20, 1 / 60, true)
    expect(wind(lib)).toEqual({ ears: 0, fur: 0 })
  })
})
