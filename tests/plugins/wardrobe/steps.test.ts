/** Taking back and putting forth again; colours by hue, saturation and lightness. */
import { describe, expect, it } from 'vitest'
import { hexOf, hslOf } from '../../../src/plugins/wardrobe/hsl'
import { Steps } from '../../../src/plugins/wardrobe/steps'

describe('steps', () => {
  it('go back and forth again, until something new is done', () => {
    const steps = new Steps<string>(10)
    steps.did('a')
    steps.did('b')
    expect([steps.back('c'), steps.back('b'), steps.back('a')]).toEqual(['b', 'a', undefined])
    expect([steps.forth('a'), steps.forth('b'), steps.forth('c')]).toEqual(['b', 'c', undefined])
    steps.back('c')
    steps.did('b')
    expect([steps.canBack, steps.canForth]).toEqual([true, false])
  })

  it('of one go (a slider being dragged) are one; so many are kept', () => {
    const steps = new Steps<number>(3)
    expect([steps.did(1, 'hue'), steps.did(2, 'hue'), steps.did(3, 'hue')]).toEqual([true, false, false])
    expect(steps.back(4)).toBe(1)
    expect(steps.did(1, 'hue')).toBe(true) // (taken back: another go)
    for (let i = 2; i < 9; i++) steps.did(i)
    const all: number[] = []
    for (let at = steps.back(9); at !== undefined; at = steps.back(at)) all.push(at)
    expect(all).toEqual([8, 7, 6])
  })
})

describe('a colour of one’s own', () => {
  it('goes to hue, saturation, lightness and back', () => {
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#8fd3c0', '#523426', '#ffffff', '#000000', '#7f7f7f']) expect(hexOf(hslOf(hex))).toBe(hex)
    expect(hslOf('#FF8000')).toMatchObject({ s: 100, l: 50 })
    expect(Math.round(hslOf('#FF8000').h)).toBe(30)
    expect(hexOf({ h: 355, s: 100, l: 50 })).toBe('#ff0015')
  })
})
