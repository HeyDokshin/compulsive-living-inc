/** What somebody did, told once by the plugin that owns the action and heard by whoever counts progress. */
import { describe, expect, it, vi } from 'vitest'
import { Deeds, type Deed } from '../../../src/engine/deeds/Deeds'
import { createCoreApi } from '../../../src/engine/plugins/api/core'
import type { ApiContext } from '../../../src/engine/plugins/api/context'
import { ownName } from '../../../src/engine/plugins/api/context'
import { Registry } from '../../../src/engine/registry/Registry'
import { RandomStreams } from '../../../src/engine/util/RandomStreams'

function deeds() {
  const items = new Registry<{ id: string }>('items')
  items.register({ id: 'core:apple', tags: ['core:fruits'] } as never, 'test')
  items.register({ id: 'core:stone' } as never, 'test')
  const acts = new Registry<{ id: string }>('interactions')
  acts.register({ id: 'tools:dig', tags: ['core:digs'] } as never, 'test')
  const regs: Record<string, Registry<{ id: string }>> = { items, interactions: acts }
  return new Deeds({ has: (name) => name in regs, get: (name) => regs[name]! })
}

describe('telling and hearing', () => {
  it('everyone listening hears a deed, with a count of one unless said, until they stop listening', () => {
    const d = deeds()
    const heard: Deed[] = []
    const stop = d.on((deed) => void heard.push(deed))
    d.did('craft', { id: 'core:axe', of: 'items', facts: { recipe: 'crafting:axe' } })
    d.did('pick', { id: 'core:apple', of: 'items', count: 3 })
    expect(heard).toEqual([
      { kind: 'craft', count: 1, id: 'core:axe', of: 'items', facts: { recipe: 'crafting:axe' } },
      { kind: 'pick', count: 3, id: 'core:apple', of: 'items' },
    ])
    stop()
    d.did('craft')
    expect(heard).toHaveLength(2)
  })

  it('nothing done is no deed, and one listener failing does not silence the next', () => {
    const d = deeds()
    const heard = vi.fn()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    d.on(() => {
      throw new Error('broken counter')
    })
    d.on(heard)
    d.did('sell', { count: 0 })
    expect(heard).not.toHaveBeenCalled()
    d.did('sell', { count: 40 })
    expect(heard).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })

  it("is the player's when they did it, or when nobody in particular did", () => {
    const d = deeds()
    expect(d.byPlayer({ kind: 'buy', count: 1 })).toBe(true)
    expect(d.byPlayer({ kind: 'catch', count: 1, actor: { player: {} } as never })).toBe(true)
    expect(d.byPlayer({ kind: 'catch', count: 1, actor: { villager: {} } as never })).toBe(false)
  })
})

describe('what a task asks for', () => {
  const d = deeds()
  const pick = (id: string): Deed => ({ kind: 'pick', count: 1, id, of: 'items' })

  it('nothing asked fits anything', () => {
    expect(d.fits(pick('core:stone'), undefined)).toBe(true)
    expect(d.fits(pick('core:stone'), {})).toBe(true)
  })

  it("a tag is looked up in the registry the deed's id is from", () => {
    expect(d.fits(pick('core:apple'), { tag: '#core:fruits' })).toBe(true)
    expect(d.fits(pick('core:stone'), { tag: '#core:fruits' })).toBe(false)
    // nothing to look it up in: it cannot be said to have the tag
    expect(d.fits({ kind: 'talk', count: 1, id: 'villagers:mila' }, { tag: '#core:fruits' })).toBe(false)
    expect(d.fits({ kind: 'buy', count: 1 }, { tag: '#core:fruits' })).toBe(false)
  })

  it('ids name the thing itself or a tag of it', () => {
    const dig: Deed = { kind: 'interact', count: 1, id: 'tools:dig', of: 'interactions' }
    expect(d.fits(dig, { ids: ['nature:shake', 'tools:dig'] })).toBe(true)
    expect(d.fits(dig, { ids: ['#core:digs'] })).toBe(true)
    expect(d.fits(dig, { ids: ['nature:shake'] })).toBe(false)
    expect(d.fits({ kind: 'interact', count: 1 }, { ids: ['tools:dig'] })).toBe(false)
  })

  it('a place is the room itself or any room of it', () => {
    const at = (id: string): Deed => ({ kind: 'visit', count: 1, id })
    expect(d.fits(at('museum:hall'), { place: 'museum' })).toBe(true)
    expect(d.fits(at('museum'), { place: 'museum' })).toBe(true)
    expect(d.fits(at('museums:hall'), { place: 'museum' })).toBe(false)
  })

  it('a fact the deed knows must agree; what it knows nothing of is not held against it', () => {
    const fish: Deed = { kind: 'catch', count: 1, id: 'fish:carp', of: 'items', facts: { kind: 'fish' } }
    expect(d.fits(fish, { kind: 'fish' })).toBe(true)
    expect(d.fits(fish, { kind: 'bug' })).toBe(false)
    // (a festival's `name` for what to bring, a look for its things: the task's own business)
    expect(d.fits(fish, { kind: 'fish', name: 'fest.sf.fish', model: 'fest:lantern', evening: true })).toBe(true)
  })
})

describe('a plugin telling a deed', () => {
  const api = (owner: string, builtIn: boolean, d: Deeds) => {
    const undo: Array<() => void> = []
    const ctx: ApiContext = {
      game: { deeds: d, random: new RandomStreams() } as never,
      owner,
      track: (fn) => (undo.push(fn), fn),
      ns: (name) => (name.includes(':') ? name : `${owner}:${name}`),
      mine: (what, name) => ownName(owner, what, name),
      builtIn,
      took: () => {},
    }
    return { deeds: createCoreApi(ctx).deeds, unload: () => undo.forEach((fn) => fn()) }
  }

  it("the game's kinds are short; a mod's are its own by name", () => {
    const d = deeds()
    const heard: string[] = []
    d.on((deed) => void heard.push(deed.kind))
    api('collection', true, d).deeds.did('catch')
    const mod = api('mymod', false, d).deeds
    mod.did('mymod:dance')
    expect(() => mod.did('catch')).toThrow('must be named "mymod:…"')
    expect(heard).toEqual(['catch', 'mymod:dance'])
  })

  it('a plugin that is unloaded hears no more', () => {
    const d = deeds()
    const heard = vi.fn()
    const p = api('quests', true, d)
    p.deeds.on(heard)
    d.did('craft')
    p.unload()
    d.did('craft')
    expect(heard).toHaveBeenCalledTimes(1)
  })
})
