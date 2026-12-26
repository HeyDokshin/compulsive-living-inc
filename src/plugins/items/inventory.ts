import { moveCell, sameFinish, type Finish } from '@sdk'
/** Pocket logic (pure): stacks, adding, removing, swapping, the quick bar. */

export interface Stack {
  finish?: Finish
  id: string
  count: number
}

export interface Inventory {
  slots: Array<Stack | null>
  /** How many of the first slots are the quick bar (the tools at hand); none when absent. */
  hotbar?: number
  /** Slot whose item is in the hands (null = empty hands). */
  equipped: number | null
}

/** Pockets of `size` slots after a quick bar of `hotbar` slots. */
export function createInventory(size: number, hotbar = 0): Inventory {
  return { slots: Array.from({ length: hotbar + size }, () => null), equipped: null, ...(hotbar ? { hotbar } : {}) }
}

/**
 * Add items, filling existing stacks first, then empty slots: of the pockets, then of the quick bar —
 * the other way round for a `quick` thing (a tool). Returns how many did NOT fit.
 */
export function addItems(inv: Inventory, id: string, count: number, maxStack: number, finish?: Finish, quick = false): number {
  let left = count
  for (const s of inv.slots) {
    if (left <= 0) break
    if (s && s.id === id && sameFinish(s.finish, finish) && s.count < maxStack) {
      const n = Math.min(left, maxStack - s.count)
      s.count += n
      left -= n
    }
  }
  const bar = Math.min(inv.hotbar ?? 0, inv.slots.length)
  for (let pass = 0; pass < 2 && left > 0; pass++) {
    const onBar = quick === (pass === 0)
    for (let i = onBar ? 0 : bar, end = onBar ? bar : inv.slots.length; i < end && left > 0; i++) {
      if (inv.slots[i]) continue
      const n = Math.min(left, maxStack)
      inv.slots[i] = { id, count: n, ...(finish ? { finish } : {}) }
      left -= n
    }
  }
  return left
}

/**
 * Give pockets a quick bar of `hotbar` slots and `size` more: what was on the bar stays in its place,
 * `quick` things (tools) go to the bar while it has room, the rest to the pockets in their order; the
 * thing in hand stays in hand. Returns what found no slot (pockets made smaller). Nothing to do — nothing changes.
 */
export function layoutSlots(inv: Inventory, hotbar: number, size: number, quick: (id: string) => boolean): Stack[] {
  const was = inv.hotbar ?? 0
  if (was === hotbar && inv.slots.length === hotbar + size) return []
  const held = inv.equipped === null ? null : (inv.slots[inv.equipped] ?? null)
  const next: Array<Stack | null> = Array.from({ length: hotbar + size }, () => null)
  const free = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (!next[i]) return i
    return -1
  }
  const over: Stack[] = []
  inv.slots.forEach((s, i) => s && i < was && i < hotbar && (next[i] = s))
  inv.slots.forEach((s, i) => {
    if (!s || (i < was && i < hotbar)) return
    const q = quick(s.id)
    let at = q ? free(0, hotbar) : free(hotbar, next.length)
    if (at < 0) at = q ? free(hotbar, next.length) : free(0, hotbar)
    if (at < 0) over.push(s)
    else next[at] = s
  })
  inv.slots = next
  inv.hotbar = hotbar
  const at = held ? next.indexOf(held) : -1
  inv.equipped = at < 0 ? null : at
  return over
}

/** Remove up to `count` items with this id (plain stock before customised units, last slots first). Returns how many were removed. */
export function removeItems(inv: Inventory, id: string, count: number): number {
  let left = count
  for (const customised of [false, true])
    for (let i = inv.slots.length - 1; i >= 0 && left > 0; i--) {
      const s = inv.slots[i]
      if (!s || s.id !== id || !!s.finish !== customised) continue
      const n = Math.min(left, s.count)
      s.count -= n
      left -= n
      if (s.count <= 0) clearSlot(inv, i)
    }
  return count - left
}

/** Take up to `count` from one slot. Returns the taken stack (or null). */
export function takeFromSlot(inv: Inventory, slot: number, count: number): Stack | null {
  const s = inv.slots[slot]
  if (!s) return null
  const n = Math.min(count, s.count)
  s.count -= n
  if (s.count <= 0) clearSlot(inv, slot)
  return { ...s, count: n }
}

export function countItems(inv: Inventory, id: string): number {
  return inv.slots.reduce((n, s) => n + (s && s.id === id ? s.count : 0), 0)
}

/** Put the stack of slot `a` on slot `b`: they swap, or merge when they hold the same item. Keeps the equipped item in hand. */
export function moveSlot(inv: Inventory, a: number, b: number, maxStack: (id: string) => number): boolean {
  return moveBetween(inv, a, inv.slots, b, maxStack)
}

/**
 * Put the stack of slot `a` on `cells[b]` of another row of cells (a chest), or — `into` — the other
 * way: the chest's stack onto slot `a`. What is in hand stays in hand while it stays in the pockets.
 */
export function moveBetween(inv: Inventory, a: number, cells: Array<Stack | null>, b: number, maxStack: (id: string) => number, into = false): boolean {
  const held = inv.equipped === null ? null : (inv.slots[inv.equipped] ?? null)
  if (!(into ? moveCell(cells, b, inv.slots, a, maxStack) : moveCell(inv.slots, a, cells, b, maxStack))) return false
  const at = held ? inv.slots.indexOf(held) : -1
  inv.equipped = at < 0 ? null : at
  return true
}

export function heldItem(inv: Inventory): string | null {
  return inv.equipped === null ? null : (inv.slots[inv.equipped]?.id ?? null)
}

/** Is what was in the hand, from this pocket, there still: put away, not dropped, eaten or given? */
export function stillHas(inv: Inventory, slot: number | null | undefined, id: string | null): boolean {
  return id === null || (typeof slot === 'number' && inv.slots[slot]?.id === id)
}

function clearSlot(inv: Inventory, i: number): void {
  inv.slots[i] = null
  if (inv.equipped === i) inv.equipped = null
}

/** Validate before payment. Leave the selected unit in its original (possibly equipped) slot. */
export function refinish(inv: Inventory, index: number, finish: Finish | undefined, pay: () => boolean, store?: (s: Stack) => void) {
  const slot = inv.slots[index]
  if (!slot || sameFinish(slot.finish, finish)) return 'unchanged'
  const spare = inv.slots.indexOf(null)
  if (slot.count > 1 && spare < 0 && !store) return 'full'
  if (!pay()) return 'funds'
  if (slot.count > 1) {
    const rest = { ...slot, count: slot.count - 1 }
    if (spare < 0) store!(rest)
    else inv.slots[spare] = rest
  }
  inv.slots[index] = { id: slot.id, count: 1, ...(finish ? { finish } : {}) }
  return 'done'
}
