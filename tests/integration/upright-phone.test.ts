/** On a phone held upright cards, pills and toasts all stand over the tool bar: one above the other, never one on the other. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { SRC } from '../architecture/sources'

const UPRIGHT = '@media (max-width: 560px) and (max-aspect-ratio: 11/10) {'
/** The rules for an upright phone, in the order the sheets are read. */
const rules = ['engine/ui/theme.ts', 'plugins/scenes/overlay.tsx', 'plugins/onboarding/overlay.tsx'].flatMap((file) => {
  const sheet = readFileSync(resolve(SRC, file), 'utf8').replace(/\/\*[^]*?\*\//g, '')
  const block = sheet.slice(sheet.indexOf(UPRIGHT) + UPRIGHT.length).split(/\n\}/)[0]!
  return [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector!.replaceAll('\\', '').trim(),
    values: new Map(body!.split(';').map((d) => d.split(/:(.*)/s).map((s) => s.trim()) as [string, string])),
  }))
})

/** How far above the bottom something stands (px) while these are on the screen. */
function bottom(of: string, ...shown: string[]): number {
  const vars = new Map([['--cl-bot', '16px']])
  let at = ''
  for (const { selector, values } of rules) {
    const needs = [...selector.matchAll(/:has\(([^)]+)\)/g)].map((m) => m[1]!)
    if (!needs.every((one) => shown.includes(one))) continue
    const plain = selector.replace(/:has\([^)]+\)/g, '')
    if (plain === '.cl-ui') for (const [name, value] of values) vars.set(name, value)
    if (plain.endsWith(of)) at = values.get('bottom') ?? at
  }
  while (at.includes('var(')) at = at.replace(/var\((--[\w-]+)(?:, [^)]*)?\)/g, (_, name: string) => vars.get(name)!)
  return [...at.matchAll(/([\d.]+)px/g)].reduce((sum, m) => sum + Number(m[1]), 0)
}

const PILL = '.cl-slot-hud.bottomRight'
const TOASTS = '.cl-toasts'
const HELD = `${PILL} > *`

it('a scene’s task, what is in the hand, toasts', () => {
  const card = '.cl-scene-hint'
  expect(bottom(card, card)).toBe(196)
  // (two lines of the task, and its keys under them in a narrow window)
  const top = bottom(card, card) + 100
  expect(bottom(PILL, card, HELD)).toBeGreaterThanOrEqual(top)
  expect(bottom(TOASTS, card)).toBeGreaterThanOrEqual(top)
  expect(bottom(TOASTS, card, HELD)).toBeGreaterThanOrEqual(bottom(PILL, card, HELD) + 44)
})

it('a hint of the first day, what is in the hand, toasts', () => {
  const card = '.cl-intro-hint'
  const top = bottom(card, card) + 60
  expect(bottom(PILL, card, HELD)).toBeGreaterThanOrEqual(top)
  expect(bottom(TOASTS, card)).toBeGreaterThanOrEqual(top)
})

it('while somebody speaks in a scene, toasts leave the bottom to the words', () => {
  const said = rules.filter((r) => r.selector === '.cl-ui:has(.cl-scene) .cl-toasts')
  expect(said.map((r) => [r.values.get('top'), r.values.get('bottom')])).toEqual([['var(--cl-top)', 'auto']])
})

it('with no card, both stand right over the tool bar', () => {
  expect([bottom(PILL, HELD), bottom(TOASTS, HELD)]).toEqual([196, 196])
})

it('a close-up of a scene: skipping goes up to the bar, clear of the faces', () => {
  const skip = rules.filter((r) => r.selector === '.cl-ui[data-cinema] .cl-scene-skip')
  expect(skip).toHaveLength(1)
  expect(skip[0]!.values.get('top')).toBe('max(16px, env(safe-area-inset-top))')
})
