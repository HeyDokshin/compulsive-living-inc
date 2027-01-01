import { BufferAttribute, type BufferGeometry, type Texture } from 'three'
import type { ModelDef } from './defs'
import { sides, softShare, type SoftPart } from './softParts.ts'

/** What a skinned character is made of, in the order its material reads them (`render/skinSurface.ts`). */
export const KINDS = ['skin', 'fur', 'hair', 'wool', 'cloth', 'leather', 'metal', 'gloss'] as const
const LAST_BARE = KINDS.indexOf('hair')
const METAL = KINDS.indexOf('metal')

export type Surfaces = NonNullable<NonNullable<ModelDef['skinned']>['surfaces']>

/** Colours apart by brightness are nearer than colours apart by hue: a shaded fold is still the same cloth. */
export const LIGHTNESS = 0.45

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** A surface as spots of the picture are held against it: its colour (0…255) and where it is looked for. */
export interface SurfaceSpot {
  rgb: readonly [number, number, number]
  from: number
  to: number
  within: number
  front: number
}

export const spotOf = (s: Surfaces[number]): SurfaceSpot => ({
  rgb: rgb(s.color),
  from: s.from ?? -Infinity,
  to: s.to ?? Infinity,
  within: s.within ?? Infinity,
  front: s.front ?? -Infinity,
})

/** How far a colour (0…255) at a place is from a surface's, squared; Infinity: that surface is not looked for there. */
export function gapTo(s: SurfaceSpot, r: number, g: number, b: number, y: number, x: number, z: number): number {
  if (y < s.from || y > s.to || Math.abs(x) > s.within || z < s.front) return Infinity
  const [dr, dg, db] = [r - s.rgb[0], g - s.rgb[1], b - s.rgb[2]]
  const grey = (dr + dg + db) / 3
  return (dr - grey) ** 2 + (dg - grey) ** 2 + (db - grey) ** 2 + 3 * grey * grey * LIGHTNESS
}

/** Finds what a spot is made of: the surface whose colour is nearest among those at that height, so far to the side and to the front. -1: nothing is listed there. */
export function kindFinder(surfaces: Surfaces): (r: number, g: number, b: number, y: number, x?: number, z?: number) => number {
  const list = surfaces.map((s) => ({ spot: spotOf(s), kind: KINDS.indexOf(s.is) }))
  return (r, g, b, y, x = 0, z = 0) => {
    let best = -1
    let least = Infinity
    for (const { spot, kind } of list) {
      const d = gapTo(spot, r, g, b, y, x, z)
      if (d < least) {
        least = d
        best = kind
      }
    }
    return best
  }
}

/** Texels across the copy of the picture the kinds are read from: a mean of the threads, not a thread. */
export const SAMPLED = 256

/**
 * Tell the vertices what they are made of, by the colour of the picture there. Without a picture (or a list): plain cloth.
 * `plain`: draw all of it as plain cloth all the same (light characters). Which of them are bare, with no clothes over
 * them, is told in any case: skin, fur and hair near the collar go with the head (`render/skinSurface.ts`); so is metal, by
 * −1 there, which a `plain` one does not shine as: no lid is drawn over the rim of glasses.
 */
export function setKinds(geometry: BufferGeometry, picture: Texture | null, surfaces: Surfaces | undefined, plain = false): void {
  const at = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const n = at?.count ?? 0
  const data = [new Uint8Array(n * 4), new Uint8Array(n * 4)] as const
  const bare = new Float32Array(n)
  const px = surfaces?.length && uv && picture ? readPicture(picture) : null
  if (px) {
    const find = kindFinder(surfaces!)
    for (let i = 0; i < n; i++) {
      const x = Math.min(SAMPLED - 1, Math.max(0, Math.floor(uv.getX(i) * SAMPLED)))
      const y = Math.min(SAMPLED - 1, Math.max(0, Math.floor(uv.getY(i) * SAMPLED)))
      const o = (y * SAMPLED + x) * 4
      const kind = find(px[o]!, px[o + 1]!, px[o + 2]!, at.getY(i), at.getX(i), at.getZ(i))
      if (kind >= 0 && kind <= LAST_BARE) bare[i] = 1
      if (plain && kind === METAL) bare[i] = -1
      if (kind >= 0 && !plain) data[kind >> 2]![i * 4 + (kind & 3)] = 255
    }
  }
  geometry.setAttribute('kindA', new BufferAttribute(data[0], 4, true))
  geometry.setAttribute('kindB', new BufferAttribute(data[1], 4, true))
  geometry.setAttribute('bare', new BufferAttribute(bare, 1))
}

/** The bone of the head, on which a pair of soft parts is a pair of ears. */
const HEAD = 'spine005'

/** Tell the vertices how thin it is there (`thin`, 0…1): the sun behind shines through ears (`earGlow` in `render/skinLight.ts`), and not through a hood or an earring on them (by the kinds, so after `setKinds`). */
export function setThin(geometry: BufferGeometry, soft: readonly SoftPart[]): void {
  const at = geometry.getAttribute('position')
  const thin = new Float32Array(at?.count ?? 0)
  for (const part of soft.filter((p) => p.thin ?? (p.mirror && p.bone === HEAD)).flatMap(sides))
    for (let i = 0; i < thin.length; i++) thin[i] = Math.max(thin[i]!, softShare(part, at!.getX(i), at!.getY(i), at!.getZ(i)))
  const [a, b] = [geometry.getAttribute('kindA'), geometry.getAttribute('kindB')]
  // (wool; cloth, leather, metal)
  if (a && b) for (let i = 0; i < thin.length; i++) thin[i]! *= Math.max(0, 1 - a.getW(i) - b.getX(i) - b.getY(i) - b.getZ(i))
  geometry.setAttribute('thin', new BufferAttribute(thin, 1))
}

function readPicture(picture: Texture): Uint8ClampedArray | null {
  const image = picture.image as CanvasImageSource | undefined
  if (!image || typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SAMPLED
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  g.drawImage(image, 0, 0, SAMPLED, SAMPLED)
  return g.getImageData(0, 0, SAMPLED, SAMPLED).data
}
