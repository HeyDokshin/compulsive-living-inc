// Broad phase in world cells. Bounds come from the same transformed vertices as the render mesh.
type Stone = { x: number; z: number; radius: number; low: number; high: number }
export class RockClearance {
  private cells = new Map<number, Stone[]>()
  /** The stones of each piece of the island. */
  private pieces = new Map<number, Stone[]>()
  constructor(private stride: number) {}
  add(x: number, z: number, radius: number, low: number, high: number, piece = 0) {
    const rock = { x, z, radius, low, high }
    const own = this.pieces.get(piece)
    if (own) own.push(rock)
    else this.pieces.set(piece, [rock])
    this.under(rock, (key) => {
      const bucket = this.cells.get(key)
      if (bucket) bucket.push(rock)
      else this.cells.set(key, [rock])
    })
  }
  /** The stones of the piece are gone. */
  drop(piece: number) {
    for (const rock of this.pieces.get(piece) ?? [])
      this.under(rock, (key) => {
        const bucket = this.cells.get(key)
        if (!bucket) return
        bucket.splice(bucket.indexOf(rock), 1)
        if (!bucket.length) this.cells.delete(key)
      })
    this.pieces.delete(piece)
  }
  private under({ x, z, radius }: Stone, visit: (key: number) => void) {
    for (let i = Math.floor(x - radius); i <= Math.floor(x + radius); i++)
      for (let j = Math.floor(z - radius); j <= Math.floor(z + radius); j++) visit(i + j * this.stride)
  }
  blocked(x: number, z: number, r: number, low: number, high: number) {
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++)
      for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) {
        const bucket = this.cells.get(i + j * this.stride)
        if (bucket)
          for (const rock of bucket) {
            if (rock.high < low || rock.low > high) continue
            if ((x - rock.x) ** 2 + (z - rock.z) ** 2 <= (r + rock.radius) ** 2) return true
          }
      }
    return false
  }
}
