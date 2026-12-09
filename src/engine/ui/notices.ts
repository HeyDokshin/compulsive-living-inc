/**
 * Notifications in a save: what the phone keeps (achievements, tasks, letters…), read or not. Pure:
 * no DOM, tested in Vitest. Broken entries of a save are dropped, not the whole list.
 */
import { z } from 'zod'

/** A notification as it is kept (and saved). */
export interface Notice {
  key: number
  text: string
  /** An image URL (an item icon) or a short text such as an emoji. */
  icon?: string
  /** When it came (ms, wall clock). */
  at: number
  read: boolean
}

/** Notifications kept (the oldest drop off). */
export const NOTICES_KEPT = 50

/** Version of the saved shape (`engine:notices`). */
export const NOTICES_VERSION = 1

const SavedNotice = z.object({
  text: z.string(),
  icon: z.string().optional(),
  at: z.number().finite(),
  read: z.boolean(),
})
export type SavedNotice = z.infer<typeof SavedNotice>

/** What goes into the save (keys are the page's own, not saved). */
export function saveNotices(list: readonly Notice[]): SavedNotice[] {
  return list.map(({ text, icon, at, read }) => (icon === undefined ? { text, at, read } : { text, icon, at, read }))
}

/** Back from a save: the valid entries, newest first, at most `NOTICES_KEPT`, keyed from `nextKey`. */
export function loadNotices(data: unknown, nextKey: () => number): Notice[] {
  if (!Array.isArray(data)) return []
  const out: Notice[] = []
  for (const raw of data) {
    const r = SavedNotice.safeParse(raw)
    if (r.success) out.push({ key: nextKey(), ...r.data })
  }
  return out.sort((a, b) => b.at - a.at).slice(0, NOTICES_KEPT)
}
