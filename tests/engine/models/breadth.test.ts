import { afterAll, describe, expect, it, vi } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { cast, EVERYONE } from '../../helpers/cast'
import { repoJson5 } from '../../helpers/content'

afterAll(() => void vi.unstubAllGlobals())

describe('the room a character takes', () => {
  it('is what its data says: so far reach the sides and the front of the body as it stands', async () => {
    const defs = new Map(EVERYONE.map((id) => [id.split(':')[0]!, 0])).keys()
    const wide = new Map(
      [...defs].flatMap((p) => repoJson5<{ id: string }[]>(`content/${p}/models.json5`)).map((m) => [m.id, ModelDefSchema.parse(m).skinned?.wide]),
    )
    for (const a of await cast(EVERYONE)) {
      a.play(1.2)
      const body = a.points(undefined, 5).filter((p) => p.y > 0.15 && p.y < 1)
      // (an elbow, a tail's tip may stick out)
      const most = (of: number[]) => of.sort((m, n) => m - n)[Math.floor((of.length - 1) * 0.95)]!
      const said = wide.get(a.id)!
      expect(Math.abs(said.side - most(body.map((p) => Math.abs(p.x)))), `${a.id}: to the side`).toBeLessThan(0.06)
      expect(said.front, `${a.id}: to the front`).toBeGreaterThan(0.2)
      expect(said.front, `${a.id}: to the front`).toBeLessThan(said.side)
    }
  }, 60_000)
})
