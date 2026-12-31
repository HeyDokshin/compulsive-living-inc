import { afterAll, describe, expect, it, vi } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { createModelsApi } from '../../../src/engine/plugins/api/models'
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

  it('is as much more for one of a larger scale, and the same record every time it is asked', () => {
    const wide = { side: 0.4, front: 0.3 }
    const models = createModelsApi({ modelLibrary: { skinned: { wide: () => wide } } } as never, (undo) => undo)
    const of = (scale?: number) => models.breadth({ shape: 'skinned', ref: 'a:b', scale })
    expect(of()).toBe(wide)
    expect(of(1)).toBe(wide)
    const large = of(1.5)!
    expect(large.side).toBeCloseTo(0.6)
    expect(large.front).toBeCloseTo(0.45)
    expect(of(1.5)).toBe(large)
    expect(of(0.5)!.side).toBeCloseTo(0.2)
    expect(models.breadth({ shape: 'voxel', ref: 'a:b' })).toBeNull()
  })
})
