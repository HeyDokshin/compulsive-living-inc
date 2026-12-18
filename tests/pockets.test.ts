/** What one is given never gets lost, and what one pays for comes whole: the real items plugin. */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Entity } from '../src/engine/types'
import farm from '../src/plugins/farm'
import items, { type InventoryService } from '../src/plugins/items'
import { fakeGame } from './helpers/fakeApi'

let g: ReturnType<typeof fakeGame>
let inv: InventoryService
let me: Entity
beforeEach(() => {
  g = fakeGame()
  g.items({ id: 't:apple' }, { id: 't:brick', stack: 20 }, { id: 't:chair', stack: 1 }, { id: 't:chair_rare', stack: 1 })
  g.load(items as never)
  inv = g.services['items:inventory'] as InventoryService
  me = g.player(2)
})

/** The pockets full of this. */
const fill = (stack: { id: string; count: number }) => void (me.inventory!.slots = me.inventory!.slots.map(() => ({ ...stack })))

describe('giving', () => {
  it('lays down beside one what the pockets have no room for', () => {
    inv.add(me, 't:chair', 1)
    inv.add(me, 't:brick', 15)
    inv.give(me, 't:brick', 20)
    expect(inv.count(me, 't:brick')).toBe(20)
    expect(g.drops()).toEqual([{ id: 't:brick', count: 15 }])
  })

  it('is not a find when picked up again', () => {
    const found: string[] = []
    g.events.on('items:picked', ({ id }) => void found.push(id))
    fill({ id: 't:chair', count: 1 })
    inv.give(me, 't:apple', 3, { quiet: true })
    me.inventory!.slots.fill(null)
    g.act('items:pickup', { actor: me, target: [...g.entities].find((e) => e.item) })
    expect(inv.count(me, 't:apple')).toBe(3)
    expect(found).toEqual([])
  })

  it('does not roll for a rare thing that has nowhere to go', () => {
    let rolls = 0
    g.hooks.tap('items:fresh', () => (rolls++, 't:chair_rare'))
    fill({ id: 't:apple', count: 10 })
    expect(inv.add(me, 't:chair', 1, { fresh: true })).toBe(1)
    expect(rolls).toBe(0)
    me.inventory!.slots[0] = null
    expect(inv.add(me, 't:chair', 1, { fresh: true })).toBe(0)
    expect(inv.count(me, 't:chair_rare')).toBe(1)
  })
})

describe('the garden beds', () => {
  beforeEach(() => {
    g.registry('farm:crops').register(
      { id: 'farm:pea', short: 'pea', seasons: ['summer'], stageDays: [2, 2, 2], thirst: 0, yield: [2, 2], price: 50 } as never,
      't',
    )
    g.load(farm as never)
  })
  const bed = (p: object) => g.spawn({ crop: { crop: 'farm:pea', stage: 0, days: 0, watered: -1, ...p }, transform: { x: 3.5, y: 5, z: 3.5, rotY: 0 } })

  it('give a seed dug up back, also with full pockets', () => {
    fill({ id: 't:chair', count: 1 })
    g.act('farm:dig', { actor: me, target: bed({}) })
    expect(g.drops()).toEqual([{ id: 'farm:seeds_pea', count: 1 }])
  })

  it('count a day once, however often the calendar goes over it', () => {
    const e = bed({ watered: 100 })
    g.day(101)
    expect(e.crop).toMatchObject({ stage: 0, days: 1 })
    g.day(100)
    g.day(101)
    g.day(100)
    g.day(101)
    expect(e.crop).toMatchObject({ stage: 0, days: 1 })
  })
})

describe('every plugin', () => {
  it('looks at what did not fit when it puts something in the pockets', () => {
    const dir = resolve(import.meta.dirname, '../src/plugins')
    const bad: string[] = []
    for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(f)) continue
      readFileSync(resolve(dir, f), 'utf8')
        .split('\n')
        .forEach((line, n) => {
          // a statement of its own: nobody asks how many are left over
          if (/^\s*(?:(?:if|for) \(.*\) )?(?:inventory\(\)|items\(\)|inv|api\.services\.get\('items:inventory'\))\.add\(/.test(line)) bad.push(`${f}:${n + 1}`)
        })
    }
    expect(bad).toEqual([])
  })
})
