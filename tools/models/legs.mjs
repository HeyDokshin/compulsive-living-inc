// Legs that a file has grown together below the crotch: the cuffs of the two were one piece where they touched, and at
// every step a strip of cloth was drawn out between them.
/** @typedef {import('./seams.mjs').Skin} Skin */

const LEG = /^(thigh|shin|foot|toe)\.?[LR]$/

/**
 * Of every triangle: whether it goes from one leg to the other. Held by legs alone, with corners on both sides of the middle.
 * @param {Skin} skin
 * @param {readonly string[]} bones by their numbers
 * @returns {number[]} where they begin in `index`
 */
export function legBridges({ position: p, joints, weights, index }, bones) {
  const leg = bones.map((name) => LEG.test(name))
  const held = (/** @type {number} */ i) => [0, 1, 2, 3].every((k) => !weights[i * 4 + k] || leg[Number(joints[i * 4 + k])])
  /** @type {number[]} */
  const out = []
  for (let t = 0; t < index.length; t += 3) {
    const corners = index.slice(t, t + 3)
    const x = corners.map((i) => Number(p[i * 3]))
    if (Math.min(...x) < 0 && Math.max(...x) > 0 && corners.every(held)) out.push(t)
  }
  return out
}

/**
 * Takes the legs apart in one part of a mesh: every corner there goes with the leg on its side alone, and what joined the
 * two is gone (the holes are for `closeWide`).
 * @param {Skin} skin changed in place
 * @param {(x: number, y: number, z: number) => boolean} inside where
 * @param {readonly string[]} bones by their numbers
 * @returns {number} how many triangles joined them
 */
export function partLegs(skin, inside, bones) {
  const { position: p, joints, weights, index } = skin
  const there = (/** @type {number} */ i) => inside(Number(p[i * 3]), Number(p[i * 3 + 1]), Number(p[i * 3 + 2]))
  const gone = new Set(legBridges(skin, bones).filter((t) => index.slice(t, t + 3).every(there)))
  skin.index = index.filter((_, i) => !gone.has(i - (i % 3)))
  for (let i = 0; i < p.length / 3; i++) {
    if (!there(i)) continue
    const own = Number(p[i * 3]) > 0 ? 'L' : 'R'
    /** @type {Map<number, number>} */
    const by = new Map()
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const name = String(bones[Number(joints[k])])
      const bone = LEG.test(name) ? bones.indexOf(name.slice(0, -1) + own) : Number(joints[k])
      if (weights[k]) by.set(bone, (by.get(bone) ?? 0) + Number(weights[k]))
    }
    const all = [...by]
    for (let k = 0; k < 4; k++) [joints[i * 4 + k], weights[i * 4 + k]] = all[k] ?? [0, 0]
  }
  return gone.size
}
