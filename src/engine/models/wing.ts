/**
 * An insect's wing (`wing` on a model): one voxel thick and painted cell by cell, it is drawn as what those cells
 * stand for — a thin sheet with a smooth outline, its bands and spots with clean round edges, veins running out from
 * the root. Of a glassy one the light comes through between the veins.
 *
 * The picture is pure; tested in tests/engine/models/wing.test.ts.
 */
import {
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshLambertMaterial,
  RGBAFormat,
  SRGBColorSpace,
  type Material,
} from 'three'
import type { SceneUniforms } from '../render/SceneUniforms'
import { stylize } from '../render/style'
import type { VoxelModel } from './voxelModel'

export interface WingLook {
  /** How much of what is behind a palette character of a glassy wing hides (0…1; not named: all of it). */
  clear?: Record<string, number>
  /** How dark the veins from the root are (0: none). */
  veins: number
}

/** Texels to a voxel: at the closest zoom a voxel of an insect is two or three pixels wide. */
const FINE = 4
/** How far a cell's colour reaches, and its being there at all (voxels): wide enough to round off steps, narrow enough to keep spots and tails. */
const REACH = { color: 0.85, outline: 1.25 } as const
/** Cells asked each way. */
const AROUND = 3
/** Veins: this many to a full turn round the root, this wide (voxels); they start this far from it. */
const VEINS = { every: 26, wide: 0.3, from: 3 } as const

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Cells of nothing around the picture. */
const EDGE = 2

export interface WingPicture {
  w: number
  h: number
  rgba: Uint8Array
}

/**
 * The picture of a flat model seen from above (the row z = 0 first). Every texel asks the cells around it whose it
 * is, the near ones counting most: edges run smoothly between them. `root`: where it is hinged (x, z in voxels).
 */
export function wingPicture(
  model: VoxelModel,
  colors: readonly string[],
  opacity: readonly number[],
  root: readonly [number, number],
  veins: number,
): WingPicture {
  const [sx, , sz] = model.size
  const w = (sx + 2 * EDGE) * FINE
  const h = (sz + 2 * EDGE) * FINE
  const rgba = new Uint8Array(w * h * 4)
  const rgb = colors.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0))
  const votes = new Float32Array(colors.length)
  const cell = (x: number, z: number) => (x < 0 || z < 0 || x >= sx || z >= sz ? 0 : model.voxels[x + z * sx]!)
  // (a texel stands in its cell in one of FINE places each way: what the cells around weigh is known beforehand)
  const span = 2 * AROUND + 1
  const weigh = (reach: number) =>
    Float32Array.from({ length: FINE * span }, (_, i) =>
      Math.exp(-(((i % span) - AROUND + 0.5 - (Math.floor(i / span) + 0.5) / FINE) ** 2) / (2 * reach * reach)),
    )
  const near = weigh(REACH.color)
  const wide = weigh(REACH.outline)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) / FINE - EDGE
      const z = (j + 0.5) / FINE - EDGE
      votes.fill(0)
      const cx = Math.floor(x)
      const cz = Math.floor(z)
      const px = (i % FINE) * span
      const pz = (j % FINE) * span
      let filled = 0
      let all = 0
      for (let dz = 0; dz < span; dz++)
        for (let dx = 0; dx < span; dx++) {
          const c = cell(cx + dx - AROUND, cz + dz - AROUND)
          const outline = wide[px + dx]! * wide[pz + dz]!
          all += outline
          if (!c) continue
          filled += outline
          votes[c]! += near[px + dx]! * near[pz + dz]!
        }
      let first = 0
      let second = 0
      for (let c = 1; c < votes.length; c++) {
        const v = votes[c]!
        if (!first || v > votes[first]!) {
          second = first
          first = c
        } else if (!second || v > votes[second]!) second = c
      }
      const o = (j * w + i) * 4
      if (!first || votes[first]! < 1e-6) continue
      // (beside the line between two colours they mix: over a texel, no wider)
      const a = votes[first]!
      const b = second ? votes[second]! : 0
      const share = Math.max(0, 0.5 - ((a - b) / (a + b)) * 2.2)
      const [p, q] = [rgb[first]!, rgb[second || first]!]
      let shade = 1
      if (veins > 0) {
        const out = Math.hypot(x - root[0], z - root[1])
        const turn = (Math.atan2(z - root[1], x - root[0]) / (2 * Math.PI)) * VEINS.every
        // (they bow a little towards the tip)
        const off = Math.abs(((turn + out * 0.012 + 100) % 1) - 0.5) * ((2 * Math.PI * out) / VEINS.every)
        shade = 1 - veins * (1 - smooth(VEINS.wide * 0.4, VEINS.wide, off)) * smooth(VEINS.from, VEINS.from * 2.5, out)
      }
      for (let k = 0; k < 3; k++) rgba[o + k] = Math.round((p[k]! + (q[k]! - p[k]!) * share) * shade)
      const inside = smooth(0.38, 0.54, filled / all)
      const see = (opacity[first] ?? 1) * (1 - share) + (opacity[second || first] ?? 1) * share
      rgba[o + 3] = Math.round(255 * inside * Math.min(1, see + (1 - shade)))
    }
  return { w, h, rgba }
}

