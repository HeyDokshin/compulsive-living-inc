/** The rows of characters `npm run shots` compares with the neighbours: who stands in them in a build that has not got everyone yet. */
import { describe, expect, it } from 'vitest'
import { repoJson5 } from '../helpers/content'
import { NEIGHBOURS, ROWS, castRow } from '../../tools/castRows.mjs'

const bruno = { id: 'events:bruno', head: 'events:head_badger', parts: { tail: 'events:tail_tuft' }, colors: { s: '#5a5a64' } }
const pip = { id: 'events:pip', head: 'events:head_penguin', colors: { s: '#3a3a48' } }
const ids = (row: ReturnType<typeof castRow>) => row.figures.map((f) => f.id)

describe('a row of characters', () => {
  it('stands between the two neighbours, in skinned bodies', () => {
    const { figures, missing } = castRow(['events:bruno'], new Set([...NEIGHBOURS, 'events:bruno']), [bruno])
    expect(figures).toEqual([
      { id: 'villagers:bublik', skin: 'villagers:bublik' },
      { id: 'events:bruno', skin: 'events:bruno' },
      { id: 'villagers:pugovka', skin: 'villagers:pugovka' },
    ])
    expect(missing).toEqual([])
  })

  it('shows Bruno made of voxels where the build has no other', () => {
    const { figures, missing } = castRow(['events:bruno'], new Set(NEIGHBOURS), [bruno])
    expect(figures[1]).toEqual({ id: 'events:bruno', palette: { s: '#5a5a64' }, parts: { tail: 'events:tail_tuft', head: 'events:head_badger' } })
    expect(missing).toEqual([])
  })

  it('leaves out, and names, whoever has no body yet', () => {
    const row = castRow(['events:pip', 'events:bruno', 'museum:mira'], new Set([...NEIGHBOURS, 'events:bruno']), [bruno, pip])
    expect(ids(row)).toEqual(['villagers:bublik', 'events:bruno', 'villagers:pugovka'])
    expect(row.missing).toEqual(['events:pip', 'museum:mira'])
  })

  it('knows its neighbours and its guests by the names the content has', () => {
    const skinned = repoJson5<{ id: string; skinned?: unknown }[]>('content/villagers/models.json5').filter((m) => m.skinned)
    expect(skinned.map((m) => m.id)).toEqual(expect.arrayContaining([...NEIGHBOURS]))
    const guests = repoJson5<{ entries: { id: string }[] }>('content/events/events.guests.json5').entries.map((g) => g.id)
    expect(ROWS['cast-guests'].cast).toEqual(guests)
    const everyone = new Set([...ROWS['cast-guests'].cast, ...ROWS['cast-mentors'].cast])
    for (const row of Object.values(ROWS)) for (const id of row.cast) expect(everyone).toContain(id)
  })
})
