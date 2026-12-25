/**
 * Things given out under an id that never was: the island rating's presents for 3, 7 and 9 stars (0.87–0.89) were
 * nameless stacks nobody could put out or sell. Islands saved with them get the things that were meant, wherever they
 * lie (pockets, the ground, chests, letters): each of those saves takes this step in its migrations.
 */
const MEANT: Record<string, string> = {
  'decor:planter_default': 'decor:planter_clay',
  'decor:wind_chime_default': 'decor:wind_chime_mint',
  'decor:mushroom_lamp_default': 'decor:mushroom_lamp_cream',
}

/** The item meant by an id: the same one, but for the few that never were. */
export const meantItem = (id: string): string => MEANT[id] ?? id

/** A stack of the thing that was meant. */
export const meantStack = <T extends { id: string }>(s: T): T => (MEANT[s.id] ? { ...s, id: MEANT[s.id]! } : s)

/** Slots (pockets, a chest) holding what was meant. */
export const meantSlots = <T extends { slots: ReadonlyArray<{ id: string } | null> }>(d: T): T => ({ ...d, slots: d.slots.map((s) => s && meantStack(s)) })
