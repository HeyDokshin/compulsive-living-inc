/** What the interface sounds like: quiet, short, soft at its beginning, never twice the very same. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import JSON5 from 'json5'
import { expect, it } from 'vitest'
import { SoundDefSchema } from '../../../src/engine/audio/defs'
import { ROOT } from '../../architecture/sources'

const SOUNDS = (JSON5.parse(readFileSync(join(ROOT, 'content/core/sounds.json5'), 'utf8')) as Array<{ id: string }>)
  .filter((s) => s.id.startsWith('ui:'))
  .map((s) => SoundDefSchema.parse(s))

it.each(SOUNDS)('$id', ({ bus, volume, pitchJitter, layers }) => {
  expect(bus).toBe('ui') // (the player's own volume for it)
  expect(pitchJitter).toBeGreaterThanOrEqual(0.02)
  for (const l of layers) {
    expect(l.attack, 'no click at the start').toBeGreaterThanOrEqual(0.004)
    expect(l.gain * volume).toBeLessThanOrEqual(0.15)
    expect(l.delay + l.attack + l.duration).toBeLessThanOrEqual(0.2)
  }
})
