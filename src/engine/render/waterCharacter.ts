/**
 * What kind of water stands where: a pond is still, a river runs down to the sea, the sea rolls in.
 * A map of the island, four bytes a column, which the water's shader reads: how still it is (R), which
 * way it runs (G, B: x and z, 128 = none) and how strongly (A). Built from what the generator knows
 * (which water is a river, which a pond); the sea and the land are zeros.
 */
import type { WaterKind } from '../world/places'

export interface WaterCharacter {
  sizeX: number
  sizeZ: number
  /** R still, G flow x, B flow z, A flow strength — per column. */
  data: Uint8Array
}

/** How far around a column the run of the river is felt out (columns): bends come out round. */
const FEEL = 2
const NONE = 0xffff

export function waterCharacter(sizeX: number, sizeZ: number, kindAt: (x: number, z: number) => WaterKind | null): WaterCharacter {
  const n = sizeX * sizeZ
  const data = new Uint8Array(n * 4)
  const river = new Uint8Array(n)
  // how many columns of river there are down to the sea
  const down = new Uint16Array(n).fill(NONE)
  const queue: number[] = []
  const sea = (x: number, z: number) => x < 0 || z < 0 || x >= sizeX || z >= sizeZ || kindAt(x, z) === 'sea'
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      const k = kindAt(x, z)
      data[i * 4 + 1] = data[i * 4 + 2] = 128
      if (k === 'pond') data[i * 4] = 255
      if (k !== 'river') continue
      river[i] = 1
      if (sea(x + 1, z) || sea(x - 1, z) || sea(x, z + 1) || sea(x, z - 1)) {
        down[i] = 0
        queue.push(i)
      }
    }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!
    const x = i % sizeX
    const z = (i - x) / sizeX
    const step = (j: number, ok: boolean) => {
      if (!ok || !river[j] || down[j] !== NONE) return
      down[j] = down[i]! + 1
      queue.push(j)
    }
    step(i + 1, x + 1 < sizeX)
    step(i - 1, x > 0)
    step(i + sizeX, z + 1 < sizeZ)
    step(i - sizeX, z > 0)
  }
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      if (!river[i]) continue
      const o = i * 4
      if (down[i] === NONE) {
        // it reaches no sea: a long pond
        data[o] = 255
        continue
      }
      // downstream: towards the columns nearer the sea (the sea itself is one nearer still)
      let fx = 0
      let fz = 0
      for (let dz = -FEEL; dz <= FEEL; dz++)
        for (let dx = -FEEL; dx <= FEEL; dx++) {
          if (!dx && !dz) continue
          const nx = x + dx
          const nz = z + dz
          let d: number
          if (sea(nx, nz)) d = -1
          else {
            const j = nx + nz * sizeX
            if (!river[j] || down[j] === NONE) continue
            d = down[j]!
          }
          const w = (down[i]! - d) / (dx * dx + dz * dz)
          fx += dx * w
          fz += dz * w
        }
      const len = Math.hypot(fx, fz)
      if (len < 1e-6) continue
      data[o + 1] = Math.round(128 + (fx / len) * 127)
      data[o + 2] = Math.round(128 + (fz / len) * 127)
      data[o + 3] = 255
    }
  return { sizeX, sizeZ, data }
}

const at = (m: WaterCharacter, x: number, z: number) => (x + z * m.sizeX) * 4

/** How still the water in a column is (0…1). */
export function stillAt(m: WaterCharacter, x: number, z: number): number {
  return m.data[at(m, x, z)]! / 255
}

/** Which way the water in a column runs, and how strongly (0…1). */
export function flowAt(m: WaterCharacter, x: number, z: number): { x: number; z: number; strength: number } {
  const o = at(m, x, z)
  return { x: (m.data[o + 1]! - 128) / 127, z: (m.data[o + 2]! - 128) / 127, strength: m.data[o + 3]! / 255 }
}
