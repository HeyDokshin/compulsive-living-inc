/** Bugs that glow are seen to once the sun is down, whenever that is. */
import { Sprite } from 'three'
import { expect, it } from 'vitest'
import bugs from '../../../src/plugins/bugs'
import { EVEN, ISLAND, sunlit, WINTER, type Sun } from '../../helpers/sunlit'

/** How bright the halo of a firefly by the player is at an hour. */
function firefly(hour: number, sun: Sun): number {
  const { g, systems, drawn } = sunlit(hour, sun)
  const species = { id: 't:firefly', name: 'Светлячок', model: 't:firefly', flap: 0, size: 1, glow: { color: '#d8ff8a', size: 1 } }
  g.services['collection:catalog'] = { pick: (_kind: string, place: string) => (place === 'air' ? species : null), get: () => species }
  g.registry('blocks').register({ id: 'core:grass', tags: ['core:grassland'] } as never, 'test')
  ;(g.api.world as { blockerAt?: unknown }).blockerAt = () => undefined
  g.player(1)
  g.load(bugs as never)
  // (they arrive small and grow for a moment)
  for (let i = 0; i < 40; i++) systems.bugs!({ dt: 0.05 })
  let halo: Sprite | undefined
  for (const o of drawn) o.traverse((x) => void (x instanceof Sprite && (halo ??= x)))
  expect(halo, 'a bug that glows has come').toBeDefined()
  return halo!.material.opacity
}

it('glow by the sun, not by the clock', () => {
  expect(firefly(12, EVEN)).toBe(0)
  expect(firefly(0, EVEN)).toBeGreaterThan(0)
  expect(firefly(17.5, WINTER)).toBeGreaterThan(0)
  expect(firefly(19.5, ISLAND)).toBe(0)
})
