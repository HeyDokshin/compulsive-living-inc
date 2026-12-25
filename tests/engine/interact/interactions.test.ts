import { describe, expect, it } from 'vitest'
import { Registry } from '../../../src/engine/registry/Registry'
import { Hooks } from '../../../src/engine/events/Hooks'
import { EventBus } from '../../../src/engine/events/EventBus'
import { registerStrings, setLocale } from '../../../src/engine/i18n/i18n'
import { Interactions, type InteractionContext, type InteractionDef } from '../../../src/engine/interact/Interactions'
import type { ItemDef } from '../../../src/engine/items/defs'
import type { BlockDef, GameEvents, GameHooks } from '../../../src/engine/types'

function setup() {
  const defs = new Registry<InteractionDef>('interactions')
  const items = new Registry<ItemDef>('items')
  const blocks = new Registry<BlockDef>('blocks')
  items.register({ id: 't:shovel', name: 'Shovel', stack: 1, tags: ['t:tools', 't:shovels'] } as ItemDef, 'x')
  items.register({ id: 't:apple', name: 'Apple', stack: 10, tags: ['t:fruits'] } as ItemDef, 'x')
  blocks.register({ id: 't:grass', color: '#0f0', tags: ['t:diggable'] } as BlockDef, 'x')
  blocks.register({ id: 't:stone', color: '#888' } as BlockDef, 'x')
  const hooks = new Hooks<GameHooks>()
  const events = new EventBus<GameEvents>()
  const log: string[] = []
  const add = (d: Partial<InteractionDef> & { id: string }) =>
    defs.register({ label: d.id, run: () => void log.push(d.id), ...d, id: `t:${d.id}` } as InteractionDef, 'x')
  return { defs, hooks, events, log, add, inter: new Interactions(defs, items, blocks, hooks, events) }
}

const ctx = (over: Partial<InteractionContext> = {}): InteractionContext => ({
  actor: {},
  held: null,
  x: 0,
  y: 0,
  z: 0,
  block: 't:grass',
  entities: [],
  ...over,
})

