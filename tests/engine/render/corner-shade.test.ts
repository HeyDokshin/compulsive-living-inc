import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { withShare } from '../../../src/engine/render/cornerShade'

it('n8ao still has the line the share of the corners’ shade is put after', () => {
  const lib = readFileSync('node_modules/n8ao/dist/N8AO.js', 'utf8')
  const line = 'finalAo = mix(finalAo, 1.0, fogFactor);'
  expect(lib).toContain(line)
  // the colour it lays the shade on is read before that
  expect(lib.indexOf('vec4 sceneTexel = texture2D(sceneDiffuse')).toBeLessThan(lib.indexOf(line))
  expect(() => withShare('void main() {}')).toThrow()
  expect(withShare(line).match(/sceneTexel\.a/g)).toHaveLength(2)
})
