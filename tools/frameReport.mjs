/** What `tools/frame.mjs` makes of its numbers. No browser here, so that it is tested (`tests/tools/frame-report.test.ts`). */

/** Two runs of one build may differ by so much (a share of the frame); less than this is told as no change. */
export const NOISE = 0.03
/** As many triangles more or fewer are living things that wander in and out of the picture. */
const ALIKE = 0.05

/**
 * @typedef {{ quality: string, spot: string, ms: number, spread: number, buffer: [number, number], calls: number, triangles: number, residents?: number }} Scene
 * @typedef {{ source: string, low: boolean }} Power
 * @typedef {{ cpu: string, chrome: string, commit: string, version: string, power?: Power, scenes: Scene[] }} Run
 * @typedef {{ scene: string, before: number, after: number, ms: number, share: number, told: boolean }} Change
 */

/** @param {ReadonlyArray<number>} values */
export function median(values) {
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2
}

/**
 * How far the rounds lie apart, as a share of their middle. The one furthest from it (of three or more) is left out: something
 * else ran just then.
 * @param {ReadonlyArray<number>} rounds
 */
export function spread(rounds) {
  const mid = median(rounds)
  const kept = [...rounds].sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)).slice(0, rounds.length > 2 ? -1 : undefined)
  return mid ? (Math.max(...kept) - Math.min(...kept)) / mid : 0
}

/**
 * @param {ReadonlyArray<number>} base ms of the whole frame, a number for each round
 * @param {Readonly<Record<string, ReadonlyArray<number>>>} without ms without each part, in the same rounds
 */
export function summary(base, without) {
  /** @type {Record<string, { ms: number, saves: number }>} */
  const parts = {}
  for (const [part, rounds] of Object.entries(without)) parts[part] = { ms: median(rounds), saves: median(rounds.map((ms, i) => (base[i] ?? ms) - ms)) }
  return { ms: median(base), spread: spread(base), parts }
}

/** @param {Scene} s */
const nameOf = (s) => `${s.quality} ${s.spot}`

/**
 * @param {Run} before
 * @param {Run} after
 * @returns {[Scene, Scene][]} the scenes both have
 */
function pairs(before, after) {
  return before.scenes.flatMap((a) => {
    const b = after.scenes.find((s) => nameOf(s) === nameOf(a))
    return b ? [/** @type {[Scene, Scene]} */ ([a, b])] : []
  })
}

/**
 * @param {Run} before
 * @param {Run} after
 * @returns {Change[]} `told`: more than the noise
 */
export function compare(before, after) {
  return pairs(before, after).map(([a, b]) => {
    const share = a.ms ? (b.ms - a.ms) / a.ms : 0
    return { scene: nameOf(a), before: a.ms, after: b.ms, ms: b.ms - a.ms, share, told: Math.abs(share) > NOISE }
  })
}

/** @param {Power} power */
const fed = (power) => `${power.source}${power.low ? ', saving it' : ''}`

/**
 * @param {Run} run
 * @param {Run} other
 */
const missing = (run, other) => run.scenes.map(nameOf).filter((name) => !other.scenes.some((s) => nameOf(s) === name))

/**
 * What differs between two runs besides the build: with any of it the milliseconds do not speak of the code alone.
 * @param {Run} before
 * @param {Run} after
 * @returns {string[]}
 */
export function unlike(before, after) {
  const out = []
  if (before.cpu !== after.cpu) out.push(`another machine: ${before.cpu}, then ${after.cpu}`)
  if (before.chrome !== after.chrome) out.push(`another Chrome: ${before.chrome}, then ${after.chrome}`)
  if (before.power && after.power && fed(before.power) !== fed(after.power)) out.push(`on ${fed(before.power)}, then on ${fed(after.power)}`)
  for (const [when, names] of /** @type {const} */ ([
    ['before', missing(before, after)],
    ['after', missing(after, before)],
  ]))
    if (names.length) out.push(`measured only ${when}: ${names.join(', ')}`)
  for (const [a, b] of pairs(before, after)) {
    if (a.residents !== b.residents) out.push(`${nameOf(a)}: ${a.residents ?? '?'} residents, then ${b.residents ?? '?'}`)
    if (a.buffer.join() !== b.buffer.join()) out.push(`${nameOf(a)}: ${a.buffer.join('×')} pixels, then ${b.buffer.join('×')}`)
    if (Math.abs(b.triangles - a.triangles) > a.triangles * ALIKE) out.push(`${nameOf(a)}: ${a.triangles} triangles, then ${b.triangles}`)
  }
  return out
}
