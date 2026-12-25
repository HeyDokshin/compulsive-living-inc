// Which share of a sleeve's skin the arm carries (see sleeves.mjs, which does it to the files).
import { places } from './seams.mjs'

const ARM = /^(upper_arm|forearm|hand|f_middle|thumb)/
/** Passes that even the armpit out, each corner toward its neighbours: a step there folds into a flap. */
const PASSES = 12
/** Half the width of the band in which the arm takes over, along it and up from the flank. */
const BAND = 0.07

/** @param {number} v @param {number} a @param {number} b */
const ease = (v, a, b) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Raises the arms' share where a sleeve was left on the body; no share ever falls. Returns how many corners changed.
 * @param {import('./seams.mjs').Skin} skin changed in place
 * @param {string[]} bones
 * @param {{ edge: number, under: number, over: number, shoulder: number }} at
 */
export function wholeSleeves(skin, bones, { edge, under, over, shoulder }) {
  const { position: P, joints: J, weights: W } = skin
  const count = P.length / 3
  const isArm = bones.map((b) => ARM.test(b))
  const place = places(P)
  const n = Math.max(...place) + 1
  const was = new Float64Array(n)
  const want = new Float64Array(n)
  /** 1 in the armpit, where shares are evened out; past the edge the arm has it all. */
  const free = new Uint8Array(n)
  for (let i = 0; i < count; i++) {
    const x = Math.abs(P[i * 3] ?? 0)
    const y = P[i * 3 + 1] ?? 0
    let arm = 0
    for (let k = i * 4; k < i * 4 + 4; k++) if (isArm[J[k] ?? 0]) arm += W[k] ?? 0
    const p = place[i] ?? 0
    was[p] = arm
    const sleeve = y > under ? ease(x, shoulder - BAND, shoulder + BAND) * ease(y, under, under + BAND) : 0
    want[p] = x > edge && y > under && y < over ? 1 : Math.max(arm, y < under + 2 * BAND ? sleeve : 0)
    free[p] = x <= edge && x > shoulder - BAND && Math.abs(y - under) < 2 * BAND ? 1 : 0
  }
  /** @type {Set<number>[]} */
  const near = Array.from({ length: n }, () => new Set())
  for (let t = 0; t < skin.index.length; t += 3) {
    const [a = 0, b = 0, c = 0] = [0, 1, 2].map((k) => place[skin.index[t + k] ?? 0])
    near[a]?.add(b).add(c)
    near[b]?.add(a).add(c)
    near[c]?.add(a).add(b)
  }
  for (let pass = 0; pass < PASSES; pass++) {
    const before = want.slice()
    for (let p = 0; p < n; p++) {
      const by = near[p]
      if (!free[p] || !by?.size) continue
      let sum = 0
      for (const q of by) sum += before[q] ?? 0
      want[p] = ((before[p] ?? 0) + sum / by.size) / 2
    }
  }
  let moved = 0
  for (let i = 0; i < count; i++) {
    const p = place[i] ?? 0
    const share = Math.max(was[p] ?? 0, want[p] ?? 0)
    if (share - (was[p] ?? 0) < 0.005) continue
    moved++
    give(i, share, bones.indexOf((P[i * 3] ?? 0) > 0 ? 'upper_arm.L' : 'upper_arm.R'))
  }
  return moved

  /** The arm's bones of a corner grow to `share` together, the others shrink; `first` comes in where there was none.
   * @param {number} i @param {number} share @param {number} first */
  function give(i, share, first) {
    const own = [0, 1, 2, 3].map((k) => i * 4 + k)
    let arm = own.reduce((s, k) => s + (isArm[J[k] ?? 0] ? (W[k] ?? 0) : 0), 0)
    if (arm < 1e-4) {
      const least = own.reduce((a, b) => ((W[b] ?? 0) < (W[a] ?? 0) ? b : a))
      J[least] = first
      W[least] = arm = 1e-4
    }
    const rest = own.reduce((s, k) => s + (isArm[J[k] ?? 0] ? 0 : (W[k] ?? 0)), 0)
    for (const k of own) W[k] = (W[k] ?? 0) * (isArm[J[k] ?? 0] ? share / arm : rest > 0 ? (1 - share) / rest : 0)
  }
}
