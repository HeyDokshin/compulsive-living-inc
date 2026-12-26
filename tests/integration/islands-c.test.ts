/** Every island is as an island should be, with room for the village, the projects and the boat (part 3 of 6, so that no file takes long). */
import { expect, it } from 'vitest'
import { wrongWith } from '../helpers/roomsOnIsland'

it('islands 5000…5034', async () => {
  expect(await wrongWith(5000, 5034)).toEqual([])
}, 120_000)