/** Rows and columns of the sheet, and how far it bulges up in the middle (a share of its length). */
const SHEET = { cells: 6, bulge: 0.035 } as const

/** The wing's sheet with its picture, relative to `pivot` (voxels). */
export function wingGeometry(
  model: VoxelModel,
  pivot: readonly [number, number, number],
  colors: readonly string[],
  palette: Record<string, string>,
  look: WingLook,
): BufferGeometry {
  const [sx, , sz] = model.size
  const opacity = [0, ...Object.keys(palette).map((c) => look.clear?.[c] ?? 1)]
  const pic = wingPicture(model, colors, opacity, [pivot[0], pivot[2]], look.veins)
  const tex = new DataTexture(pic.rgba, pic.w, pic.h, RGBAFormat)
  tex.colorSpace = SRGBColorSpace
  tex.magFilter = LinearFilter
  tex.minFilter = LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  const n = SHEET.cells
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const rise = SHEET.bulge * Math.max(sx, sz)
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const [u, v] = [i / n, j / n]
      position.push(u * (sx + 2 * EDGE) - EDGE - pivot[0], 0.5 + rise * 4 * v * (1 - v) - pivot[1], v * (sz + 2 * EDGE) - EDGE - pivot[2])
      const lean = (-rise * 4 * (1 - 2 * v)) / (sz + 2 * EDGE)
      const l = Math.hypot(1, lean)
      normal.push(0, 1 / l, lean / l)
      uv.push(u, v)
      if (i < n && j < n) {
        const at = j * (n + 1) + i
        index.push(at, at + n + 1, at + 1, at + 1, at + n + 1, at + n + 2)
      }
    }
  const geo = new BufferGeometry()
  geo.userData.shared = true
  geo.userData.map = tex
  geo.userData.wing = look.clear ? 'glassy' : 'painted'
  geo.setAttribute('position', new Float32BufferAttribute(position, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeBoundingSphere()
  return geo
}

/** Lit from both sides, the sun glowing through; a glassy one lets what is behind it show. Each picture has one, kept in `made`. */
export function wingMaterial(uniforms: SceneUniforms, geo: BufferGeometry, made: Map<string, Material>): Material {
  const key = `wing|${geo.uuid}`
  const had = made.get(key)
  if (had) return had
  const glassy = geo.userData.wing === 'glassy'
  const material = new MeshLambertMaterial({
    map: geo.userData.map as DataTexture,
    side: DoubleSide,
    transparent: glassy,
    depthWrite: !glassy,
    alphaTest: glassy ? 0.02 : 0.5,
  })
  // (a membrane catches the light of the whole sky: as dark as paper in its own shade it looks like smoke)
  if (glassy) material.color.setScalar(1.35)
  stylize(uniforms, material, { thin: true })
  made.set(key, material)
  return material
}