describe('interaction matrix', () => {
  it('one button does everything: the only thing there is, or a choice of two', () => {
    const { inter, add } = setup()
    add({ id: 'take', block: 't:grass' })
    const ids = (over: Partial<InteractionContext> = {}) => inter.options(ctx(over)).map((d) => d.id)
    expect(ids()).toEqual(['t:take'])
    add({ id: 'turn', block: 't:grass', button: 'secondary' })
    expect(ids()).toEqual(['t:take', 't:turn'])
    expect(ids({ block: 't:stone' })).toEqual([])
    // an empty swing is nothing to choose from
    add({ id: 'swing', tool: '#t:tools', idle: true, priority: 99 })
    expect(ids({ held: 't:shovel' })).toEqual(['t:turn'])
  })

  it('what a hold begins is asked for by a hold only: a tap never does it, nor is it a choice', () => {
    const { inter, add, log } = setup()
    add({ id: 'take', block: 't:grass' })
    add({ id: 'push', block: 't:grass', button: 'hold', priority: 99 })
    expect(inter.options(ctx()).map((d) => d.id)).toEqual(['t:take'])
    expect(inter.perform(ctx())?.id).toBe('t:take')
    expect(inter.perform(ctx({ button: 'hold' }))?.id).toBe('t:push')
    expect(inter.find(ctx({ button: 'hold', block: 't:stone' }))).toBeNull()
    expect(log).toEqual(['take', 'push'])
  })

  it('matches tool by id/tag/null/any and block by id/tag', () => {
    const { add, inter } = setup()
    add({ id: 'dig', tool: '#t:shovels', block: '#t:diggable', priority: 10 })
    add({ id: 'eat', tool: '#t:fruits' })
    add({ id: 'pet', tool: null, block: 't:grass' })
    add({ id: 'any', priority: -100 })
    expect(inter.find(ctx({ held: 't:shovel' }))?.id).toBe('t:dig')
    expect(inter.find(ctx({ held: 't:shovel', block: 't:stone' }))?.id).toBe('t:any')
    expect(inter.find(ctx({ held: 't:apple' }))?.id).toBe('t:eat')
    expect(inter.find(ctx({ held: null }))?.id).toBe('t:pet')
    expect(inter.find(ctx({ held: null, block: 't:stone' }))?.id).toBe('t:any')
  })

  it('a click skips idle rules (an empty swing), the key does not', () => {
    const { add, inter } = setup()
    add({ id: 'swing', tool: '#t:tools', priority: -10, idle: true })
    add({ id: 'dig', tool: '#t:shovels', block: '#t:diggable' })
    expect(inter.find(ctx({ held: 't:shovel', block: 't:stone' }))?.id).toBe('t:swing')
    expect(inter.find(ctx({ held: 't:shovel', block: 't:stone', via: 'click' }))).toBe(null)
    // a real rule still wins for a click
    expect(inter.find(ctx({ held: 't:shovel', via: 'click' }))?.id).toBe('t:dig')
  })

  it('targets entities by component, respects priority, when() and run() === false', () => {
    const { add, inter, log } = setup()
    add({ id: 'pickup', entity: 'item', priority: 100 })
    add({ id: 'dig', tool: '#t:shovels', block: '#t:diggable', when: (c) => c.entities.length === 0 })
    add({ id: 'nothing', run: () => false })
    const drop = { item: { id: 't:apple', count: 1 } }
    const c = ctx({ held: 't:shovel', entities: [drop] })
    expect(inter.find(c)?.id).toBe('t:pickup')
    expect(c.target).toBe(drop)
    expect(inter.perform(ctx({ held: 't:shovel' }))?.id).toBe('t:dig')
    expect(inter.perform(ctx({ block: 't:stone' }))).toBe(null) // ran, but returned false
    expect(log).toEqual(['dig']) // 'nothing' has its own run() that returns false
  })

  it('a hook can override the result', () => {
    const { add, inter, hooks } = setup()
    add({ id: 'dig', tool: '#t:shovels' })
    hooks.tap('interaction:resolve', (def, c) => (c.block === 't:stone' ? null : def))
    expect(inter.find(ctx({ held: 't:shovel', block: 't:stone' }))).toBe(null)
    expect(inter.find(ctx({ held: 't:shovel' }))?.id).toBe('t:dig')
  })

  it('sees definitions registered after the first lookup (sorted cache is invalidated)', () => {
    const { add, inter } = setup()
    add({ id: 'low', priority: 1 })
    expect(inter.find(ctx())?.id).toBe('t:low')
    add({ id: 'high', priority: 5 })
    expect(inter.find(ctx())?.id).toBe('t:high')
  })

  it('a label is said in the language of the moment, a text worked out on the spot too', () => {
    registerStrings('en', { 'Тест-вверх': 'Test up', 'Тест-вниз': 'Test down' })
    const { inter, add, defs } = setup()
    add({ id: 'plain', label: 'Тест-вверх' })
    add({ id: 'where', label: (c) => (c.y > 0 ? 'Тест-вниз' : 'Тест-вверх') })
    add({ id: 'whom', entity: 'npc', label: (c) => (c.target ? 'Тест-вниз' : '') })
    const labels = () => [
      inter.label(defs.get('t:plain')!, ctx()),
      inter.label(defs.get('t:where')!, ctx({ y: 1 })),
      inter.label(defs.get('t:whom')!, ctx({ entities: [{ npc: {} } as never] })),
    ]
    setLocale('en')
    expect(labels()).toEqual(['Test up', 'Test down', 'Test down'])
    setLocale('ru')
    expect(labels()).toEqual(['Тест-вверх', 'Тест-вниз', 'Тест-вниз'])
  })

  it('preserves entity target in options() and resolves per-entity targets in label()', () => {
    const { add, inter } = setup()
    const npc = { villager: { id: 'мия' } }
    const box = { item: { id: 't:apple', count: 2 } }
    add({
      id: 'talk',
      entity: 'villager',
      label: (c) => `Talk ${c.target!.villager!.id}`,
    })
    add({
      id: 'open',
      entity: 'item',
      button: 'secondary',
      label: (c) => `Open ${c.target!.item!.count}`,
    })
    const c = ctx({ entities: [npc, box] })
    const opts = inter.options(c)
    expect(opts.map((d) => d.id)).toEqual(['t:talk', 't:open'])
    expect(c.target).toBe(npc)
    expect(inter.label(opts[0]!, { ...ctx({ entities: [npc, box] }), button: 'primary' })).toBe('Talk мия')
    expect(inter.label(opts[1]!, { ...ctx({ entities: [npc, box] }), button: 'secondary' })).toBe('Open 2')
  })
})
