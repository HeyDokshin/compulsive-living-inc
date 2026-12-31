// A full picture made into a light copy's (for skin_pictures.mjs --halve).

/**
 * The picture half as large. Of each four texels only those a piece covers count: halved as it lies, a picture takes the
 * ground between its pieces into their edges, and every seam is a dark line.
 * @param {import('./texels.mjs').Picture} picture
 * @param {(texel: number) => boolean} covered
 * @returns {import('./texels.mjs').Picture}
 */
export function halved({ size, data }, covered) {
  const half = size / 2
  const out = new Uint8ClampedArray(half * half * 4).fill(255)
  for (let y = 0; y < half; y++)
    for (let x = 0; x < half; x++) {
      const four = [0, 1, size, size + 1].map((step) => y * 2 * size + x * 2 + step)
      const own = four.filter(covered)
      const used = own.length ? own : four
      for (let k = 0; k < 3; k++) out[(y * half + x) * 4 + k] = used.reduce((s, i) => s + data[i * 4 + k], 0) / used.length
    }
  return { size: half, data: out }
}
