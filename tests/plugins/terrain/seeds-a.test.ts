/** Every rule of an island over many seeds (part 1 of 4, so that no file takes long). */
import { expect, it } from 'vitest'
import { faultsOfSeeds } from './islandRules'

it('islands 100…154 are as islands should be', async () => {
  expect(await faultsOfSeeds(100, 154)).toEqual([])
}, 60_000)
