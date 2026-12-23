/** The rooms of the house, by the ids of their interiors. */
export const HOME = 'house:home'
/** The attic of the biggest house, up the stairs. */
export const ATTIC = 'house:attic'
/** The basement, down the stairs. */
export const BASEMENT = 'house:basement'
/** Rooms built on the sides of the hall, behind doors. */
export const ROOM_LEFT = 'house:room_left'
export const ROOM_RIGHT = 'house:room_right'
export const ROOM_BACK = 'house:room_back'
export const SIDE_ROOM = { left: ROOM_LEFT, right: ROOM_RIGHT, back: ROOM_BACK } as const
export const ROOMS = [HOME, ATTIC, BASEMENT, ROOM_LEFT, ROOM_RIGHT, ROOM_BACK] as const
export type Room = (typeof ROOMS)[number]
/** What the rooms are called (Russian; `t()` where shown). */
export const ROOM_NAMES: Record<Room, string> = {
  [HOME]: 'Зал',
  [ATTIC]: 'Мансарда',
  [BASEMENT]: 'Подвал',
  [ROOM_LEFT]: 'Комната слева',
  [ROOM_RIGHT]: 'Комната справа',
  [ROOM_BACK]: 'Комната сзади',
}
