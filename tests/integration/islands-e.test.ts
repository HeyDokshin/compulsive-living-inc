/** Every island is as an island should be, with room for the village, the projects and the boat (part 5 of 6, so that no file takes long). */
import { expect, it } from 'vitest'
import { wrongWith } from '../helpers/roomsOnIsland'

it('islands 123476…123510', async () => {
  expect(await wrongWith(123476, 123510)).toEqual([])
}, 120_000)
