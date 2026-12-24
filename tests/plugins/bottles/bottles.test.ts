import { describe, expect, it } from 'vitest'
import {
  BottlePoolEntrySchema,
  freshBottleState,
  loadBottleState,
  markBottleMissed,
  openBottle,
  recoverableBottles,
  shoreBottles,
  washUpBottle,
  type BottlePoolEntry,
  type RecipeBookLike,
} from '../../../src/plugins/bottles/state'
import { cardId } from '../../../src/plugins/crafting/index'
import { addItems, countItems, createInventory } from '../../../src/plugins/items/inventory'
import { repoJson5 } from '../../helpers/content'

const loadPool = (): BottlePoolEntry[] => {
  const raw = repoJson5<{ entries: unknown[] }>('content/bottles/bottles.recipes.json5')
  return raw.entries.map((e) => BottlePoolEntrySchema.parse(e))
}
/** Bottles of the test's own, in the order they wash up: 'test:a', 'test:b', 'test:c'. */
const POOL: BottlePoolEntry[] = ['a', 'b', 'c'].map((n) => ({ id: `bottles:${n}`, recipeId: `test:${n}`, sender: 'Sender', note: 'Note' }))

const loadCraftingCardRecipes = (): Set<string> => {
  const raw = repoJson5<{ entries: Array<{ id: string; learned?: string }> }>('content/crafting/crafting.recipes.json5')
  return new Set(raw.entries.filter((r) => r.learned === 'card').map((r) => r.id))
}

function makeBook(initialKnown: string[] = []): RecipeBookLike & { knownList(): string[]; learnCalls: string[] } {
  const known = new Set<string>(initialKnown)
  const learnCalls: string[] = []
  return {
    knows: (id) => known.has(id),
    learn: (id) => {
      learnCalls.push(id)
      if (known.has(id)) return false
      known.add(id)
      return true
    },
    cardOf: cardId,
    knownList: () => [...known],
    learnCalls,
  }
}

describe('shore recipe bottles (HEY-59)', () => {
  it('validates the bottles content pack against real crafting card recipes', () => {
    const pool = loadPool()
    const cardRecipes = loadCraftingCardRecipes()
    expect(pool.length).toBeGreaterThanOrEqual(5)
    expect(new Set(pool.map((e) => e.recipeId)).size).toBe(pool.length)
    for (const entry of pool) {
      expect(cardRecipes.has(entry.recipeId)).toBe(true)
    }
  })

  it('preserves an unopened bottle across reload and learns its recipe once', () => {
    const pool = POOL
    const book = makeBook()
    const inv = createInventory(6)
    let state = freshBottleState()

    const rec = washUpBottle(state, pool, book.knows, { x: 8, z: 50 }, 1)!
    expect(rec.status).toBe('shore')
    expect(shoreBottles(state).map((r) => r.recipeId)).toEqual([rec.recipeId])

    // Reload before opening: unopened bottle remains on the shore.
    state = loadBottleState(JSON.parse(JSON.stringify(state)))
    expect(shoreBottles(state).map((r) => r.recipeId)).toEqual([rec.recipeId])

    // Open after reload.
    const opened = openBottle(state, rec.recipeId, 2, book, { count: (id) => countItems(inv, id) })
    expect(opened.ok).toBe(true)
    expect(book.knows(rec.recipeId)).toBe(true)
    expect(book.knownList()).toEqual([rec.recipeId])
    expect(countItems(inv, book.cardOf(rec.recipeId))).toBe(0)
    expect(shoreBottles(state)).toHaveLength(0)
  })

  it('recovers a missed bottle after reload and blocks repeat attempts without duplicates', () => {
    const pool = POOL
    const book = makeBook()
    const inv = createInventory(6)
    let state = freshBottleState()

    // Wash up bottle on day 1, miss it (either explicit miss or next day wash-up).
    const first = washUpBottle(state, pool, book.knows, { x: 10, z: 52 }, 1)!
    expect(markBottleMissed(state, first.recipeId)).toBe(true)
    expect(recoverableBottles(state).map((r) => r.recipeId)).toEqual([first.recipeId])

    // Reload: missed bottle is still recoverable.
    state = loadBottleState(JSON.parse(JSON.stringify(state)))
    expect(recoverableBottles(state).map((r) => r.recipeId)).toEqual([first.recipeId])

    // Recover and learn.
    const res = openBottle(state, first.recipeId, 2, book, { count: (id) => countItems(inv, id) })
    expect(res.ok).toBe(true)
    expect(book.knows(first.recipeId)).toBe(true)
    expect(recoverableBottles(state)).toHaveLength(0)

    // Reload after recovery and attempt repeat recovery: rejected, no duplicate recipe or card.
    state = loadBottleState(JSON.parse(JSON.stringify(state)))
    const repeat = openBottle(state, first.recipeId, 3, book, { count: (id) => countItems(inv, id) })
    expect(repeat).toEqual({ ok: false, reason: 'already_claimed' })
    expect(book.knownList()).toEqual([first.recipeId])
    expect(book.learnCalls).toEqual([first.recipeId])
    expect(countItems(inv, book.cardOf(first.recipeId))).toBe(0)
  })

  it('does not duplicate recipe or card when recipe was already known before pickup', () => {
    const pool = POOL
    const book = makeBook()
    const inv = createInventory(6)
    const state = freshBottleState()

    // Bottle washes up while recipe is still unknown.
    const rec = washUpBottle(state, pool, book.knows, { x: 12, z: 54 }, 1)!
    // Player learns the same recipe from a shop card first (ordinary shop card flow).
    const cardItem = book.cardOf(rec.recipeId)
    addItems(inv, cardItem, 1, 1)
    expect(book.learn(rec.recipeId)).toBe(true)

    // Picking up the shore bottle now must NOT re-learn or add a duplicate card.
    const pickup = openBottle(state, rec.recipeId, 1, book, { count: (id) => countItems(inv, id) })
    expect(pickup).toEqual({ ok: false, reason: 'already_known', cardId: cardItem })
    expect(book.knownList()).toEqual([rec.recipeId])
    expect(book.learnCalls).toEqual([rec.recipeId])
    expect(countItems(inv, cardItem)).toBe(1) // unchanged, no duplicate card added
    expect(shoreBottles(state)).toHaveLength(0)
    expect(recoverableBottles(state)).toHaveLength(0)
  })

  it('loads legacy saves safely without disturbing existing known recipes', () => {
    const pool = POOL
    const existingKnown = [pool[0]!.recipeId, pool[1]!.recipeId]
    const book = makeBook(existingKnown)
    const state = loadBottleState(undefined)
    expect(state).toEqual(freshBottleState())

    // Washing up on a legacy island skips recipes already known in the crafting book.
    const next = washUpBottle(state, pool, book.knows, { x: 6, z: 48 }, 5)!
    expect(next.recipeId).toBe(pool[2]!.recipeId)
    expect(book.knownList()).toEqual(existingKnown)
  })
})
