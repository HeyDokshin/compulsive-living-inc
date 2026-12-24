import { describe, expect, it } from 'vitest'
import { FinishSchema, sameFinish } from '../../../src/engine/items/finish'
import { decodePattern, encodePattern, isOwnPattern, PATTERN_GRID, patternUrl } from '../../../src/engine/ui/patterns'

const cells = (on: number[]) => Array.from({ length: PATTERN_GRID * PATTERN_GRID }, (_, i) => on.includes(i))

describe('a pattern of one’s own', () => {
  it('is its own id: the drawing comes back from it cell for cell', () => {
    const drawn = cells([0, 13, 26, 143])
    const id = encodePattern(drawn)
    expect(id).toMatch(/^own:[0-9a-f]{36}$/)
    expect(isOwnPattern(id)).toBe(true)
    expect(decodePattern(id)).toEqual(drawn)
    expect(encodePattern(cells([0, 13, 26, 143]))).toBe(id)
    expect(encodePattern(cells([1]))).not.toBe(id)
  })

  it('what is not such an id is no drawing', () => {
    for (const bad of ['dots', 'own:', 'own:xyz', `own:${'0'.repeat(35)}`, `own:${'0'.repeat(37)}`, `own:${'G'.repeat(36)}`]) {
      expect(isOwnPattern(bad)).toBe(false)
      expect(decodePattern(bad)).toBeNull()
    }
  })

  it('is drawn as a tile with a square for each cell filled in', () => {
    const url = decodeURIComponent(patternUrl(encodePattern(cells([0, 5, 77])), 'white'))
    expect(url.match(/<rect /g)).toHaveLength(3)
    expect(url).toContain(`viewBox="0 0 ${PATTERN_GRID} ${PATTERN_GRID}"`)
    expect(decodeURIComponent(patternUrl('dots', 'white'))).toContain('<circle')
  })

  it('is a finish like the ready-made ones, and two drawings are two finishes', () => {
    const a = { quality: 'patterned' as const, color: '#df795e', pattern: encodePattern(cells([1, 2])) }
    const b = { ...a, pattern: encodePattern(cells([1, 3])) }
    expect(FinishSchema.parse(a)).toEqual(a)
    expect(FinishSchema.safeParse({ ...a, pattern: 'own:nope' }).success).toBe(false)
    expect(FinishSchema.safeParse({ ...a, pattern: 'stars' }).success).toBe(true)
    expect(sameFinish(a, { ...a })).toBe(true)
    expect(sameFinish(a, b)).toBe(false)
  })
})

describe('the finish picker', () => {
  it('offers the player’s own patterns after the ready-made ones', async () => {
    const { FinishPicker } = await import('../../../src/engine/ui/FinishPicker')
    const { mount, walk } = await import('../../helpers/component')
    const mine = encodePattern(cells([4, 8]))
    const picked: unknown[] = []
    const win = mount(FinishPicker, {
      value: { quality: 'patterned', color: '#df795e', pattern: 'dots' },
      colors: ['#df795e'],
      own: [{ id: mine, name: 'Мой узор' }],
      onChange: (f: unknown) => void picked.push(f),
    })
    const mineButton = [...walk(win.render())].find((v) => v.props.title === 'Мой узор')
    expect(mineButton).toBeTruthy()
    ;(mineButton!.props.onClick as () => void)()
    expect(picked).toEqual([{ quality: 'patterned', color: '#df795e', pattern: mine }])
  })
})
