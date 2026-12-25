/**
 * How a small thing flies to where it lies: thrown down from the hands, sprung out of a stone, fallen out of a tree
 * (pure, tested in tests/shared/toss.test.ts). The thing itself lies there from the start; this is only how far from
 * there it is drawn, so nothing about it is saved.
 */
export interface TossRules {
  /** In the air till it lands (s). */
  seconds: number
  /** How high it is thrown over the straight way there (blocks); 0: it only falls. */
  arc: number
  /** How high it hops after landing, as a share of how high it was (0: it stays down). */
  bounce: number
  /** How flat it is at the moment it lands (share of its height it loses). */
  squash: number
  /** How big it is where it is let go (1: as it lies): it grows to its size on the way (a fruit on its branch). */
  size?: number
}

/** How far from its place it is drawn, how far it has turned over (radians), its height and its size (1: as it is). */
export interface TossPose {
  x: number
  y: number
  z: number
  roll: number
  tall: number
  size: number
}

/** A landing's wobble: how fast it dies down and how fast it goes (1/s), and how long till nothing is seen of it (s). */
const DAMP = 11
const WOBBLE = 30
const SETTLE = 0.35
/** Falling, it is drawn out by this share of the squash. */
const STRETCH = 0.35
/** A hop lower than this (blocks) is none. */
const LOW = 0.015

/** Falling it is the path of a throw as high as that: a quarter of the height falls straight from rest. */
const lift = (from: number, r: TossRules): number => (r.arc > 0 ? r.arc : Math.max(0, from) / 4)
/** The top of the way, and when it is (share of the way). */
function top(from: number, a: number): { k: number; high: number } {
  const k = a > 0 ? Math.max(0, (4 * a - from) / (8 * a)) : 0
  return { k, high: from * (1 - k) + 4 * a * k * (1 - k) }
}

/** Seconds from letting go till it lies still. */
export function tossTime(from: number, r: TossRules): number {
  const { k, high } = top(from, lift(from, r))
  const fall = r.seconds * (1 - k)
  let time = r.seconds
  for (let b = r.bounce, n = 0; n < 2 && high * b > LOW; n++, b *= r.bounce) time += 2 * Math.sqrt(b) * fall
  return time + (r.squash > 0 ? SETTLE : 0)
}

/**
 * The pose `age` seconds after letting go (below 0: still held at `from`), written into `out`. `from`: where it
 * was let go, seen from where it lands. False once it lies still.
 */
export function tossPose(age: number, from: Readonly<Omit<TossPose, 'tall' | 'size'>>, r: TossRules, out: TossPose): boolean {
  const k = Math.max(0, age / r.seconds)
  const a = lift(from.y, r)
  if (k < 1) {
    out.x = from.x * (1 - k)
    out.z = from.z * (1 - k)
    out.y = Math.max(Math.min(0, from.y), from.y * (1 - k) + 4 * a * k * (1 - k))
    out.roll = from.roll * (1 - k)
    out.tall = 1 + r.squash * STRETCH * k * k
    const hung = r.size ?? 1
    out.size = hung + (1 - hung) * k
    return true
  }
  out.x = out.y = out.z = out.roll = 0
  out.size = 1
  const { k: at, high } = top(from.y, a)
  const fall = r.seconds * (1 - at)
  let since = age - r.seconds
  let hit = r.squash
  for (let b = r.bounce, n = 0; n < 2 && high * b > LOW; n++, b *= r.bounce) {
    const hop = 2 * Math.sqrt(b) * fall
    if (since < hop) {
      const u = since / hop
      out.y = high * b * 4 * u * (1 - u)
      break
    }
    since -= hop
    hit *= Math.sqrt(r.bounce)
  }
  out.tall = 1 - hit * Math.exp(-since * DAMP) * Math.cos(since * WOBBLE)
  if (age < tossTime(from.y, r)) return true
  out.tall = 1
  return false
}
