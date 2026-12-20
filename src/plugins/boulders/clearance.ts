// Broad phase in world cells. Bounds come from the same transformed vertices as the render mesh.
type Stone = { x: number; z: number; radius: number; low: number; high: number }
export class RockClearance {
  private cells = new Map<number, Stone[]>()
  constructor(private stride: number) {}
  clear() {
    this.cells.clear()
  }
  add(x: number, z: number, radius: number, low: number, high: number) {
    const rock = { x, z, radius, low, high }
    for (let i = Math.floor(x - radius); i <= Math.floor(x + radius); i++)
      for (let j = Math.floor(z - radius); j <= Math.floor(z + radius); j++) {
        const key = i + j * this.stride
        const bucket = this.cells.get(key)
        if (bucket) bucket.push(rock)
        else this.cells.set(key, [rock])
      }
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
