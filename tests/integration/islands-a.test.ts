/** Every island is as an island should be, with room for the village, the projects and the boat (part 1 of 6, so that no file takes long). */
import { expect, it } from 'vitest'
import { placesLacking, wrongWith } from '../helpers/roomsOnIsland'

it('islands 1…35', async () => {
  expect(await wrongWith(1, 35)).toEqual([])
}, 120_000)

it('have every kind of place stories are set in', async () => {
  for (let seed = 1; seed <= 8; seed++) expect(await placesLacking(seed), `seed ${seed}`).toEqual([])
}, 120_000)
