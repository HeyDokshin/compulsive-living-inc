/**
 * The collision blocks of a room's wall (pure, tested in tests/shared/roomWalls.test.ts). A room's world is made
 * anew each time one enters it, but a room is also rebuilt in place (a new level, a wall height changed in the
 * panel): a wall rebuilt lower must lose the blocks that stood above it.
 */

export interface WallWorld {
  readonly height: number
  readonly AIR: string
  getBlock(x: number, y: number, z: number): string
  setBlock(x: number, y: number, z: number, id: string): unknown
}

/** One cell of a room's wall ring: `walls` blocks of `block` from row `from` up, air above them to the top of the
 * world. `block` null is a doorway: air all the way. */
export function wallColumn(world: WallWorld, x: number, z: number, from: number, walls: number, block: string | null): void {
  for (let y = from; y < world.height; y++) {
    const id = block !== null && y < from + walls ? block : world.AIR
    if (world.getBlock(x, y, z) !== id) world.setBlock(x, y, z, id)
  }
}
