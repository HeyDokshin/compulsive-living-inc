import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { AddEquation, CustomBlending, MeshStandardMaterial, NormalBlending, ReverseSubtractEquation } from 'three'
import { hideShade, withShare } from '../../../src/engine/render/cornerShade'

it('n8ao still has the line the share of the corners’ shade is put after', () => {
  const lib = readFileSync('node_modules/n8ao/dist/N8AO.js', 'utf8')
  const line = 'finalAo = mix(finalAo, 1.0, fogFactor);'
  expect(lib).toContain(line)
  // the colour it lays the shade on is read before that
  expect(lib.indexOf('vec4 sceneTexel = texture2D(sceneDiffuse')).toBeLessThan(lib.indexOf(line))
  expect(() => withShare('void main() {}')).toThrow()
  expect(withShare(line).match(/sceneTexel\.a/g)).toHaveLength(2)
})

it('water takes the shade of its bed out of the picture, only while the pass reads the share', () => {
  const water = new MeshStandardMaterial({ transparent: true })
  hideShade(water, true, 2)
  expect(water.blending).toBe(CustomBlending)
  // the share under it less twice its opacity; its colour blends as before
  expect([water.blendEquation, water.blendEquationAlpha, water.blendAlpha]).toEqual([AddEquation, ReverseSubtractEquation, 2])
  const version = water.version
  // nobody puts the alpha back to 1 then: the water would come out white
  hideShade(water, false, 2)
  expect(water.blending).toBe(NormalBlending)
  hideShade(water, true, 0)
  expect(water.blending).toBe(NormalBlending)
  expect(water.version, 'no recompile').toBe(version)
})
