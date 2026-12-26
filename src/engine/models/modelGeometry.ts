/**
 * A model's numbers as three.js geometry: colours, pictures of flat things, what glows, where its lamps are
 * (tested in tests/engine/models/model-geometry.test.ts).
 */
import type { LeafColors } from './leafMaterial'
import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, SRGBColorSpace, type Object3D, type Texture } from 'three'
import type { ModelDef } from './defs'
import type { ModelLamp, ModelSpot } from './modelTypes'
import { surfaceFor, type FlatPicture } from './thingMesh'
import { defaultPivot, type GeometryData, type VoxelModel } from './voxelModel'

/** What tells a tree in these leaves from the same one in others ('' where leaves keep the picture's colours). */
export function leafKey(def: ModelDef, palette?: Record<string, string>): string {
  return def.mesh?.leaf && palette?.l ? `|leaf:${palette.l},${palette.d ?? ''},${palette.h ?? ''},${palette.tint ?? ''},${leafFill(palette)}` : ''
}

/** How full a crown is by its palette's `fill` (0…1; all leaves when it doesn't say). */
function leafFill(palette?: Record<string, string>): number {
  const f = Number(palette?.fill ?? 1)
  return Number.isFinite(f) ? Math.min(1, Math.max(0, f)) : 1
}

export const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / Math.max(1e-6, b - a)))
  return t * t * (3 - 2 * t)
}

/** Still part of a scene (not removed with its entity)? */
export function inScene(o: Object3D): boolean {
  let p: Object3D | null = o
  while (p.parent) p = p.parent
  return (p as { isScene?: boolean }).isScene === true
}

/** Palette overrides are keyed by the model's palette characters (e.g. recolor the shirt `t`). */
export function resolveColors(model: VoxelModel, def: ModelDef, overrides?: Record<string, string>): string[] {
  if (!overrides || (!def.layers && !def.sdf && !def.made && !def.insect && !def.fish && !def.plant)) return model.colors
  const chars = Object.keys(def.palette)
  return model.colors.map((c, i) => (i === 0 ? c : (overrides[chars[i - 1]!] ?? c)))
}

/** One quad over a flat thing's face (voxel units, relative to the pivot), white: the picture colors it. */
export function flatGeometry(model: VoxelModel, pivot: [number, number, number], axis: 'y' | 'z'): BufferGeometry {
  const [sx, sy, sz] = model.size
  const [px, py, pz] = pivot
  const geo = new BufferGeometry()
  geo.userData.shared = true
  const pos =
    axis === 'y'
      ? [0, sy, sz, sx, sy, sz, sx, sy, 0, 0, sy, 0] // seen from above; the back edge (z = 0) is the picture's top
      : [0, 0, sz, sx, 0, sz, sx, sy, sz, 0, sy, sz] // seen from the front
  for (let i = 0; i < 12; i += 3) {
    pos[i] = pos[i]! - px
    pos[i + 1] = pos[i + 1]! - py
    pos[i + 2] = pos[i + 2]! - pz
  }
  const n = axis === 'y' ? [0, 1, 0] : [0, 0, 1]
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new Float32BufferAttribute([...n, ...n, ...n, ...n], 3))
  geo.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
  geo.setAttribute(
    'color',
    new Float32BufferAttribute(
      Array.from({ length: 12 }, () => 1),
      3,
    ),
  )
  geo.setIndex([0, 1, 2, 0, 2, 3])
  geo.computeBoundingSphere()
  return geo
}

