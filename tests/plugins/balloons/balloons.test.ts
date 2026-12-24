import { describe, expect, it } from 'vitest'
import {
  BalloonRewardSchema,
  canFitInInventory,
  claimBalloonReward,
  freshBalloonState,
  loadBalloonState,
  markBalloonMissed,
  recoverableBalloons,
  scheduleBalloon,
  type BalloonRewardDef,
} from '../../../src/plugins/balloons/state'
import { addItems, countItems, createInventory, removeItems } from '../../../src/plugins/items/inventory'
import { repoJson5 } from '../../helpers/content'

const loadPackRewards = (): BalloonRewardDef[] => {
  const raw = repoJson5<{ entries: unknown[] }>('content/balloons/balloons.rewards.json5')
  return raw.entries.map((entry) => BalloonRewardSchema.parse(entry))
}
/** A reward of the test's own: three logs, whatever the pack as shipped gives. */
const WOOD: BalloonRewardDef[] = [BalloonRewardSchema.parse({ id: 'test:wood_bundle', title: 'Wood', itemId: 'core:wood', count: 3 })]

describe('floating surprise balloons (HEY-53)', () => {
  it('validates the balloons reward content pack', () => {
    const defs = loadPackRewards()
    expect(defs.length).toBeGreaterThanOrEqual(4)
    expect(new Set(defs.map((d) => d.id)).size).toBe(defs.length)
  })

  it('supports miss -> reload -> recovery -> claim -> reload and blocks repeat recovery after claim', () => {
    const defs = WOOD
    const inv = createInventory(4)
    let state = freshBalloonState()

    // 1. Spawn a balloon and miss it (visual despawn is NOT a claim).
    const rec = scheduleBalloon(state, defs, 10)!
    expect(rec.status).toBe('flying')
    expect(markBalloonMissed(state, rec.id)).toBe(true)
    expect(recoverableBalloons(state).map((r) => r.id)).toEqual([rec.id])

    // 2. Reload from serialized island save: missed reward remains recoverable.
    const serializedAfterMiss = JSON.parse(JSON.stringify(state))
    state = loadBalloonState(serializedAfterMiss)
    expect(recoverableBalloons(state).map((r) => r.id)).toEqual([rec.id])

    // 3. Recover and claim into inventory.
    const claimRes = claimBalloonReward(state, rec.id, 11, (itemId, count) => {
      if (!canFitInInventory(inv, itemId, count, 30)) return false
      return addItems(inv, itemId, count, 30) === 0
    })
    expect(claimRes.ok).toBe(true)
    expect(countItems(inv, rec.itemId)).toBe(rec.count)
    expect(recoverableBalloons(state)).toHaveLength(0)

    // 4. Reload after claim: reward is NOT available again.
    const serializedAfterClaim = JSON.parse(JSON.stringify(state))
    state = loadBalloonState(serializedAfterClaim)
    expect(recoverableBalloons(state)).toHaveLength(0)

    // 5. Attempting recovery again after claim fails and does not duplicate items.
    const repeat = claimBalloonReward(state, rec.id, 12, (itemId, count) => addItems(inv, itemId, count, 30) === 0)
    expect(repeat).toEqual({ ok: false, reason: 'already_claimed' })
    expect(countItems(inv, rec.itemId)).toBe(rec.count)
  })

  it('does not consume or partially deliver a reward when inventory is full', () => {
    const state = freshBalloonState()
    const rec = scheduleBalloon(state, WOOD, 5)!
    markBalloonMissed(state, rec.id)

    // Fill all 2 pockets completely with non-stacking or full stacks.
    const inv = createInventory(2)
    addItems(inv, 'core:stone', 30, 30)
    addItems(inv, 'core:apple', 10, 10)

    const blocked = claimBalloonReward(state, rec.id, 5, (itemId, count) => {
      if (!canFitInInventory(inv, itemId, count, 30)) return false
      return addItems(inv, itemId, count, 30) === 0
    })
    expect(blocked).toEqual({ ok: false, reason: 'inventory_full' })
    expect(countItems(inv, rec.itemId)).toBe(0)
    expect(recoverableBalloons(state).map((r) => r.id)).toEqual([rec.id])

    // Even if only 1 unit could fit out of 3, full reward must not be partially consumed.
    removeItems(inv, 'core:apple', 10)
    addItems(inv, rec.itemId, 29, 30) // only 1 unit of room left
    const partialBlocked = claimBalloonReward(state, rec.id, 5, (itemId, count) => {
      if (!canFitInInventory(inv, itemId, count, 30)) return false
      return addItems(inv, itemId, count, 30) === 0
    })
    expect(partialBlocked).toEqual({ ok: false, reason: 'inventory_full' })
    expect(countItems(inv, rec.itemId)).toBe(29)
    expect(recoverableBalloons(state).map((r) => r.id)).toEqual([rec.id])

    // Free enough space: now recovery succeeds cleanly.
    removeItems(inv, rec.itemId, 5)
    const ok = claimBalloonReward(state, rec.id, 5, (itemId, count) => {
      if (!canFitInInventory(inv, itemId, count, 30)) return false
      return addItems(inv, itemId, count, 30) === 0
    })
    expect(ok.ok).toBe(true)
    expect(countItems(inv, rec.itemId)).toBe(24 + 3)
    expect(recoverableBalloons(state)).toHaveLength(0)
  })

  it('normalizes an in-flight balloon to missed on reload and loads legacy saves safely', () => {
    const defs = WOOD
    const flyingState = freshBalloonState()
    const rec = scheduleBalloon(flyingState, defs, 3)!
    expect(rec.status).toBe('flying')

    const reloaded = loadBalloonState(JSON.parse(JSON.stringify(flyingState)))
    expect(recoverableBalloons(reloaded).map((r) => r.id)).toEqual([rec.id])

    // Legacy save with undefined or empty object loads without error.
    expect(loadBalloonState(undefined)).toEqual(freshBalloonState())
    expect(loadBalloonState({})).toEqual(freshBalloonState())
  })
})
