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
})
