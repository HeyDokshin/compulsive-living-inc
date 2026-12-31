/**
 * All the characters by one rule: whoever has ears moves them, whoever has a tail wags it, each walks in its own way,
 * the sun shines through thin ears, a nose and a boot shine, a scarf goes on and other colours take. Otherwise a reason stands in tests/helpers/parity.ts.
 */
import { describe, expect, it, vi } from 'vitest'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { kindFinder } from '../../../src/engine/models/skinKinds'
import { cast, EVERYONE } from '../../helpers/cast'
import { repoJson5 } from '../../helpers/content'
import { LIGHT_APART, LOOK_APART, MOVES_APART, SPOTS, type LightAspect, type LookAspect, type MoveAspect } from '../../helpers/parity'

type Skinned = NonNullable<ModelDef['skinned']>
/** (the order of the stuffs in kindFinder) */
const KINDS = ['skin', 'fur', 'hair', 'wool', 'cloth', 'leather', 'metal', 'gloss']
/** A boot is lower than this (blocks). */
const ANKLE = 0.3

const skinned = new Map<string, Skinned>()
for (const pack of new Set(EVERYONE.map((id) => id.split(':')[0])))
  for (const m of repoJson5<{ id: string; skinned?: unknown }[]>(`content/${pack}/models.json5`))
    if (m.skinned) skinned.set(m.id, ModelDefSchema.parse(m).skinned!)

const soft = (s: Skinned, bone: string) => (s.soft ?? []).filter((p) => p.bone === bone)
const MOVES: Record<MoveAspect, (s: Skinned) => boolean> = {
  ears: (s) => soft(s, 'spine005').some((p) => p.twitch),
  tail: (s) => soft(s, 'spine').some((p) => p.wag),
  gait: (s) => !!s.gait && Object.values(s.gait).some((v) => v > 0),
  walk: (s) => !!s.clips?.walk && !!s.clipsFrom,
}
const LIGHT: Record<LightAspect, (s: Skinned) => boolean> = {
  thinEars: (s) => soft(s, 'spine005').some((p) => p.thin ?? p.mirror),
  glossyNose: (s) => !!s.surfaces?.some((q) => q.is === 'gloss'),
  boots: (s) => !!s.surfaces?.some((q) => q.is === 'leather' && (q.from ?? 0) < ANKLE),
}
/** Whose fur (or skin) and at least two of whose clothes take another colour. */
const FUR = ['s', 'h']
const LOOK: Record<LookAspect, (s: Skinned) => boolean> = {
  scarf: (s) => !!s.attachment?.some((a) => a.slot === 'wrap'),
  dyes: (s) => {
    const letters = new Set((s.surfaces ?? []).flatMap((q) => q.dye ?? []))
    return FUR.some((l) => letters.has(l)) && ['t', 'u', 'p', 'a', 'o'].filter((l) => letters.has(l as never)).length >= 2
  },
}

/** Those who go without it, and those with a reason: nobody without a reason, and no reason without somebody. */
function apart<A extends string>(
  aspect: A,
  rules: Record<A, (s: Skinned) => boolean>,
  reasons: Record<string, Partial<Record<A, string>>>,
): [without: string[], excused: string[]] {
  const without = [...skinned].filter(([, s]) => !rules[aspect](s)).map(([id]) => id)
  const excused = Object.keys(reasons).filter((id) => reasons[id]![aspect])
  return [without.sort(), excused.sort()]
}

it('everyone is here', () => {
  expect([...skinned.keys()].sort()).toEqual([...EVERYONE].sort())
})

it.each(Object.keys(MOVES) as MoveAspect[])('what moves by itself is there, or a reason why not: %s', (aspect) => {
  const [without, excused] = apart(aspect, MOVES, MOVES_APART)
  expect(without).toEqual(excused)
})

it.each(Object.keys(LIGHT) as LightAspect[])('what shines and what is thin is told to the light, or a reason why not: %s', (aspect) => {
  const [without, excused] = apart(aspect, LIGHT, LIGHT_APART)
  expect(without).toEqual(excused)
})

it.each(Object.keys(LOOK) as LookAspect[])('a scarf goes on everybody, and other colours, or a reason why not: %s', (aspect) => {
  const [without, excused] = apart(aspect, LOOK, LOOK_APART)
  expect(without).toEqual(excused)
})

describe('fur, clothes and boots keep apart where their colours run together', () => {
  it.each(Object.keys(SPOTS))('%s', (id) => {
    const find = kindFinder(skinned.get(id)!.surfaces!)
    for (const [is, color, y, x, z] of SPOTS[id]!) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number]
      expect(KINDS[find(r, g, b, y, x, z)], `${color} at ${y}, ${x}, ${z}`).toBe(is)
    }
  })
})

it('a move of its own does not take the borrowed ones away', async () => {
  vi.stubGlobal('document', undefined)
  const [boy, osya] = await cast(['player:boy', 'onboarding:osya'], true)
  expect(skinned.get('onboarding:osya')!.moves).toHaveProperty('clap')
  for (const move of Object.keys(skinned.get('player:boy')!.moves!)) expect(osya!.anim.seconds(move), move).toBeCloseTo(boy!.anim.seconds(move)!, 5)
  vi.unstubAllGlobals()
})
