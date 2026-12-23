/**
 * One step of the ripples on the water, in plain numbers: the same sum the WebGL step does in its
 * shader (`WAVE_STEP_GLSL`) and the WebGPU step does in its (`WAVE_STEP_WGSL`). It is the measure
 * both are held to, and it runs nowhere in the game's frame.
 *
 * A field is `WAVE_SIZE`² cells of height and speed. `levels` says at what height the water stands
 * under each cell, with one more cell on every side (a neighbour past the field's edge still decides
 * whether the ripple may cross to it); −1 is dry land.
 */
export const WAVE_SIZE = 128
/** Blocks to a cell. */
export const WAVE_CELL = 0.25
export const WAVE_IMPULSES = 12

export interface WaveImpulse {
  x: number
  z: number
  /** Blocks. */
  radius: number
  strength: number
  /** A unit heading for a wake; both zero for a ring. */
  dirX: number
  dirZ: number
  /** The level of the water it fell in: it stirs only the water of that level. */
  level: number
}

export interface WaveFrame {
  /** The world corner of the field, blocks. */
  originX: number
  originZ: number
  /** How far the field has moved since the last step, in cells. */
  shiftX: number
  shiftZ: number
  hasPrevious: boolean
  impulses: readonly WaveImpulse[]
}

export const waveField = (): Float32Array => new Float32Array(WAVE_SIZE * WAVE_SIZE * 2)
export const waveLevels = (): Float32Array => new Float32Array((WAVE_SIZE + 2) * (WAVE_SIZE + 2))

const N = WAVE_SIZE
const ROW = N + 2
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** What an impulse adds to the speed of the water at (wx, wz). */
export function waveKick(wave: WaveImpulse, wx: number, wz: number): number {
  const qx = (wx - wave.x) / wave.radius
  const qz = (wz - wave.z) / wave.radius
  const q2 = qx * qx + qz * qz
  if (q2 > 4) return 0
  let strength = Math.exp(-6 * q2)
  if (wave.dirX * wave.dirX + wave.dirZ * wave.dirZ > 0.5) {
    const back = -(qx * wave.dirX + qz * wave.dirZ)
    const side = Math.abs(qx * -wave.dirZ + qz * wave.dirX)
    const arm = side - 0.52 * back
    strength = smooth(0, 0.35, back) * (1 - smooth(0.65, 1.65, back)) * Math.exp(-32 * arm * arm)
  }
  return strength * wave.strength * 0.046
}

export function stepWaves(previous: Float32Array, next: Float32Array, levels: Float32Array, frame: WaveFrame): void {
  const { shiftX, shiftZ, hasPrevious, impulses } = frame
  const height = (x: number, y: number): number => {
    const ox = x + shiftX
    const oy = y + shiftZ
    return !hasPrevious || ox < 0 || oy < 0 || ox >= N || oy >= N ? 0 : previous[(oy * N + ox) * 2]!
  }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 2
      const l = (y + 1) * ROW + x + 1
      const level = levels[l]!
      if (level < 0) {
        next[o] = next[o + 1] = 0
        continue
      }
      const old = height(x, y)
      const ox = x + shiftX
      const oy = y + shiftZ
      const speed = !hasPrevious || ox < 0 || oy < 0 || ox >= N || oy >= N ? 0 : previous[(oy * N + ox) * 2 + 1]!
      const lap =
        (levels[l + 1] === level ? height(x + 1, y) : old) +
        (levels[l - 1] === level ? height(x - 1, y) : old) +
        (levels[l + ROW] === level ? height(x, y + 1) : old) +
        (levels[l - ROW] === level ? height(x, y - 1) : old) -
        4 * old
      let kick = 0
      const wx = frame.originX + (x + 0.5) * WAVE_CELL
      const wz = frame.originZ + (y + 0.5) * WAVE_CELL
      for (const wave of impulses) if (wave.level === level) kick += waveKick(wave, wx, wz)
      const edge = Math.min(x + 0.5, N - x - 0.5, y + 0.5, N - y - 0.5)
      const fade = smooth(0.5, 10, edge)
      const velocity = clamp(speed * (0.55 + 0.415 * fade) + 0.24 * lap + kick, -0.13, 0.13)
      next[o] = clamp((old + velocity) * (0.7 + 0.29 * fade), -0.22, 0.22) * fade
      next[o + 1] = velocity * fade
    }
}

