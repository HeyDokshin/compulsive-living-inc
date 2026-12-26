/** Every rule of an island over many seeds (part 3 of 4, so that no file takes long). */
import { expect, it } from 'vitest'
import { faultsOfSeeds } from './islandRules'

it('islands 20000…20054 are as islands should be', async () => {
  expect(await faultsOfSeeds(20000, 20054)).toEqual([])
}, 60_000)
