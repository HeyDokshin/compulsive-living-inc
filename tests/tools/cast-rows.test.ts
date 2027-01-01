/** The rows of characters `npm run shots` compares with the neighbours: who stands in them in a build that has not got everyone yet. */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readSkin } from '../../tools/models/skin_glb.mjs'
import { repoJson5, repoPath } from '../helpers/content'
import { NEIGHBOURS, ROWS, STEP, castRow } from '../../tools/castRows.mjs'

const castOf = (row: string) => ROWS[row]!.cast

describe('a row of characters', () => {
  it('stands between the two neighbours', () => {
    expect(castRow(['events:bruno'], new Set([...NEIGHBOURS, 'events:bruno']))).toEqual({
      figures: ['villagers:bublik', 'events:bruno', 'villagers:pugovka'],
      missing: [],
    })
  })

  it('leaves out, and names, whoever has no model yet', () => {
    expect(castRow(['events:pip', 'events:bruno', 'museum:mira'], new Set([...NEIGHBOURS, 'events:bruno']))).toEqual({
      figures: ['villagers:bublik', 'events:bruno', 'villagers:pugovka'],
      missing: ['events:pip', 'museum:mira'],
    })
  })

  it('leaves room between any two of them, horns and ears too', () => {
    // (`wide` is the body with its arms down; in the file they are held out, so the head is measured above them)
    const half = (id: string) => {
      const [pack, name] = id.split(':') as [string, string]
      const file = repoPath(`content/${pack}/models/${name}.glb`)
      const def = repoJson5<{ id: string; skinned?: { height: number; wide?: { side: number } } }[]>(`content/${pack}/models.json5`).find((m) => m.id === id)
      if (!def?.skinned || !existsSync(file)) throw new Error(`${id} has no model, or no file of it`)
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
    expect(castOf('cast-guests')).toEqual(guests)
    const trades = repoJson5<{ mentor: string }[]>('content/workshops/workshops.trades.json5')
    expect([...castOf('cast-mentors')].sort()).toEqual([...trades.map((t) => t.mentor), 'museum:mira'].sort())
    const everyone = new Set([...castOf('cast-guests'), ...castOf('cast-mentors')])
    for (const row of Object.values(ROWS)) for (const id of row.cast) expect(everyone).toContain(id)
  })
})
