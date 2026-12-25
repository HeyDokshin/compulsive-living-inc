/** Is a room (an interior's id) on a list of ids, where `prefix*` stands for every id that begins so (`house:*`)? */
export function inRooms(list: readonly string[], room: string): boolean {
  for (const id of list) if (id === room || (id.endsWith('*') && room.startsWith(id.slice(0, -1)))) return true
  return false
}
