import { describe, expect, it } from 'vitest'
import { DrawingSchema, Shelves } from '../../../src/engine/models/drawings'

describe('pictures share one', () => {
  it('lie apart, inside it, and stay where they are as it grows', () => {
    const shelves = new Shelves()
    const sizes = Array.from({ length: 110 }, (_, i) => [40 + ((i * 37) % 90), 30 + ((i * 53) % 70)] as const)
    const at = sizes.map(([w, h]) => shelves.place(w, h)!)
    expect(shelves.height).toBeGreaterThan(512)
    at.forEach(([x, y, w, h], i) => {
      expect([w, h]).toEqual(sizes[i])
      expect(Math.min(x, y, shelves.width - x - w, shelves.height - y - h)).toBeGreaterThanOrEqual(0)
      for (const [x2, y2, w2, h2] of at.slice(i + 1)) {
        const apart = Math.max(x2 - x - w, x - x2 - w2, y2 - y - h, y - y2 - h2)
        expect(apart).toBeGreaterThanOrEqual(8)
      }
    })
  })

  it('has no place for one that does not fit, and goes on taking others', () => {
    const shelves = new Shelves()
    expect(shelves.place(1024, 100)).toBeNull()
    expect(shelves.place(100, 100)).not.toBeNull()
  })

  it('are written as lines and words', () => {
    const d = DrawingSchema.parse({
      id: 'a:b',
      size: [96, 64],
      ink: [
        { d: 'M0 0L9 9', line: '#123' },
        { text: 'Лавка', at: [48, 32], size: 20 },
      ],
    })
    expect(d.ink[0]).toMatchObject({ width: 4, scale: 1 })
    expect(() => DrawingSchema.parse({ id: 'a:b', size: [96, 4096], ink: [] })).toThrow()
  })
})
