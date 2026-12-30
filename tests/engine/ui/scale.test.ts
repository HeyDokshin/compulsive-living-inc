import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfigService } from '../../../src/engine/config/ConfigService'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { moreOf } from '../../../src/engine/ui/Tabs'
import { fitUiScale, uiScale, uiScaleFor } from '../../../src/engine/ui/scale'
import { SRC } from '../../architecture/sources'

const cfg = new ConfigService()
const { autoScale } = cfg.define('engine', EngineConfigSchema, 'engine').ui

describe('the size of the interface', () => {
  it('never uses a container’s units as they are: Safari enlarges them twice (`--ui-cq`)', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f))
    const bare = files.flatMap((f) =>
      (readFileSync(resolve(SRC, f), 'utf8').match(/\d+cq(?:w|h|i|b|min|max)\b(?! \* var\(--ui-cq\))[^;]{0,30}/g) ?? []).map((m) => `${f}: ${m}`),
    )
    expect(bare.filter((m) => !m.startsWith('engine/ui/scale.ts'))).toEqual([])
  })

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
    expect(uiScaleFor(1.5, 820, 1180, autoScale)).toBe(1.5)
    expect(uiScaleFor(1.5, 1280, 720, autoScale)).toBe(1.5)
  })

  it('leaves a phone room for its windows, whatever is chosen', () => {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [360, 640],
      [430, 932],
    ] as const) {
      const k = uiScaleFor(1.5, w, h, autoScale)
      expect(k).toBeGreaterThan(1)
      expect(w / k).toBeGreaterThanOrEqual(autoScale.leastWidth)
      expect(h / k).toBeGreaterThanOrEqual(autoScale.leastHeight)
      expect(uiScaleFor(0.85, w, h, autoScale)).toBe(0.85)
    }
    expect(uiScaleFor(1.5, 320, 300, autoScale)).toBe(1)
  })

  it('a window not laid out yet has the drawn size', () => {
    expect(auto(0, 0)).toBe(1)
  })
})

it('a row of tabs says at which end it goes on out of sight', () => {
  expect(moreOf(0, 300, 300)).toBe('')
  expect(moreOf(0, 300, 420)).toBe('right')
  expect(moreOf(60, 300, 420)).toBe('left right')
  // (a scroll stops a fraction of a pixel short of its end)
  expect(moreOf(119.5, 300, 420)).toBe('left')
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

describe('what stands where in an enlarged interface', () => {
  afterEach(() => {
    uiScale.value = 'auto'
    vi.unstubAllGlobals()
  })
  /** The page's own marks in a window of this size, at this scale. */
  const marks = (innerWidth: number, scale: number) => {
    const on = new Set<string>()
    const documentElement = { style: { setProperty: () => {} }, toggleAttribute: (name: string, is: boolean) => void (is ? on.add(name) : on.delete(name)) }
    vi.stubGlobal('window', { innerWidth, innerHeight: 800 })
    vi.stubGlobal('document', { documentElement, body: null })
    uiScale.value = scale
    fitUiScale(autoScale)
    return on
  }
  it('puts the answers over the talk where there is no room beside it, counted in its own pixels', () => {
    expect(marks(1280, 1)).not.toContain('data-ui-over')
    expect(marks(1280, 1.3)).toContain('data-ui-over')
    expect(marks(1280, 1.5)).toContain('data-ui-over')
    expect(marks(1000, 1)).toContain('data-ui-over')
  })
})