/** A flat thing's picture, scaled up smoothly (soft colors, a smooth outline through the alpha test). */
export function pictureTexture(pic: FlatPicture): Texture {
  const k = 8
  const small = document.createElement('canvas')
  small.width = pic.w
  small.height = pic.h
  small.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pic.rgba), pic.w, pic.h), 0, 0)
  const big = document.createElement('canvas')
  big.width = pic.w * k
  big.height = pic.h * k
  const g = big.getContext('2d')!
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(small, 0, 0, big.width, big.height)
  // the outline from a blurred mask: round where the voxels make steps (the alpha test cuts at half)
  const mask = document.createElement('canvas')
  mask.width = big.width
  mask.height = big.height
  const mg = mask.getContext('2d')!
  mg.filter = `blur(${k * 0.55}px)`
  mg.drawImage(small, 0, 0, big.width, big.height)
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(mask, 0, 0)
  g.globalCompositeOperation = 'source-over'
  const tex = new CanvasTexture(big)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export function toGeometry(data: GeometryData, colors: string[]): BufferGeometry {
  const rgb = colors.map((c) => new Color(c))
  const col: number[] = []
  data.colorIndex.forEach((ci, i) => {
    const c = rgb[ci] ?? rgb[0]!
    const share = data.blend?.share[i] ?? 0
    const o = share > 0 ? (rgb[data.blend!.with[i]!] ?? c) : c
    col.push(c.r + (o.r - c.r) * share, c.g + (o.g - c.g) * share, c.b + (o.b - c.b) * share)
  })
  const geo = new BufferGeometry()
  geo.userData.shared = true
  geo.setAttribute('position', new Float32BufferAttribute(data.position, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(data.normal, 3))
  geo.setAttribute('color', new Float32BufferAttribute(col, 3))
  geo.setIndex(data.index)
  geo.computeBoundingSphere()
  return geo
}

/** The gloss of a part nobody marked. */
export const PLAIN_GLOSS = 0.12

/** How each vertex answers the light: its palette character's `gloss` (unmarked: a plain matte thing), then its `glow`. */
export function setGlow(geo: BufferGeometry, colorIndex: ArrayLike<number>, def: ModelDef): void {
  if (!geo.getAttribute('gloss')) {
    const chars = Object.keys(def.palette)
    const gloss = new Float32Array(colorIndex.length)
    for (let i = 0; i < colorIndex.length; i++) gloss[i] = def.gloss?.[chars[colorIndex[i]! - 1] ?? ''] ?? PLAIN_GLOSS
    geo.setAttribute('gloss', new Float32BufferAttribute(gloss, 1))
  }
  const g = def.glow
  if (!g) return
  const chars = Object.keys(def.palette)
  const w = new Float32Array(colorIndex.length)
  let any = false
  for (let i = 0; i < colorIndex.length; i++) {
    const v = g[chars[colorIndex[i]! - 1] ?? ''] ?? 0
    w[i] = v
    if (v > 0) any = true
  }
  if (any) geo.setAttribute('glow', new Float32BufferAttribute(w, 1))
}

/**
 * A surface for a model that names none, chosen from its colors: wood grain on browns, stone on greys,
 * plaster on whites, brush strokes on paint, leaves on greens. At most three materials: the most used
 * ones; the rest stay plain. Null: nothing to show.
 */
export function autoFabric(model: VoxelModel, def: ModelDef): NonNullable<ModelDef['fabric']> | null {
  const chars = Object.keys(def.palette)
  const count = new Map<string, number>()
  for (const ci of model.voxels) if (ci) count.set(chars[ci - 1] ?? '', (count.get(chars[ci - 1] ?? '') ?? 0) + 1)
  const keys: Record<string, string> = {}
  const uses = new Map<string, number>()
  for (const c of chars) {
    const m = surfaceFor(def.palette[c]!)
    keys[c] = m
    uses.set(m, (uses.get(m) ?? 0) + (count.get(c) ?? 0))
  }
  // at most three materials: the most used ones; the rest stay plain
  const top = [...uses]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => m)
  for (const c of chars) if (!top.includes(keys[c]!)) delete keys[c]
  return Object.keys(keys).length ? { keys, tile: 6, strength: 0.5, always: true } : null
}

/** The materials a fabric uses (three at most), in the order of its slots. */
export const fabricIds = (f: NonNullable<ModelDef['fabric']>): string[] => [...new Set(Object.values(f.keys))].slice(0, 3)

/** Fabric slot weights per vertex, three each (one-hot from the painted character; blends between). */
export function fabricWeights(colorIndex: ArrayLike<number>, palette: ModelDef['palette'], f: NonNullable<ModelDef['fabric']>): Float32Array {
  const chars = Object.keys(palette)
  const ids = fabricIds(f)
  const w = new Float32Array(colorIndex.length * 3)
  for (let i = 0; i < colorIndex.length; i++) {
    const slot = ids.indexOf(f.keys[chars[colorIndex[i]! - 1] ?? ''] ?? '')
    if (slot >= 0) w[i * 3 + slot] = 1
  }
  return w
}

/** The triangles (as an index) with fur on at least one corner. */
export function furTriangles(index: ArrayLike<number>, fur: ArrayLike<number>): number[] {
  const idx: number[] = []
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!
    const b = index[t + 1]!
    const c = index[t + 2]!
    if (fur[a]! + fur[b]! + fur[c]! > 0) idx.push(a, b, c)
  }
  return idx
}

/** The lamps on a model (`lights` in its def), in blocks from where it stands. */
export function lampsFor(def: ModelDef, model: VoxelModel): ModelLamp[] {
  const [px, py, pz] = def.pivot ?? defaultPivot(model)
  return (def.lights ?? []).map((l) => {
    const c = new Color(l.color)
    const s = def.scale
    return { x: (l.at[0] - px) * s, y: (l.at[1] - py) * s, z: (l.at[2] - pz) * s, r: c.r, g: c.g, b: c.b, intensity: l.intensity, reach: l.reach }
  })
}

/** Where smoke leaves a model (`smoke` in its def), in blocks from where it stands. */
export function chimneysFor(def: ModelDef, model: VoxelModel): ModelSpot[] {
  const [px, py, pz] = def.pivot ?? defaultPivot(model)
  const s = def.scale
  return (def.smoke ?? []).map(([x, y, z]) => ({ x: (x - px) * s, y: (y - py) * s, z: (z - pz) * s }))
}

/** Instance matrices (16 numbers each, written into `out`) for copies standing at `places`, turned and scaled. */
export function placeMatrices(
  out: { set(values: ArrayLike<number>, offset: number): void },
  places: ReadonlyArray<{ x: number; y: number; z: number; rotY?: number; scale?: number }>,
  scale: number,
): void {
  places.forEach((p, i) => {
    const s = scale * (p.scale ?? 1)
    const c = Math.cos(p.rotY ?? 0) * s
    const k = Math.sin(p.rotY ?? 0) * s
    out.set([c, 0, -k, 0, 0, s, 0, 0, k, 0, c, 0, p.x, p.y, p.z, 1], i * 16)
  })
}

/** The colours a palette gives a tree's leaves (one with an `l`: see `leafKey`). */
export const leafColors = (palette: Record<string, string>): LeafColors => ({
  l: palette.l!,
  d: palette.d,
  h: palette.h,
  tint: Number(palette.tint ?? 0) || 0,
  fill: leafFill(palette),
})
