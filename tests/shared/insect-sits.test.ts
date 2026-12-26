import { describe, expect, it } from 'vitest'
import { SittingInsect } from '../../src/shared/insectSits'
import { standIn } from '../helpers/insects'

describe('an insect kept in one place', () => {
  it('turns about on its feet: the body goes round, no planted foot slides', () => {
    const { rig, def, root, toes } = standIn('stag_beetle')
    const sits = new SittingInsect(root as never, def, rig!, 0.4, rig!.scale, false)
    const headings = new Set<number>()
    const put: number[][] = []
    let slip = 0
    for (let i = 0; i < 60 * 30; i++) {
      sits.show(1 / 60, 3, 1, 2)
      toes().forEach((at, k) => {
        const from = put[k]
        if (from && sits.body!.feet.step[k]! < 0) slip = Math.max(slip, Math.hypot(at[0] - from[0]!, at[1] - from[1]!, at[2] - from[2]!))
        else put[k] = at
      })
      headings.add(Math.round(sits.pose.heading * 10))
    }
    expect(headings.size).toBeGreaterThan(6)
    // (drawn at its full size, near twice that of the island: 0.003 there)
    expect(slip).toBeLessThan(0.006)
    expect(Math.hypot(root.position.x - 3, root.position.z - 2)).toBeLessThan(0.05)
  })

  it('sits on a trunk: on the bark, its back out of it, all its feet on it', () => {
    const { rig, def, root, toes } = standIn('stag_beetle')
    const sits = new SittingInsect(root as never, def, rig!, 0, rig!.scale, false)
    const [x, z, thick] = [10, 4, 0.5]
    for (let i = 0; i < 60 * 12; i++) sits.climb(1 / 60, { x, z }, thick, 0.6, 1.5)
    expect(root.position.y).toBeCloseTo(1.5, 1)
    expect(Math.atan2(root.position.x - x, root.position.z - z)).toBeCloseTo(0.6, 1)
    for (const [tx, , tz] of toes()) expect(Math.abs(Math.hypot(tx! - x, tz! - z) - thick)).toBeLessThan(0.05)
  })
})
