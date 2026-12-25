/** The HUD's glass is light and milky: its words are dark, and read over anything on the island. */
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { glassVars } from '../../../src/engine/ui/glass'
import { UI_CSS } from '../../../src/engine/ui/theme'

const glass = EngineConfigSchema.parse({}).fx.glass
type Rgb = [number, number, number]
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb
const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
const token = (name: string) => rgb(new RegExp(`${name}: (#[0-9a-f]{6})`).exec(UI_CSS)![1]!)
/** The film over black: the darkest the glass ever is, drawn by the renderer (its floor) or by CSS. */
const darkest = rgb(glass.tint).map((v) => v * glass.floor) as Rgb

describe('the look of the glass', () => {
  it('is a light film, not a dark one', () => {
    expect(luminance(rgb(glass.tint))).toBeGreaterThan(0.9)
    expect(glassVars(glass)['--lg-film']).toContain(`${Math.round(glass.floor * 100)}%`)
  })

  it('keeps its words readable where the island is black', () => {
    expect(contrast(token('--lg-ink'), darkest)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token('--lg-ink-soft'), darkest)).toBeGreaterThanOrEqual(4.5)
  })

  it('rings the tool in hand so that it is seen on its lit well', () => {
    expect(contrast(token('--lg-accent'), [1, 1, 1])).toBeGreaterThanOrEqual(3)
  })
})
