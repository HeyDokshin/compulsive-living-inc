/**
 * Floating surprise balloon reward state (HEY-53).
 *
 * Visual balloon entity lifetime is intentionally decoupled from island-scoped reward state:
 * when a floating balloon drifts away and despawns, its record transitions from `'flying'`
 * to `'missed'` (never `'claimed'`). Unclaimed rewards remain recoverable across reloads,
 * and a reward is only marked `'claimed'` after full delivery succeeds.
 */
import { z } from '@sdk'

export interface InventoryLike {
  readonly slots: ReadonlyArray<{ readonly id: string; readonly count: number } | null>
}

export const BalloonRewardSchema = z.object({
  id: z.string(),
  title: z.string(),
  itemId: z.string(),
  count: z.number().int().min(1).default(1),
  color: z.string().default('#e85d5d'),
})
export type BalloonRewardDef = z.infer<typeof BalloonRewardSchema>

export type BalloonRewardStatus = 'flying' | 'missed' | 'claimed'

export interface BalloonRewardRecord {
  id: string
  day: number
  rewardId: string
  itemId: string
  count: number
  status: BalloonRewardStatus
  claimedDay?: number
}

export interface BalloonState {
  seq: number
  lastSpawnDay: number
  records: Record<string, BalloonRewardRecord>
}

export const freshBalloonState = (): BalloonState => ({
  seq: 0,
  lastSpawnDay: -1,
  records: {},
})

/** Safely load persisted balloon state (including legacy saves with missing/empty data). */
export function loadBalloonState(data: unknown): BalloonState {
  const out = freshBalloonState()
  if (!data || typeof data !== 'object') return out
  const d = data as Partial<BalloonState>
  if (typeof d.seq === 'number' && Number.isFinite(d.seq) && d.seq >= 0) out.seq = Math.floor(d.seq)
  if (typeof d.lastSpawnDay === 'number' && Number.isFinite(d.lastSpawnDay)) out.lastSpawnDay = Math.floor(d.lastSpawnDay)
  if (d.records && typeof d.records === 'object') {
    for (const [id, raw] of Object.entries(d.records)) {
      if (!raw || typeof raw !== 'object') continue
      const r = raw as Partial<BalloonRewardRecord>
      if (typeof r.rewardId !== 'string' || typeof r.itemId !== 'string' || typeof r.count !== 'number' || r.count < 1) continue
      const status: BalloonRewardStatus = r.status === 'claimed' ? 'claimed' : 'missed'
      // Note: any balloon that was `'flying'` when saved has no live entity after reload,
      // so normalizing `'flying'` -> `'missed'` preserves recoverability across reloads.
      out.records[id] = {
        id: typeof r.id === 'string' ? r.id : id,
        day: typeof r.day === 'number' ? r.day : 0,
        rewardId: r.rewardId,
        itemId: r.itemId,
        count: Math.floor(r.count),
        status,
        ...(status === 'claimed' && typeof r.claimedDay === 'number' ? { claimedDay: r.claimedDay } : {}),
      }
    }
  }
  return out
}

/** Schedule a new surprise balloon reward occurrence and return its record. */
export function scheduleBalloon(state: BalloonState, defs: readonly BalloonRewardDef[], day: number): BalloonRewardRecord | null {
  if (!defs.length) return null
  const def = defs[state.seq % defs.length]!
  const id = `balloon:${day}:${state.seq}`
  state.seq += 1
  state.lastSpawnDay = day
  const rec: BalloonRewardRecord = {
    id,
    day,
    rewardId: def.id,
    itemId: def.itemId,
    count: def.count,
    status: 'flying',
  }
  state.records[id] = rec
  return rec
}

/** Mark a flying balloon as missed when its visual entity despawns without being claimed. */
export function markBalloonMissed(state: BalloonState, recordId: string): boolean {
  const rec = state.records[recordId]
  if (!rec || rec.status !== 'flying') return false
  rec.status = 'missed'
  return true
}

/** All unclaimed rewards currently waiting on the recovery surface. */
export function recoverableBalloons(state: BalloonState): BalloonRewardRecord[] {
  return Object.values(state.records)
    .filter((r) => r.status === 'missed')
    .sort((a, b) => a.day - b.day || a.id.localeCompare(b.id))
}

/** Check whether an entire stack of `count` units fits in `inv` without mutating it. */
export function canFitInInventory(inv: InventoryLike | undefined, itemId: string, count: number, maxStack: number): boolean {
  if (!inv || count <= 0) return false
  let remaining = count
  for (const slot of inv.slots) {
    if (slot && slot.id === itemId && slot.count < maxStack) {
      remaining -= maxStack - slot.count
      if (remaining <= 0) return true
    }
  }
  for (const slot of inv.slots) {
    if (slot === null) {
      remaining -= maxStack
      if (remaining <= 0) return true
    }
  }
  return false
}

export type ClaimResult = { ok: true; record: BalloonRewardRecord } | { ok: false; reason: 'not_found' | 'already_claimed' | 'inventory_full' }

/**
 * Attempt to claim a balloon reward (either in-flight or via recovery).
 * Calls `deliver` BEFORE mutating status so a failed delivery (e.g. full pockets)
 * never consumes or marks the reward as claimed.
 */
export function claimBalloonReward(state: BalloonState, recordId: string, day: number, deliver: (itemId: string, count: number) => boolean): ClaimResult {
  const rec = state.records[recordId]
  if (!rec) return { ok: false, reason: 'not_found' }
  if (rec.status === 'claimed') return { ok: false, reason: 'already_claimed' }
  if (!deliver(rec.itemId, rec.count)) return { ok: false, reason: 'inventory_full' }
  rec.status = 'claimed'
  rec.claimedDay = day
  return { ok: true, record: rec }
}
