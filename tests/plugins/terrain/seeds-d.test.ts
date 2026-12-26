/** Every rule of an island over many seeds (part 4 of 4, so that no file takes long). */
import { expect, it } from 'vitest'
import { faultsOfSeeds } from './islandRules'

it('islands 123456…123510 are as islands should be', async () => {
  expect(await faultsOfSeeds(123456, 123510)).toEqual([])
}, 60_000)
