/** What a head on another's body is measured by: whether anything is torn at the neck, and what a move does to the seam. */
import { SkinnedMesh, Vector3, type BufferAttribute, type BufferGeometry, type Object3D } from 'three'
import { overCollar, type Neck } from '../../src/engine/models/neckCut'
import type { SkinnedAnim } from '../../src/engine/models/skinnedTypes'

const SECTORS = 8
/** Corners so near the edge of a cut (the file's units) are its rim. */
const RIM = 0.015
/** No stump of a neck is wider. */
const STUMP = 0.0905
/** The lining of a collar is looked for so high over its edge, and so little outside of it (there are the cheeks and ears). */
const LINING = { high: 0.05, out: 0.02 }
/** Farther from the neck than this are hands and hems. */
const NEAR = 0.5

export const skinsOf = (view: Object3D): SkinnedMesh[] => {
  const skins: SkinnedMesh[] = []
  view.traverse((o) => void (o instanceof SkinnedMesh && skins.push(o)))
  return skins
}
export const triangles = (view: Object3D) => skinsOf(view).reduce((sum, s) => sum + s.geometry.index!.count / 3, 0)

const at = (g: BufferGeometry, i: number): [number, number, number] => {
  const p = g.attributes.position!
  return [p.getX(i), p.getY(i), p.getZ(i)]
}

/**
 * The edges of a skin round its neck that are not between just two triangles: `open` (a hole) by how high they are, and how
 * many are `crowded` (one skin on another). Corners in one place are one.
 */
