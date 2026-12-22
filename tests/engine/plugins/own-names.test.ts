import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ownName } from '../../../src/engine/plugins/api/context'

describe('what a plugin creates is its own by name', () => {
  it('takes a name in the plugin’s namespace, or its id alone', () => {
    expect(ownName('bees', 'Service', 'bees:hives')).toBe('bees:hives')
    expect(ownName('bees', 'Saver', 'bees')).toBe('bees')
  })

  it('refuses any other, and says what to call it', () => {
    expect(() => ownName('bees', 'Service', 'hives')).toThrow('Service "hives" of the plugin "bees" must be named "bees:…"')
    expect(() => ownName('bees', 'Event', 'engine:started')).toThrow(/"bees:…"/)
    // another plugin whose id only begins the same is not this one
    expect(() => ownName('bee', 'Claim', 'bees:day')).toThrow(/"bee:…"/)
  })

  it('every kind of name others see or a save keeps goes through the rule', () => {
    const api = (file: string) => readFileSync(new URL(`../../../src/engine/plugins/api/${file}`, import.meta.url), 'utf8')
    const kinds: Record<string, string[]> = {
      'core.ts': ["mine('Event'", "mine('Component'", "mine('Service'"],
      'session.ts': ["mine('Claim'"],
      'ui.ts': ["mine('Window'"],
      'world.ts': ["mine('Room'"],
      'render.ts': ["mine('Ground layer'"],
    }
    for (const [file, calls] of Object.entries(kinds)) for (const call of calls) expect(api(file), `${file}: ${call}`).toContain(call)
  })
})
