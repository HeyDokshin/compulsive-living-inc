import { describe, expect, it } from 'vitest'
import { smoothOver } from '../../tools/models/hollow.mjs'
import { placesOf } from '../../tools/models/texels.mjs'

describe('an open mouth of a model shut', () => {
  it('lies level with the face round it, and nothing else moves', () => {
    // a round face, with a hollow in the middle
    const position: number[] = []
    const normal: number[] = []
    const form = (x: number, y: number) => 0.5 - 0.6 * (x * x + y * y)
    const mark = { x: 0, y: 0, rx: 0.1, ry: 0.06 }
    const inside: number[] = []
    for (let i = -12; i <= 12; i++)
      for (let j = -12; j <= 12; j++) {
        const [x, y] = [i / 50, j / 50]
        const r = Math.hypot(x / mark.rx, y / mark.ry)
        if (r < 0.75) inside.push(position.length / 3)
        position.push(x, y, form(x, y) - (r < 0.75 ? 0.05 : 0))
        normal.push(0, 0, 1)
      }
    const was = [...position]
    const skin = { position: new Float32Array(position), normal: new Float32Array(normal) }
    smoothOver(skin as never, mark as never)
    for (let i = 0; i < position.length / 3; i++) {
      const [x, y, z] = skin.position.slice(i * 3, i * 3 + 3) as unknown as [number, number, number]
      if (Math.hypot(x / mark.rx, y / mark.ry) >= 1) expect(z).toBeCloseTo(was[i * 3 + 2]!, 6)
      else if (Math.hypot(x / mark.rx, y / mark.ry) < 0.75) expect(z).toBeGreaterThan(form(x, y) - 0.03)
    }
    const middle = inside.find((i) => position[i * 3] === 0 && position[i * 3 + 1] === 0)!
    expect(skin.position[middle * 3 + 2]).toBeCloseTo(0.5, 2)
  })
})

describe('the texels of a picture', () => {
  it('are found for a sliver too thin to have the middle of one in it', () => {
    const skin = { position: [0, 0, 0, 1, 0, 0, 1, 0.01, 0], uv: [0.1, 0.27, 0.9, 0.27, 0.9, 0.275], index: [0, 1, 2] }
    const at = placesOf(skin as never, 16) as Float32Array
    expect([...at].filter((v) => !Number.isNaN(v)).length).toBeGreaterThan(3 * 8)
  })
})
