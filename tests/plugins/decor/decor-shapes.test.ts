/** The models of decor fit what their pieces say of them, so that old islands stand as they stood. */
import { describe, expect, it } from 'vitest'
import { boundsOf, buildMade, keysOf } from '../../../src/engine/models/made'
import type { ModelDef } from '../../../src/engine/models/defs'
import type { PieceDef } from '../../../src/plugins/decor'
import { repoJson5 } from '../../helpers/content'
import { modelsOf } from '../../helpers/models'

const packs = ['decor', 'kitchen', 'stories', 'workshops']
const models = new Map(packs.flatMap(modelsOf).map((m) => [m.id, m]))
const pieces = packs.flatMap((pack) => {
  const raw = repoJson5<PieceDef[] | { entries: PieceDef[] }>(`content/${pack}/decor.pieces.json5`)
  return Array.isArray(raw) ? raw : raw.entries
})
const made = pieces.flatMap((piece) => {
  const model = models.get(piece.model)
  return model?.made ? [[piece.id, piece, model] as const] : []
})
/** Its box in blocks, from where it stands. */
const box = (d: ModelDef) => {
  const { min, max } = boundsOf(buildMade(d.made!, { chars: Object.keys(d.palette) }))
  return { min: min.map((v) => v * d.scale), max: max.map((v) => v * d.scale) }
}

describe('made pieces of decor', () => {
  it('are all that is not a picture of a pack', () => {
    const decor = [...models.values()].filter((m) => m.id.startsWith('decor:') && !m.mesh && !m.made)
    // (the sign is drawn with the other signs)
    expect(decor.map((m) => m.id).filter((id) => id !== 'decor:sign')).toEqual([])
    expect(made.length).toBeGreaterThan(35)
  })

  it.each(made)('%s takes no more floor than its cell, and a hair', (_id, piece, model) => {
    const { min, max } = box(model)
    const [w, d] = piece.size ?? [1, 1]
    expect(Math.max(max[0]!, -min[0]!)).toBeLessThanOrEqual(w / 2 + 0.06)
    expect(Math.max(piece.layer === 'wall' ? 0 : max[2]!, -min[2]!)).toBeLessThanOrEqual(d / 2 + 0.06)
  })

  it.each(made.filter(([, p]) => p.surface))('%s is as high as what stands on it is put (`surface`, also in saves)', (_id, piece, model) => {
    expect(Math.abs(box(model).max[1]! - piece.surface)).toBeLessThan(0.012)
  })

  it.each(made.filter(([, p]) => p.layer === 'wall'))('%s hangs with its back on the wall, half a cell from the middle', (_id, _piece, model) => {
    const { min } = box(model)
    expect(min[2]).toBeGreaterThanOrEqual(0.495)
    expect(min[2]).toBeLessThan(0.53)
  })

  it.each(made)('%s has every colour its variants paint, and every part that moves', (_id, piece, model) => {
    for (const v of piece.variants) expect(Object.keys(v.palette ?? {}).filter((k) => !(k in model.palette))).toEqual([])
    for (const part of piece.parts ?? []) expect(model.palette).toHaveProperty(part.zone)
    for (const part of Object.keys(piece.moves ?? {})) expect(model.made!.parts).toHaveProperty(part)
  })

  it('burn with a fire that shines by day as well', () => {
    const fires = made.flatMap(([, piece, { made: m }]) =>
      Object.entries(piece.moves ?? {})
        .filter(([, move]) => move.as === 'fire')
        .map(([part]) => [...keysOf({ shapes: m!.parts![part]!.shapes, parts: {} })].map((key) => m!.of[key])),
    )
    expect(fires.length).toBeGreaterThan(1)
    expect(new Set(fires.flat())).toEqual(new Set(['flame']))
  })
})
