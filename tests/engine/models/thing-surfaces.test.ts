/** What the voxel things of the game are made of: every colour's surface is named in the pack, none guessed from the colour. */
import { describe, expect, it } from 'vitest'
import type { ModelDef } from '../../../src/engine/models/defs'
import { modelsOf, PACKS } from '../../helpers/models'

/** Skin, fur and what is worn: drawn by rigs, without surfaces. */
const BODY = /:(chibi_|head_|\w+_(head|body|arm_[lr])$)/
/** Fish and insects, plants of the beds: they have looks of their own. */
const LIVING = ['collection', 'farm', 'garden', 'weeds']
/** Not named yet; the list may only get shorter. */
const LATER = ['decor:sign', 'lighthouse:marker', 'onboarding:sign', 'projects:greenhouse', 'projects:pier', 'projects:stake', 'quests:board']

/** The colours a thing uses that nothing names. */
const guessed = (d: ModelDef) => {
  const used = new Set((d.layers ?? []).flat().join('').replaceAll('.', ''))
  return [...used].filter((c) => !d.surface?.[c] && !d.glow?.[c] && !d.fabric?.keys[c])
}
/** Balls, plants and stretched cloth are not made of boards and plates. */
const isThing = (d: ModelDef) => !!d.layers && !d.sdf && !d.round && !d.plant && !d.canvas && !d.face && !BODY.test(d.id)

describe('what voxel things are made of', () => {
  const things = PACKS.filter((p) => !LIVING.includes(p))
    .flatMap(modelsOf)
    .filter(isThing)

  it.each(things.filter((d) => !LATER.includes(d.id)).map((d) => [d.id, d] as const))('%s names every surface', (_, d) => {
    expect(guessed(d)).toEqual([])
  })

  it('names no colour that is not there', () => {
    expect(
      things.flatMap((d) =>
        Object.keys(d.surface ?? {})
          .filter((c) => !(c in d.palette))
          .map((c) => `${d.id} ${c}`),
      ),
    ).toEqual([])
  })
})