/** The island's shoreline map as the step reads it: a texel a block, r the water's level, g that there is water, b that waves may run. */
export interface WaveShore {
  data: Uint8Array | null
  originX: number
  originZ: number
  sizeX: number
  sizeZ: number
  /** Does the map say where waves may run (its blue)? */
  mask: boolean
  /** The level past the map's edge, and everywhere when there is no map. */
  sea: number
}

/** The level of the water under a point of the world, −1 where a ripple cannot be. */
export function waterLevelAt(shore: WaveShore, x: number, z: number): number {
  const u = (x - shore.originX) / shore.sizeX
  const v = (z - shore.originZ) / shore.sizeZ
  if (!shore.data || u < 0 || v < 0 || u >= 1 || v >= 1) return shore.sea
  const o = (Math.floor(v * shore.sizeZ) * shore.sizeX + Math.floor(u * shore.sizeX)) * 4
  if (shore.data[o + 1]! < 2.55 || (shore.mask && shore.data[o + 2]! < 127.5)) return -1
  return shore.data[o]!
}

/** The levels under a field whose corner is at (originX, originZ), with the ring of cells around it. */
export function fillLevels(levels: Float32Array, shore: WaveShore, originX: number, originZ: number): void {
  for (let y = -1; y <= N; y++)
    for (let x = -1; x <= N; x++) levels[(y + 1) * ROW + x + 1] = waterLevelAt(shore, originX + (x + 0.5) * WAVE_CELL, originZ + (y + 0.5) * WAVE_CELL)
}

/** Numbers in a step's parameters as the WebGPU shader reads them: eight of the field, eight an impulse. */
export const WAVE_PARAMS = 8 + WAVE_IMPULSES * 8

export function packWaveParams(
  out: Float32Array,
  originX: number,
  originZ: number,
  shiftX: number,
  shiftZ: number,
  hasPrevious: boolean,
  impulses: readonly WaveImpulse[],
  count: number,
): void {
  out[0] = originX
  out[1] = originZ
  out[2] = shiftX
  out[3] = shiftZ
  out[4] = hasPrevious ? 1 : 0
  out[5] = count
  out[6] = out[7] = 0
  for (let i = 0; i < count; i++) {
    const wave = impulses[i]!
    const o = 8 + i * 8
    out[o] = wave.x
    out[o + 1] = wave.z
    out[o + 2] = wave.radius
    out[o + 3] = wave.strength
    out[o + 4] = wave.dirX
    out[o + 5] = wave.dirZ
    out[o + 6] = wave.level
    out[o + 7] = 0
  }
}

/** Where the field lies in the world. It follows a point in whole blocks, and not on every small move of it. */
export class WaveWindow {
  originX = 0
  originZ = 0
  /** Cells the field has moved by since the last step. */
  shiftX = 0
  shiftZ = 0

  /** Before a frame's steps. True when the field has been put elsewhere (it always is when there is nothing to keep). */
  follow(x: number, z: number, hasPrevious: boolean): boolean {
    const half = (WAVE_SIZE * WAVE_CELL) / 2
    if (hasPrevious && Math.abs(x - this.originX - half) <= 4 && Math.abs(z - this.originZ - half) <= 4) return false
    const left = Math.floor(x - half)
    const bottom = Math.floor(z - half)
    this.shiftX = (left - this.originX) / WAVE_CELL
    this.shiftZ = (bottom - this.originZ) / WAVE_CELL
    this.originX = left
    this.originZ = bottom
    return true
  }

  /** After each step: the move has been told. */
  stepped(): void {
    this.shiftX = this.shiftZ = 0
  }
}
