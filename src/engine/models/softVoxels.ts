/**
 * Soft-edged things from voxel models (pure, no three.js). The whole model is one solid: faces that lie in one
 * plane run on without a joint, whatever colours meet there, and only its true outer edges are rounded. Inside
 * corners stay sharp. The rounding has the faces' own normals at its borders, so the light rolls over it.
 */
import { BULGE, cornerOf } from './softCorners'
import type { GeometryData, VoxelModel } from './voxelModel'

/** The widest rounding: past half a voxel the two edges of a thin board would meet. */
const MOST = 0.45
const NO_JOINTS = [false, false, false, false]

/**
 * The surface of a voxel model with edges rounded by `radius` voxels, positions relative to `pivot`. Flat pieces are
 * at most `maxMerge` voxels long: longer ones would show the curved world's bend. With `seams` it also tells where
 * voxels of different kinds meet flush (`seam`). A long piece beside short ones shares no vertices with them, and the
 * background would glint through between the two: `lap` (voxels) lays pieces that far over each other.
 */
export function buildSoftVoxels(
  m: VoxelModel,
  pivot: readonly [number, number, number],
  radius: number,
  maxMerge = Infinity,
  seams = false,
  lap = 0,
): GeometryData {
  const r = Math.min(MOST, Math.max(0.01, radius))
  const size = m.size
  const stride = [1, size[0] * size[2], size[0]] as const
  const seam: number[] = []
  const out: GeometryData = { position: [], normal: [], colorIndex: [], index: [], ...(seams && { seam }) }
  const color = (x: number, y: number, z: number) =>
    x < 0 || y < 0 || z < 0 || x >= size[0] || y >= size[1] || z >= size[2] ? 0 : m.voxels[x * stride[0] + y * stride[1] + z * stride[2]]!

  // which of the eight voxels round every lattice point are filled
  const [px, py, pz] = [size[0] + 1, size[1] + 1, size[2] + 1]
  const configs = new Uint8Array(px * py * pz)
  const point = (x: number, y: number, z: number) => x + px * (z + pz * y)
  for (let y = 0; y < size[1]; y++)
    for (let z = 0; z < size[2]; z++)
      for (let x = 0; x < size[0]; x++) {
        if (!color(x, y, z)) continue
        for (let c = 0; c < 8; c++) {
          const k = point(x + (c & 1), y + ((c >> 1) & 1), z + ((c >> 2) & 1))
          configs[k] = configs[k]! | (1 << (7 - c))
        }
      }

  const vertex = (p: readonly number[], n: readonly number[], c: number, joint = 0) => {
    out.position.push(p[0]! - pivot[0], p[1]! - pivot[1], p[2]! - pivot[2])
    out.normal.push(n[0]!, n[1]!, n[2]!)
    out.colorIndex.push(c)
    if (seams) seam.push(joint)
  }
  const quad = (flip: boolean) => {
    const base = out.position.length / 3 - 4
    if (flip) out.index.push(base, base + 2, base + 1, base, base + 3, base + 2)
    else out.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  // --- flat faces: every voxel's face in nine pieces, those by a rounded edge left out, the rest merged ---
  const most = maxMerge * 3
  const at = [0, 0, 0]
  const read = () => color(at[0]!, at[1]!, at[2]!)
  const config = () => configs[point(at[0]!, at[1]!, at[2]!)]!
  /** Where the border of piece `i` (three to a voxel) lies. */
  const line = (i: number) => Math.floor(i / 3) + [0, r, 1 - r][i % 3]!
  for (const d of [0, 1, 2] as const) {
    const u = (d + 1) % 3
    const v = (d + 2) % 3
    const nu = size[u]! * 3
    const nv = size[v]! * 3
    // a colour, and (× 256) the sides on which another piece begins: 1 and 2 along u, 4 and 8 along v
    const mask = new Uint16Array(nu * nv)
    for (const s of [1, -1] as const)
      for (let layer = 0; layer < size[d]; layer++) {
        mask.fill(0)
        let any = false
        const plane = layer + (s > 0 ? 1 : 0)
        for (let j = 0; j < size[v]!; j++)
          for (let i = 0; i < size[u]!; i++) {
            at[d] = layer
            at[u] = i
            at[v] = j
            const c = read()
            if (!c) continue
            at[d] = layer + s
            if (read()) continue
            any = true
            /** Is the face's edge on this side an outer one: nothing beside the voxel, nothing over that. */
            const outer = (axis: number, step: number) => {
              at[d] = layer
              at[u] = i
              at[v] = j
              at[axis]! += step
              if (read()) return false
              at[d] = layer + s
              return !read()
            }
            const edges = [outer(u, -1), outer(u, 1), outer(v, -1), outer(v, 1)]
            /** Does another piece run on in the same plane there? */
            const joint = (axis: number, step: number) => {
              at[d] = layer
              at[u] = i
              at[v] = j
              at[axis]! += step
              const f = read()
              if (!f || f === c) return false
              at[d] = layer + s
              return !read()
            }
            const joints = seams ? [joint(u, -1), joint(u, 1), joint(v, -1), joint(v, 1)] : NO_JOINTS
            for (let b = 0; b < 3; b++)
              for (let a = 0; a < 3; a++) {
                if ((a === 0 && edges[0]) || (a === 2 && edges[1]) || (b === 0 && edges[2]) || (b === 2 && edges[3])) continue
                if (a !== 1 && b !== 1) {
                  at[d] = plane
                  at[u] = i + (a >> 1)
                  at[v] = j + (b >> 1)
                  if (cornerOf(config()).kind === 'patch') continue
                }
                const by = (a === 0 && joints[0] ? 256 : a === 2 && joints[1] ? 512 : 0) + (b === 0 && joints[2] ? 1024 : b === 2 && joints[3] ? 2048 : 0)
                mask[i * 3 + a + (j * 3 + b) * nu] = c + by
              }
          }
        if (!any) continue
        const n = [0, 0, 0]
        n[d] = s
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu;) {
            const c = mask[i + j * nu]!
            if (!c) {
              i++
              continue
            }
            let w = 1
            while (i + w < nu && w < most && mask[i + w + j * nu] === c) w++
            let h = 1
            grow: while (j + h < nv && h < most) {
              for (let k = 0; k < w; k++) if (mask[i + k + (j + h) * nu] !== c) break grow
              h++
            }
            for (let k = 0; k < h; k++) mask.fill(0, i + (j + k) * nu, i + w + (j + k) * nu)
            const [u0, u1, v0, v1] = [line(i) - lap, line(i + w) + lap, line(j) - lap, line(j + h) + lap]
            const by = c >> 8
            for (const [pu, pv, near] of [
              [u0, v0, 5],
              [u1, v0, 6],
              [u1, v1, 10],
              [u0, v1, 9],
            ] as const) {
              const p = [0, 0, 0]
              p[d] = plane
              p[u] = pu
              p[v] = pv
              vertex(p, n, c & 255, by & near ? 1 : 0)
            }
            quad(s < 0)
            i += w
          }
      }
  }

  // --- rounded edges: straight runs along each axis, two strips wide ---
  for (const w of [0, 1, 2] as const) {
    const a = (w + 1) % 3
    const b = (w + 2) % 3
    for (let j = 0; j <= size[b]!; j++)
      for (let i = 0; i <= size[a]!; i++)
        for (const [sa, sb] of [
          [-1, -1],
          [0, -1],
          [0, 0],
          [-1, 0],
        ] as const) {
          /** The only filled voxel round this piece of edge, on this side of it. */
          const own = (k: number) => {
            at[w] = k
            let c = 0
            for (let q = 0; q < 4; q++) {
              const [qa, qb] = [q & 1 ? -1 : 0, q & 2 ? -1 : 0]
              at[a] = i + qa
              at[b] = j + qb
              const f = read()
              if (qa === sa && qb === sb) c = f
              else if (f) return 0
            }
            return c
          }
          const straight = (k: number) => {
            at[w] = k
            at[a] = i
            at[b] = j
            return cornerOf(config()).kind === 'edge'
          }
          // towards the solid
          const ia = sa < 0 ? -1 : 1
          const ib = sb < 0 ? -1 : 1
          const strip = (from: number, to: number, c: number, joint0 = 0, joint1 = 0) => {
            const ring = [
              { da: ia * r, db: 0, na: 0, nb: -ib },
              { da: ia * r * BULGE, db: ib * r * BULGE, na: -ia * Math.SQRT1_2, nb: -ib * Math.SQRT1_2 },
              { da: 0, db: ib * r, na: -ia, nb: 0 },
            ]
            for (let k = 0; k < 2; k++) {
              for (const [e, z] of [
                [k, from - lap],
                [k, to + lap],
                [k + 1, to + lap],
                [k + 1, from - lap],
              ] as const) {
                const { da, db, na, nb } = ring[e]!
                const p = [0, 0, 0]
                const n = [0, 0, 0]
                p[w] = z
                p[a] = i + da
                p[b] = j + db
                n[a] = na
                n[b] = nb
                vertex(p, n, c, z < (from + to) / 2 ? joint0 : joint1)
              }
              quad(ia * ib < 0)
            }
          }
          for (let k = 0; k < size[w]!;) {
            const c = own(k)
            if (!c) {
              k++
              continue
            }
            let end = k + 1
            while (end < size[w]! && end - k < maxMerge && straight(end) && own(end) === c) end++
            let from = straight(k) ? k : k + r
            let to = straight(end) ? end : end - r
            // (another piece's edge before and after it: a joint across)
            if (seams && from === k && k > 0 && own(k - 1) !== c) strip(k, (from = k + r), c, 1, 0)
            if (seams && to === end && end < size[w]! && own(end) !== c) strip((to = end - r), end, c, 0, 1)
            strip(from, to, c)
            k = end
          }
        }
  }

  // --- where edges meet, turn or end ---
  const around = new Uint8Array(8)
  for (let y = 0; y < py; y++)
    for (let z = 0; z < pz; z++)
      for (let x = 0; x < px; x++) {
        const corner = cornerOf(configs[point(x, y, z)]!)
        if (corner.kind !== 'patch') continue
        let one = 0
        let many = false
        for (let v = 0; v < 8; v++) {
          const c = (around[v] = color(x - 1 + (v & 1), y - 1 + ((v >> 1) & 1), z - 1 + ((v >> 2) & 1)))
          if (c && one && c !== one) many = true
          one ||= c
        }
        for (const t of many ? corner.cut : corner.tris) {
          const c = around[t.owner]!
          const base = out.position.length / 3
          for (let k = 0; k < 9; k += 3) {
            // the joint between two pieces runs on up to what stands on it, as wide as on the flat
            let joint = 0
            if (seams && many)
              for (let d = 0; d < 3; d++) if ((t.level >> d) & 1 && around[t.owner ^ (1 << d)] !== c) joint = Math.max(joint, 1 - Math.abs(t.at[k + d]!))
            vertex([x + t.at[k]! * r, y + t.at[k + 1]! * r, z + t.at[k + 2]! * r], t.normal.slice(k, k + 3), c, joint)
          }
          out.index.push(base, base + 1, base + 2)
        }
      }
  return out
}
