import { describe, expect, it } from 'vitest'
import { inView, spawnCell } from '../../../src/plugins/player/spawn'

/** Cells towards the camera that must not rise (the player config's `spawnView`). */
const VIEW = 4

describe('where a new island starts', () => {
  // a terrace two blocks up from x = 12 on: whoever stands right behind it is hidden from the camera
  const terrace = (x: number) => (x >= 12 ? 10 : 8)
  const anywhere = () => true

  it('hides nobody behind higher land on the camera side', () => {
    expect(inView(11, 10, terrace, VIEW)).toBe(false)
    expect(inView(12, 10, terrace, VIEW)).toBe(true)
    expect(inView(5, 10, terrace, VIEW)).toBe(true)
    // land higher on the far side is only a backdrop
    expect(inView(12, 10, (x) => (x < 12 ? 10 : 8), VIEW)).toBe(true)
  })

  it('hides nobody behind a building either', () => {
    const stall = (x: number, z: number) => (x >= 13 && x <= 14 && z >= 12 && z <= 13 ? 9 : 8)
    expect(inView(11, 10, stall, VIEW)).toBe(false)
    expect(inView(15, 14, stall, VIEW)).toBe(true)
  })

  it('takes the nearest open cell one is seen in', () => {
    const at = spawnCell({ x: 11, z: 10 }, 20, anywhere, terrace, VIEW)!
    expect(at.x).toBe(12)
    expect(spawnCell({ x: 11, z: 10 }, 20, (x) => x < 12, terrace, VIEW)!.x).toBeLessThan(12)
  })

  it('rather starts hidden than nowhere', () => {
    expect(spawnCell({ x: 11, z: 10 }, 20, (x, z) => x === 11 && z === 10, terrace, VIEW)).toEqual({ x: 11, z: 10 })
    expect(spawnCell({ x: 11, z: 10 }, 3, () => false, terrace, VIEW)).toBeNull()
  })
})