export function tears(g: BufferGeometry, neck: Neck): { open: number[]; crowded: number } {
  const spots = new Map<string, number>()
  const spot = Array.from({ length: g.attributes.position!.count }, (_, i) => {
    const key = at(g, i)
      .map((v) => Math.round(v * 2e4))
      .join()
    return spots.get(key) ?? (spots.set(key, i), i)
  })
  const edges = new Map<string, number>()
  const index = g.index!
  for (let i = 0; i < index.count; i += 3) {
    const face = [0, 1, 2].map((k) => spot[index.getX(i + k)]!)
    if (new Set(face).size < 3) continue
    face.forEach((a, k) => {
      const b = face[(k + 1) % 3]!
      const key = `${Math.min(a, b)},${Math.max(a, b)}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    })
  }
  const open: number[] = []
  let crowded = 0
  for (const [key, n] of edges) {
    if (n === 2) continue
    const [x, y, z] = at(g, Number(key.split(',')[0]))
    if (Math.hypot(x, z - neck.z) > NEAR || Math.abs(overCollar(neck, x, y, z)) > 0.2) continue
    if (n === 1) open.push(y)
    else crowded++
  }
  return { open, crowded }
}

/** How much of a skin (in the file's units, squared) looks up close over the edge of the collar at the back: a jaw does not, what is left of a collar's lining does. */
export function linings(g: BufferGeometry, neck: Neck): number {
  const index = g.index!
  const [a, b, c, normal, middle] = Array.from({ length: 5 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3]
  const wide = Math.max(...neck.ring.map((r) => r[0])) + LINING.out
  let area = 0
  for (let i = 0; i < index.count; i += 3) {
    ;[a, b, c].forEach((p, k) => p.fromBufferAttribute(g.attributes.position as BufferAttribute, index.getX(i + k)))
    middle.copy(a).add(b).add(c).divideScalar(3)
    const over = overCollar(neck, middle.x, middle.y, middle.z)
    if (over < 0 || over > LINING.high || middle.z > neck.z || Math.hypot(middle.x, middle.z - neck.z) > wide) continue
    normal.copy(b).sub(a).cross(c.sub(a))
    const size = normal.length()
    if (normal.y > 0.1 * size) area += size / 2
  }
  return area
}

/** Which way the skin made under a jaw faces: out, and up. */
const UNDER = [0.3, -0.95] as const
/** That skin begins at the cut, and this is the highest a cut goes over the edge of a collar. */
const HIGHEST = 0.06

/** The corners along the cut with the eighth of the way round each is in, of a head (`stump`: how wide its neck is) or a body, and those where the neck ends. */
function rims(g: BufferGeometry, neck: Neck, stump: number) {
  const rim: Array<{ i: number; sector: number }> = []
  const end: number[] = []
  const level = neck.ring.reduce((sum, r) => sum + r[1], 0) / neck.ring.length
  const n = new Vector3()
  for (let i = 0; i < g.attributes.position!.count; i++) {
    const [x, y, z] = at(g, i)
    const r = Math.hypot(x, z - neck.z)
    n.fromBufferAttribute(g.attributes.normal as BufferAttribute, i).normalize()
    const under = ((n.x * x + n.z * (z - neck.z)) / (r || 1)) * UNDER[0] + n.y * UNDER[1] > 0.99
    const over = Math.abs(overCollar(neck, x, y, z))
    if (r < NEAR && r > stump && (stump ? under && over < HIGHEST : over < RIM))
      rim.push({ i, sector: Math.floor((Math.atan2(x, z - neck.z) / (Math.PI * 2) + 1) * SECTORS) % SECTORS })
    if (r <= stump && Math.abs(level - 0.13 - y) < 1e-4) end.push(i)
  }
  return { rim, end }
}

/**
 * How the head of `view` sits, in the units of the body's file along its chest: `lift`, how far the jaw is over the collar where
 * it is farthest (all round, by eighths), and `cover`, how far the end of its neck is under the collar's lowest eighth.
 */
export function seat(view: Object3D, head: Neck, body: Neck): () => { lift: number; cover: number } {
  const skins = skinsOf(view)
  const top = skins.find((s) => s.name === 'head')!
  const trunk = skins.find((s) => s !== top)!
  const chest = view.getObjectByName('spine003')!
  const [jaw, collar] = [rims(top.geometry, head, STUMP), rims(trunk.geometry, body, 0)]
  const p = new Vector3()
  const now = (s: SkinnedMesh, i: number) => chest.worldToLocal(s.localToWorld(s.getVertexPosition(i, p)))
  const round = (s: SkinnedMesh, rim: typeof jaw.rim) => {
    const all = Array.from({ length: SECTORS }, () => [0, 0] as [number, number])
    for (const { i, sector } of rim) {
      all[sector]![0] += now(s, i).y
      all[sector]![1]++
    }
    return all.map(([sum, n]) => sum / n)
  }
  return () => {
    view.updateMatrixWorld(true)
    const under = round(trunk, collar.rim)
    const over = round(top, jaw.rim)
    const end = Math.max(...jaw.end.map((i) => now(top, i).y))
    return { lift: Math.max(...over.map((y, i) => y - under[i]!)), cover: Math.min(...under) - end }
  }
}

/** What is asked of a neck by the moves of the game: those that bend it most, on foot and from a seat, and one of each other kind. */
const MOVES = ['nod', 'sad', 'clap', 'skyward', 'chop', 'seatedNod', 'seatedSad']
/** Walking and running: the gait, and how many blocks a second. */
const PACES = [
  [1, 1.6],
  [1.4, 3],
] as const

/** The worst of how a head sits while its owner stands, does all of `MOVES`, walks and runs. */
export function worst(view: Object3D, head: Neck, body: Neck): { lift: number; cover: number } {
  const anim = view.userData.skinned as SkinnedAnim
  const look = seat(view, head, body)
  const out = { lift: -Infinity, cover: Infinity }
  const see = () => {
    const { lift, cover } = look()
    // (not Math.max: a sector with no rim in it must not pass)
    out.lift = lift <= out.lift ? out.lift : lift
    out.cover = cover >= out.cover ? out.cover : cover
  }
  /** Plays on for so many seconds, and looks ten times in each. */
  const watch = (seconds: number, pace?: (typeof PACES)[number]) => {
    for (let i = 1; i <= seconds * 30; i++) {
      if (pace) anim.gait(pace[0], pace[1])
      anim.update(1 / 30)
      if (i % 3 === 0) see()
    }
  }
  watch(0.3)
  for (const move of MOVES) {
    if (!anim.once(move)) throw new Error(`nobody has the move "${move}"`)
    watch(1.6)
  }
  for (const pace of PACES) watch(2, pace)
  return out
}
