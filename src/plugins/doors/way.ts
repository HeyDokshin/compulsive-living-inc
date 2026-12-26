/** Where a building's door is, and when its shutters are shut. Pure: tested in tests/plugins/doors/way.test.ts. */

/** What of a model's pieces this needs (`cut` in the model). */
export interface Leaf {
  outline: ReadonlyArray<readonly [number, number]>
  hinge: readonly [number, number, number]
  open: readonly [number, number, number]
}
export interface Way {
  /** The leaves by the names of their pieces. */
  leaves: Array<{ part: string; open: readonly [number, number, number] }>
  /** The middle of the threshold, in blocks from where the building stands. */
  x: number
  z: number
}

/** The door of a model: its pieces named `door…`; null if it has none. */
export function wayOf(cut: Readonly<Record<string, Leaf>> | undefined, scale: number): Way | null {
  const leaves = Object.entries(cut ?? {}).filter(([part]) => part.startsWith('door'))
  if (!leaves.length) return null
  const across = leaves.flatMap(([, l]) => l.outline.map(([x]) => x))
  return {
    leaves: leaves.map(([part, { open }]) => ({ part, open })),
    x: ((Math.min(...across) + Math.max(...across)) / 2) * scale,
    z: leaves[0]![1].hinge[2] * scale,
  }
}

/** How far (blocks) somebody at (x, z) is from the door of what stands at `at`. */
export function farFrom(way: Way, at: { x: number; z: number; rotY: number }, x: number, z: number): number {
  const c = Math.cos(at.rotY)
  const s = Math.sin(at.rotY)
  return Math.hypot(at.x + c * way.x + s * way.z - x, at.z - s * way.x + c * way.z - z)
}

/** Whose shutters go first: 0…1 by where a house stands, the same every evening. */
export function turnOf(x: number, z: number): number {
  const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return n - Math.floor(n)
}

/** Are shutters shut at this hour? `turn` (0…1): how late in `spread` hours this house's go, in the evening and in the morning. */
export function shutAt(hour: number, s: { from: number; to: number; spread: number }, turn: number): boolean {
  const late = s.spread * turn
  const since = (((hour - s.from - late) % 24) + 24) % 24
  const long = (((s.to - s.from) % 24) + 24) % 24
  return since < long
}
