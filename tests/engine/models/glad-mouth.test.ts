/** A mouth of the file bent by joy: told from a calm one at a talk's distance, and no horns. */
import { expect, it } from 'vitest'
import { modelsOf, PACKS } from '../../helpers/models'

const MOUTHS = PACKS.flatMap(modelsOf).flatMap(({ id, skinned }) => {
  const { bends, wide = 1 } = skinned?.mouth ?? {}
  return bends ? [[id, (bends.by * bends.glad) / wide] as const] : []
})

it('is asked of those whose mouth is of the file', () => expect(MOUTHS.length).toBeGreaterThan(6))

// (Pip's is a beak: high and hard, its corners go less far, or its back comes out through the cheeks; Kuvshinka the frog's is
// wide as it is, and Klyaksa's is as she was drawn)
const OWN = ['events:pip', 'villagers:kuvshinka', 'villagers:klyaksa']
it.each(MOUTHS.filter(([id]) => !OWN.includes(id)))('its corners go up by as much as a mouth of its width lets them: %s', (_, up) => {
  expect(up).toBeGreaterThan(1.1)
  expect(up).toBeLessThan(1.6)
})
