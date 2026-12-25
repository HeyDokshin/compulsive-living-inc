import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three'

/** Texels across the tile, and the tile's own patterns: every period divides it, so it has no seam. */
export const SKIN_DETAIL_SIZE = 256

/** A lattice of random values, repeating after `w` × `h` cells, blended smoothly. */
function lattice(w: number, h: number, seed: number) {
  const v = new Float32Array(w * h)
  let s = seed
  for (let i = 0; i < v.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0
    v[i] = ((s >>> 8) & 0xffff) / 0xffff
  }
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number): number => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const u = ease(x - i)
    const t = ease(y - j)
    const at = (a: number, b: number) => v[(((b % h) + h) % h) * w + (((a % w) + w) % w)]!
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - t) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * t
  }
}

/**
 * What cloth, fur and leather are made of, finer than the characters' own pictures: heights around ½.
 * r: yarn (plied, a little fuzzy), g: strands running down, b: twill of trousers and coats, a: the grain of leather.
 */
export function skinDetailPixels(size = SKIN_DETAIL_SIZE): Uint8Array {
  const data = new Uint8Array(size * size * 4)
  const fuzz = lattice(64, 64, 11)
  const clump = lattice(24, 6, 23)
  const strand = lattice(64, 9, 37)
  const slub = lattice(16, 16, 41)
  const grain = lattice(40, 40, 53)
  const pores = lattice(20, 20, 67)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size]
      // yarns lie across, each twisted: a slanting light along it
      const yarn = Math.abs(Math.sin(Math.PI * v * 16))
      const twist = 0.5 + 0.5 * Math.sin(2 * Math.PI * (u * 24 + v * 16))
      const wool = 0.3 + 0.34 * Math.sqrt(yarn) + 0.16 * twist * yarn + 0.24 * (fuzz(u * 64, v * 64) - 0.5)
      const hair = 0.5 + 0.52 * (strand(u * 64, v * 9) - 0.5) + 0.34 * (clump(u * 24, v * 6) - 0.5)
      const twill = 0.5 + 0.2 * Math.sin(2 * Math.PI * (u * 24 + v * 24)) + 0.1 * Math.sin(2 * Math.PI * v * 48) + 0.24 * (slub(u * 16, v * 16) - 0.5)
      const cell = grain(u * 40, v * 40)
      const hide = 0.5 + 0.5 * (0.5 - Math.abs(cell - 0.5) * 2) * 0.55 + 0.3 * (pores(u * 20, v * 20) - 0.5)
      const o = (y * size + x) * 4
      ;[wool, hair, twill, hide].forEach((h, k) => (data[o + k] = Math.round(Math.min(1, Math.max(0, h)) * 255)))
    }
  return data
}

let shared: DataTexture | null = null
/** The tile, made when the first character needs it (one for all of them; it lives as long as the game). */
export function skinDetail(): DataTexture {
  if (shared) return shared
  const t = new DataTexture(skinDetailPixels(), SKIN_DETAIL_SIZE, SKIN_DETAIL_SIZE, RGBAFormat)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return (shared = t)
}
