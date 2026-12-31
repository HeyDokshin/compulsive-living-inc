/** The rows of characters `npm run shots` compares with the neighbours: who stands in them in a build that has not got everyone yet. */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readSkin } from '../../tools/models/skin_glb.mjs'
import { repoJson5, repoPath } from '../helpers/content'
import { NEIGHBOURS, ROWS, STEP, castRow } from '../../tools/castRows.mjs'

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

  it('leaves room between any two of them, horns and ears too', () => {
    // (`wide` is the body with its arms down; in the file they are held out, so the head is measured above them)
    const half = (id: string) => {
      const [pack, name] = id.split(':') as [string, string]
      const file = repoPath(`content/${pack}/models/${name}.glb`)
      const def = repoJson5<{ id: string; skinned?: { height: number; wide?: { side: number } } }[]>(`content/${pack}/models.json5`).find((m) => m.id === id)
      if (!def?.skinned || !existsSync(file)) return 0
      const { position } = readSkin(readFileSync(file))
      const ys = position.filter((_, i) => i % 3 === 1)
      const tall = ys.reduce((a, b) => Math.max(a, b)) - ys.reduce((a, b) => Math.min(a, b))
      const head = ys.reduce((most, y, i) => (y > 0.7 * tall ? Math.max(most, Math.abs(position[i * 3]!)) : most), 0)
      return Math.max(def.skinned.wide?.side ?? 0, (head * def.skinned.height) / tall)
    }
    for (const [name, row] of Object.entries(ROWS)) {
      const halves = [NEIGHBOURS[0], ...row.cast, NEIGHBOURS[1]].map((id) => ({ id, half: half(id) }))
      halves.slice(1).forEach((b, i) => expect(halves[i]!.half + b.half, `${name}: ${halves[i]!.id} and ${b.id}`).toBeLessThan(STEP))
    }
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
