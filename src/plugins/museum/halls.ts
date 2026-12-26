/** The museum's rooms: the lobby one comes into from the island, and the halls its doors lead to. */
import { EXTRA_HALLS } from './exhibits'

export const HALL_ID = 'museum:hall'

export const LOBBY = { id: HALL_ID, name: 'Холл музея', icon: '🏛️' } as const
/** The halls, in the order of their doors; each is laid out in museum.layouts.json5. */
export const WINGS = [
  { id: 'museum:hall_fish', name: 'Зал рыб', icon: '🐟' },
  { id: 'museum:hall_insects', name: 'Зал насекомых', icon: '🦋' },
  { id: 'museum:hall_stones', name: 'Зал камней и окаменелостей', icon: '🦴' },
  ...EXTRA_HALLS,
] as const
export const HALLS = [LOBBY, ...WINGS] as const
export const ALL_HALL_IDS: readonly string[] = HALLS.map((h) => h.id)
