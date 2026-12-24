import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { Registry } from '../../../src/engine/registry/Registry'
import { RegistryHub } from '../../../src/engine/registry/RegistryHub'

const Item = z.looseObject({ id: z.string(), tags: z.array(z.string()).optional(), price: z.number().default(0) })
type Item = z.infer<typeof Item>

describe('Registry', () => {
  it('registers, validates and applies defaults', () => {
    const r = new Registry<Item>('items', Item as z.ZodType<Item>)
    r.register({ id: 'core:apple' } as Item, 'core')
    expect(r.get('core:apple')!.price).toBe(0)
    expect(() => r.register({ id: 'bad id' } as Item, 'core')).toThrow(/Invalid id/)
    expect(() => r.register({ id: 'core:apple' } as Item, 'mod')).toThrow(/already registered/)
  })

  it('layers patches (even before registration) and removes them per owner', () => {
    const r = new Registry<Item>('items')
    r.modify('core:apple', (e) => ({ ...e, price: e.price * 2 }), 'mod_a', 10)
    r.register({ id: 'core:apple', price: 100 }, 'core')
    r.modify('core:apple', (e) => ({ ...e, price: e.price + 1 }), 'mod_b', 0)
    expect(r.get('core:apple')!.price).toBe(202) // +1 first (priority 0), then *2
    r.removeOwner('mod_a')
    expect(r.get('core:apple')!.price).toBe(101)
  })

  it('resolves tags and ids, and cleans up tags of removed owners', () => {
    const r = new Registry<Item>('items')
    r.register({ id: 'core:apple', price: 1, tags: ['core:fruits'] }, 'core')
    r.register({ id: 'mod:mango', price: 1 }, 'mod')
    r.tag('#core:fruits', ['mod:mango'], 'mod')
    expect(
      r
        .resolve('#core:fruits')
        .map((e) => e.id)
        .sort(),
    ).toEqual(['core:apple', 'mod:mango'])
    expect(r.resolve('core:apple')).toHaveLength(1)
    // a rule in content names one thing or a tag
    expect(r.matches('mod:mango', '#core:fruits')).toBe(true)
    expect(r.matches('mod:mango', 'mod:mango')).toBe(true)
    expect(r.matches('mod:mango', 'core:apple')).toBe(false)
    r.removeOwner('mod')
    expect(r.matches('mod:mango', '#core:fruits')).toBe(false)
    expect(r.resolve('#core:fruits').map((e) => e.id)).toEqual(['core:apple'])
  })

  it("a registry waits out its plugin's reload with what others put into it", () => {
    const hub = new RegistryHub()
    const notes = hub.create<{ id: string }>('daily:sections', undefined, 'daily')
    notes.register({ id: 'daily:weather' }, 'daily')
    notes.register({ id: 'garden:harvest' }, 'garden')
    hub.removeOwner('daily')
    // away: nobody finds it, and nobody else may take the name
    expect([hub.has('daily:sections'), hub.names()]).toEqual([false, []])
    expect(() => hub.get('daily:sections')).toThrow(/Unknown registry/)
    expect(() => hub.create('daily:sections', undefined, 'garden')).toThrow('Registry "daily:sections" already exists')
    // back: the same registry, the plugin's own entries gone, the others' still there
    expect(hub.create('daily:sections', undefined, 'daily')).toBe(notes)
    expect(hub.get('daily:sections').ids()).toEqual(['garden:harvest'])
    // put in ahead of a plugin that has not loaded yet, and checked when it comes with its schema
    const marks = hub.ahead<{ id: string; icon: string }>('minimap:marks', 'minimap')
    marks.register({ id: 'garden:bed', icon: '🌱' }, 'garden')
    marks.register({ id: 'garden:broken' } as never, 'garden')
    expect(hub.has('minimap:marks')).toBe(false)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const made = hub.create('minimap:marks', z.object({ id: z.string(), icon: z.string(), size: z.number().default(1) }), 'minimap')
    expect(made.all()).toEqual([{ id: 'garden:bed', icon: '🌱', size: 1 }])
  })

  it('hub drops registries created by an owner', () => {
    const hub = new RegistryHub()
    hub.create('fishing:baits', undefined, 'fishing')
    expect(hub.has('fishing:baits')).toBe(true)
    hub.removeOwner('fishing')
    expect(hub.has('fishing:baits')).toBe(false)
    expect(() => hub.create('nonamespace', undefined, 'fishing')).toThrow('Invalid registry name "nonamespace"')
  })

  it('tracks multi-owner tag memberships independently and emits tag changes on removeOwner', () => {
    const r = new Registry<Item>('items')
    r.register({ id: 'core:apple', price: 1 }, 'core')
    r.tag('#core:snack', ['core:apple'], 'mod_a')
    r.tag('#core:snack', ['core:apple'], 'mod_b')
    const events: string[] = []
    r.onChange((c) => {
      if (c.kind === 'tag') events.push(c.id)
    })
    r.removeOwner('mod_a')
    expect(r.isTagged('core:apple', '#core:snack')).toBe(true)
    expect(events).toEqual([])
    r.removeOwner('mod_b')
    expect(r.isTagged('core:apple', '#core:snack')).toBe(false)
    expect(events).toEqual(['core:snack'])
  })
})
