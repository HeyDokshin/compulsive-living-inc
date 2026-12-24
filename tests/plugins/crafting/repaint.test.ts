/** A thing repainted: one paint for one thing, and nothing lost when it cannot be done. */
import { describe, expect, it } from 'vitest'
import { repaint } from '../../../src/plugins/crafting/repaint'

describe('repainting', () => {
  /** Pockets of `slots` slots, one thing in each. */
  const pockets = (slots: number, things: string[]) => {
    const has = [...things]
    return {
      has,
      count: (id: string) => has.filter((x) => x === id).length,
      remove: (id: string, n: number) => {
        let taken = 0
        for (; taken < n && has.includes(id); taken++) has.splice(has.indexOf(id), 1)
        return taken
      },
      add: (id: string, n: number) => {
        let left = n
        for (; left > 0 && has.length < slots; left--) has.push(id)
        return left
      },
    }
  }

  it('takes one paint and changes one thing', () => {
    const inv = pockets(9, ['paint', 'paint', 'bed', 'bed'])
    expect(repaint(inv, 'paint', 'bed', 'bed_blue')).toBe('done')
    expect(inv.has.sort()).toEqual(['bed', 'bed_blue', 'paint'])
  })

  it('changes nothing without paint, without the thing, or into the same colour', () => {
    for (const [things, to, result] of [
      [['bed'], 'bed_blue', 'no_paint'],
      [['paint'], 'bed_blue', 'missing'],
      [['paint', 'bed'], 'bed', 'same'],
    ] as const) {
      const inv = pockets(9, [...things])
      expect(repaint(inv, 'paint', 'bed', to)).toBe(result)
      expect(inv.has).toEqual(things)
    }
  })

  it('gives both back when the new thing has no room', () => {
    const inv = { ...pockets(9, ['paint', 'bed']) }
    const add = inv.add
    inv.add = (id, n) => (id === 'bed_blue' ? n : add(id, n))
    expect(repaint(inv, 'paint', 'bed', 'bed_blue')).toBe('full')
    expect(inv.has.sort()).toEqual(['bed', 'paint'])
  })
})
