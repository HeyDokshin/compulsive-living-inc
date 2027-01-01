// The broad lean taken out of a character's relief (for skin_pictures.mjs --level).

/** The lean is the mean over so many texels each way (of a picture 1024 wide)… */
const AROUND = 6
/** …that lie so near on the character (the file's units): the piece beside it in the picture is another part. */
const NEAR = 0.1
/** From here to the edge of the mark (1) it is taken out less and less. */
const FADE = 0.8

/**
 * A relief whose pieces lean each its own way as a whole draws their outlines on smooth skin as patches of light. Inside
 * the mark each texel loses what those around it share; threads and hairs, finer than that, stay.
 * @param {import('./texels.mjs').Picture} relief
 * @param {any} places from `placesOf`
 * @param {Required<import('./texels.mjs').Mark>} mark
 */
export function level({ size, data }, places, { x, y, z, rx, ry, rz }) {
  const was = data.slice()
  const around = Math.max(2, Math.round((AROUND * size) / 1024))
  for (let i = 0; i < size * size; i++) {
    const [px, py, pz] = places.subarray(i * 3, i * 3 + 3)
    const off = Math.hypot((px - x) / rx, (py - y) / ry, (pz - z) / rz)
    if (!(off < 1)) continue
    const [u, v] = [i % size, Math.floor(i / size)]
    let [across, down, n] = [0, 0, 0]
    for (let b = Math.max(0, v - around); b <= Math.min(size - 1, v + around); b++)
      for (let a = Math.max(0, u - around); a <= Math.min(size - 1, u + around); a++) {
        const j = b * size + a
        if (!(Math.abs(places[j * 3] - px) + Math.abs(places[j * 3 + 1] - py) + Math.abs(places[j * 3 + 2] - pz) < NEAR)) continue
        across += was[j * 4] - 128
        down += was[j * 4 + 1] - 128
        n++
      }
    const share = Math.min(1, (1 - off) / (1 - FADE)) / n
    const lean = [(was[i * 4] - 128 - across * share) / 127, (was[i * 4 + 1] - 128 - down * share) / 127]
    const up = Math.sqrt(Math.max(0, 1 - lean.reduce((s, l) => s + l * l, 0)))
    ;[...lean, up].forEach((l, k) => (data[i * 4 + k] = 128 + l * 127))
  }
}
