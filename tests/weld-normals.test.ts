import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { weldedNormals } from '../src/engine/models/weldNormals'
import { STONE_RELIEF } from '../src/plugins/boulders/stone'

describe('normals of things whose file has none', () => {
  // two faces of a roof; the ridge's points are there twice (each face has its own colour)
  const position = new Float32Array([0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1, 1, -1, 0, 0])
  const index = [0, 1, 2, 3, 5, 4]

  it('points in one place share one, however often the file repeats them', () => {
    const n = weldedNormals(position, index)
    expect([...n.slice(0, 3)]).toEqual([...n.slice(9, 12)])
    expect(n[0]).toBeCloseTo(0)
    expect(n[1]).toBeCloseTo(1)
  })

  it('a point of one face keeps its face', () => {
    const n = weldedNormals(position, index)
    expect(n[6]).toBeCloseTo(Math.SQRT1_2)
    expect(n[7]).toBeCloseTo(Math.SQRT1_2)
  })

  it('fruit is round wherever it is shown: on the tree, in the hand, in the garden', () => {
    const all = ['nature', 'items', 'farm'].flatMap(
      (k) => JSON5.parse(readFileSync(`content/${k}/models.json5`, 'utf8')) as { id: string; mesh?: { file: string; smooth?: boolean } }[],
    )
    const fruit = all.filter((m) => m.mesh?.file === 'core:fruits')
    expect(fruit.length).toBeGreaterThan(20)
    expect(fruit.filter((m) => !m.mesh!.smooth).map((m) => m.id)).toEqual([])
  })
})

describe('the relief of boulders', () => {
  it('is worked out at every pixel: a derivative of the height comes in squares of 2 × 2', () => {
    expect(STONE_RELIEF).not.toMatch(/dFd[xy]\(\s*(rockHeight|stoneHeight)/)
    expect(STONE_RELIEF).toContain('stoneHeight(vRockPos + dFdx(vRockPos))')
  })
})
