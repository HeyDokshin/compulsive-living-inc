/**
 * The frame budgets of the quality walk (tests/e2e/quality.e2e.ts, played on GitHub only): a pass is part of its
 * frame, so its limit says something only while it is below the frame's.
 */
import JSON5 from 'json5'
import { expect, it } from 'vitest'
import { repoText } from '../helpers/content'

const walk = repoText('tests/e2e/quality.e2e.ts')
type Cost = { calls: number; triangles: number }
type Budget = Cost & { shadows: Cost; scene: Cost }

const literal = /const BUDGETS = (\{[\s\S]*?\n\}) as const/.exec(walk)?.[1] ?? '{}'
const budgets = JSON5.parse<Record<string, Record<string, Budget>>>(
  literal.replace(/(\d)_(?=\d)/g, '$1').replace(/pass\((\d+), (\d+)\)/g, '{ calls: $1, triangles: $2 }'),
)

it('every pass can go over its limit before the frame goes over the whole', () => {
  const dead: string[] = []
  let read = 0
  for (const [level, places] of Object.entries(budgets))
    for (const [place, budget] of Object.entries(places))
      for (const pass of ['shadows', 'scene'] as const)
        for (const what of ['calls', 'triangles'] as const) {
          read++
          if (budget[pass][what] >= budget[what]) dead.push(`${level} ${place}, ${pass} ${what}: ${budget[pass][what]} of ${budget[what]}`)
        }
  expect(read).toBe(3 * 2 * 2 * 2)
  expect(dead).toEqual([])
})

it('the passes are looked at before the whole: the failure names the one that grew', () => {
  const body = /function within\([\s\S]*?\n\}/.exec(walk)?.[0] ?? ''
  expect(body.indexOf('cost.passes[name].triangles')).toBeGreaterThan(0)
  expect(body.indexOf('cost.passes[name].triangles')).toBeLessThan(body.indexOf('cost.triangles'))
})
