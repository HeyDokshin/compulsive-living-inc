import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ConfigService } from '../../../src/engine/config/ConfigService'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { uiScaleFor } from '../../../src/engine/ui/scale'
import { SRC } from '../../architecture/sources'

const cfg = new ConfigService()
const { autoScale } = cfg.define('engine', EngineConfigSchema, 'engine').ui

describe('the size of the interface', () => {
  const auto = (w: number, h: number) => uiScaleFor('auto', w, h, autoScale)

  it('grows with a big window, and is the drawn size in a small one', () => {
    expect(auto(1280, 760)).toBe(1)
    expect(auto(1512, 945)).toBe(1.05)
    expect(auto(1920, 1080)).toBe(1.25)
    expect(auto(2000, 1125)).toBe(1.3)
    expect(auto(2560, 1440)).toBe(1.6)
    expect(auto(820, 1180)).toBe(1)
    expect(auto(390, 844)).toBe(1)
    expect(auto(844, 390)).toBe(1)
  })

  it('goes by the tighter side, and never past the most', () => {
    expect(auto(3440, 900)).toBe(1)
    expect(auto(1440, 3000)).toBe(1)
    expect(auto(7680, 4320)).toBe(1.6)
  })

  it('leaves at least the drawn size of a window to lay out in', () => {
    for (let w = 1440; w < 4000; w += 97)
      for (let h = 860; h < 2400; h += 83) {
        const k = auto(w, h)
        expect(w / k).toBeGreaterThanOrEqual(autoScale.width)
        expect(h / k).toBeGreaterThanOrEqual(autoScale.height)
      }
  })

  it('is the player’s own whatever the window, once chosen', () => {
    expect(uiScaleFor(1, 2560, 1440, autoScale)).toBe(1)
    expect(uiScaleFor(0.85, 2560, 1440, autoScale)).toBe(0.85)
    expect(uiScaleFor(1.5, 390, 844, autoScale)).toBe(1.5)
  })

  it('a window not laid out yet has the drawn size', () => {
    expect(auto(0, 0)).toBe(1)
  })
})

/** `vh` is the whole window's, and the interface is zoomed: a height in plain `vh` comes out taller than the screen. */
it('heights in the interface are measured in --ui-vh, not in vh', () => {
  const plain: string[] = []
  for (const file of readdirSync(SRC, { recursive: true }) as string[]) {
    if (!file.endsWith('.tsx')) continue
    readFileSync(resolve(SRC, file), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        // (`min(500px, 70vh)`: the pixels win wherever the interface is enlarged by itself)
        if (/\dvh\b|\}vh\b/.test(line.replace(/min\([^()]*vh[^()]*\)/g, ''))) plain.push(`${file}:${i + 1}`)
      })
  }
  expect(plain).toEqual([])
})
