/** Every island is as an island should be, with room for the village, the projects and the boat (part 6 of 6, so that no file takes long). */
import { expect, it } from 'vitest'
import { wrongWith } from '../helpers/roomsOnIsland'

it('islands 777000…777034', async () => {
  expect(await wrongWith(777000, 777034)).toEqual([])
}, 120_000)
