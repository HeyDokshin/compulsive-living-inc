import { SphereGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { crownField } from '../../../src/engine/models/crown'
import { CrownGrower } from '../../../src/engine/models/CrownGrower'
import type { CrownJob } from '../../../src/engine/models/crownJob'

function ball(): CrownJob {
  const g = new SphereGeometry(8, 24, 16)
  const of = (name: string) => g.getAttribute(name).array as Float32Array
  return {
    position: of('position'),
    normal: of('normal'),
    uv: of('uv'),
    index: g.index!.array as Uint16Array,
    leafy: new Float32Array(g.getAttribute('position').count).fill(1),
    lod: { position: Float32Array.of(0, 8, 0), normal: Float32Array.of(0, 1, 0) },
    leaves: { count: 50, size: 1, width: 0.5, stand: 0.4, droop: 0.5 },
  }
}

describe('a crown grown beside the game', () => {
  it('is told from bark on the tree and on its light copy, with its single leaves; where there are no workers too', async () => {
    const job = ball()
    const grown = await new CrownGrower().grow(job)
    expect(grown.crown).toEqual(crownField(job)(job.position, job.normal))
    expect(grown.lod).toHaveLength(4)
    expect(grown.leaves!.index).toHaveLength(50 * 12)
  })
  it('has no single leaves where none are asked for (bark, a tree without a picture)', async () => {
    const { leaves: _, ...bare } = ball()
    expect((await new CrownGrower().grow(bare)).leaves).toBeUndefined()
    expect((await new CrownGrower().grow({ ...ball(), uv: undefined })).leaves).toBeUndefined()
  })
})
