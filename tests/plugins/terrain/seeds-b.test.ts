/** Every rule of an island over many seeds (part 2 of 4, so that no file takes long). */
import { expect, it } from 'vitest'
import { faultsOfSeeds } from './islandRules'

it('islands 1000…1054 are as islands should be', async () => {
  expect(await faultsOfSeeds(1000, 1054)).toEqual([])
}, 60_000)
