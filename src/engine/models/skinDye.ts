/**
 * A skinned character in other colours. The surfaces of its model say which channel of a palette dyes them; the dye takes
 * the hue, and the light and dark painted in the picture stay. What a spot of the picture gets is worked out here, and
 * the same on the graphics card for the whole of it at once (`render/DyeBake.ts`).
 */
import type { BufferGeometry, Texture } from 'three'
import { Dye as DyeColor, type Cloth } from '../items/finish'
import { DYE_CHANNELS, PATCHES, type ModelDef, type Patch } from './defs'
import type { LaidMark } from './marks'
import { gapTo, spotOf, type SurfaceSpot } from './skinKinds'

type Skinned = NonNullable<ModelDef['skinned']>
export type DyeChannel = (typeof DYE_CHANNELS)[number]
/** Red, green, blue as they are written in a colour (sRGB), 0…1. */
export type Rgb = readonly [number, number, number]

/** What someone is dyed with: colours by channel (`e`: the eyes the game draws), and cloth laid on a channel or sewn on as a patch, in its own colour. */
export interface Dye {
  palette?: Record<string, string>
  clothing?: Record<string, Cloth>
}

export interface DyeRule {
  channel: DyeChannel | Patch
  /** The mean colour of the channel's surfaces (a patch covers them: of what it is itself), and what it becomes. */
  ref: Rgb
  to: Rgb
  finish?: Cloth
}

/** A dyed copy of one picture, till it is thrown away. */
export interface DyedPicture {
  readonly texture: Texture
  /** Once more, from what is in the place of the file's picture now; `size`: as large as this from now on. */
  draw(size?: Readonly<{ width: number; height: number }>): void
  dispose(): void
}
/** Who dyes pictures (there is none without a graphics card). */
export interface Dyer {
  /** Gets what it needs for these dyes, so that `dye` holds nobody up. */
  ready(rules: readonly DyeRule[]): Promise<void>
  /** The picture `map` of this geometry of the model, dyed, with marks on its face: so big (`size`), whatever is in its place now. */
  dye(
    geometry: BufferGeometry,
    map: Texture,
    size: Readonly<{ width: number; height: number }>,
    def: Skinned,
    rules: readonly DyeRule[],
    marks?: readonly LaidMark[],
  ): DyedPicture
}

export const channelsOf = (def: Skinned): DyeChannel[] => DYE_CHANNELS.filter((c) => def.surfaces?.some((s) => s.dye === c))
/** All of it that somebody's dye can change. */
export const dyedOf = (def: Skinned): Array<DyeRule['channel']> => [...channelsOf(def), ...PATCHES.filter((p) => def.patches?.[p])]

const colorOf = (c: DyeRule['channel'], palette: Dye['palette'], clothing: Dye['clothing']): string | undefined =>
  [clothing?.[c]?.color, palette?.[c]].find((color) => DyeColor.safeParse(color).success)?.toLowerCase()

/** The name of a look: the same for those whose pictures are the same. '': nothing of it dyes a model with these channels. */
export function dyeKey(palette: Dye['palette'], clothing: Dye['clothing'], channels: ReadonlyArray<DyeRule['channel']>): string {
  return [...DYE_CHANNELS, ...PATCHES]
    .flatMap((c) => {
      const color = channels.includes(c) && colorOf(c, palette, clothing)
      if (!color) return []
      const f = clothing?.[c]
      return [
        [c + color, f && f.quality !== 'normal' && f.quality, f?.weave, f?.quality === 'patterned' && f.pattern, f?.quality === 'patterned' && f.size]
          .filter(Boolean)
          .join('/'),
      ]
    })
    .join(' ')
}

/** How far apart two colours (`#rrggbb`) look: 0 the same, 1 black and white. */
export function colorGap(a: string, b: string): number {
  const [one, other] = [toLab(rgbOf(a)), toLab(rgbOf(b))]
  return Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2])
}

/** The mean colour of some surfaces. */
function meanOf(surfaces: ReadonlyArray<{ color: string }>): Rgb {
  const labs = surfaces.map((s) => toLab(rgbOf(s.color)))
  return fromLab([0, 1, 2].map((i) => labs.reduce((sum, lab) => sum + lab[i]!, 0) / labs.length) as unknown as Rgb)
}

/** The dye of a body under the head of another: its hands are of the head's skin, if nothing else is said of them. */
export function dyeUnder(head: Skinned, dye: Dye | undefined): Dye {
  const all = head.surfaces ?? []
  // (what is skin on one with fur is the inside of its ears)
  const furry = all.some((s) => s.is === 'fur')
  const skin = all.filter((s) => s.dye === 's' || (!furry && !s.dye && s.is === 'skin'))
  return skin.length ? { ...dye, palette: { s: hexOf(meanOf(skin)), ...dye?.palette } } : { ...dye }
}

/** What becomes of each channel that is dyed. Brows nobody dyes go with the hair. */
export function dyeRules(def: Skinned, palette: Dye['palette'], clothing?: Dye['clothing']): DyeRule[] {
  return dyedOf(def).flatMap((channel) => {
    const own = colorOf(channel, palette, clothing)
    const as = channel === 'b' && !own ? 'h' : channel
    const color = own ?? colorOf(as, palette, clothing)
    if (!color) return []
    const surfaces = def.surfaces?.filter((s) => s.dye === as) ?? []
    return [{ channel, ref: surfaces.length ? meanOf(surfaces) : rgbOf(color), to: rgbOf(color), ...(clothing?.[as] ? { finish: clothing[as] } : {}) }]
  })
}

/** Up to here a texel's distance to the nearest surface, against that to another, leaves it to the nearest alone; as near to both, it is half of each… */
export const APART = 0.55
/** …if it lies on the way from one to the other: its distances to both come to as much as that between them, or not so many times more. */
export const ASIDE = [1.2, 1.6] as const
/** On skin and fur a spot redder than it by so much (OKLab) stays so by this share: a blush, a nose. */
export const BLUSH = { on: ['s', 'S'] as readonly DyeChannel[], from: 0.012, kept: 0.8 } as const
/** What is as light as the first of these or lighter keeps its black outlines whatever it is dyed; as dark as the second, it has none. */
export const OUTLINED = [0.7, 0.45] as const

/** How much of a spot goes to a surface that is not the nearest one. */
const shareOf = (least: number, gap: number, between: number) =>
  smooth(APART, 1, (least + 0.5) / (gap + 0.5)) * (1 - smooth(ASIDE[0], ASIDE[1], (least + gap) / (between + 0.5)))

/** What a spot of the picture becomes: `rgb` at a place of the bind pose. The very same `rgb` where nothing dyes it. */
export function dyeSpot(def: Skinned, rules: readonly DyeRule[], rgb: Rgb, x: number, y: number, z: number): Rgb {
  const [r, g, b] = rgb.map((c) => c * 255) as [number, number, number]
  const near = (def.surfaces ?? [])
    .map((s) => ({ spot: spotOf(s), rule: rules.find((d) => d.channel === s.dye) }))
    .map((s) => ({ ...s, gap: Math.sqrt(gapTo(s.spot, r, g, b, y, x, z)) }))
    .filter((s) => s.gap < Infinity)
    // (two of one colour in one place: the first has it, as at the nearest one, or the other's dye would come through at the edges)
    .filter((s, i, all) => all.findIndex((o) => o.spot.rgb.every((c, k) => c === s.spot.rgb[k])) === i)
  if (!near.length) return rgb
  const nearest = near.reduce((best, s) => (s.gap < best.gap ? s : best))
  const parts = near
    .map((s) => ({ rule: s.rule, share: s === nearest ? 1 : shareOf(nearest.gap, s.gap, between(s.spot, nearest.spot)) }))
    .filter((s) => s.share > 0)
  if (!parts.some((s) => s.rule)) return rgb
  const all = parts.reduce((sum, s) => sum + s.share, 0)
  const sum = [0, 0, 0]
  for (const { rule, share } of parts)
    (rule ? dyed(rgb, rule.ref, rule.to, (BLUSH.on as readonly string[]).includes(rule.channel)) : rgb).forEach(
      (c, i) => (sum[i]! += (toLight(c) * share) / all),
    )
  return sum.map(toByte) as unknown as Rgb
}

/** The model's face with the same dye on what the game draws there: lids, brows and lips with the fur round them, and the eyes. */
export function dyedFace(def: Skinned, rules: readonly DyeRule[], palette: Dye['palette']): Skinned {
  const { eyes, mouth } = def
  const brow = eyes?.brow
  const at = (hex: string, x: number, y: number) => hexOf(dyeSpot(def, rules, rgbOf(hex), x, y, eyes?.front ?? 0))
  const iris = eyes?.drawn && DyeColor.safeParse(palette?.e).success ? palette!.e : undefined
  return {
    ...def,
    // (lids with no colour of their own are of the dyed picture under them)
    ...(eyes
      ? {
          eyes: {
            ...eyes,
            ...(brow?.color ? { brow: { ...brow, color: at(brow.color, eyes.left[0], eyes.left[1] + brow.over) } } : {}),
            ...(eyes.lid ? { lid: at(eyes.lid, ...eyes.left) } : {}),
            ...(iris ? { [eyes.iris ? 'iris' : 'color']: iris } : {}),
          },
        }
      : {}),
    ...(mouth?.lip ? { mouth: { ...mouth, lip: at(mouth.lip, ...mouth.at) } } : {}),
  }
}

/**
 * A colour of cloth or fur whose mean is `ref` after a dye that makes that mean `to`: the dye's hue, and as much lighter or
 * darker than it as the colour was than `ref`. What would go out of the picture that way is pressed together on the side
 * where there is less room; black on something light stays black (eyes, lashes). `blushes`: spots redder than `ref` stay redder.
 */
export function dyed(rgb: Rgb, ref: Rgb, to: Rgb, blushes = false): Rgb {
  const [l, red] = toLab(rgb)
  const [lRef, redRef] = toLab(ref)
  const [lTo, a, b] = toLab(to)
  const off = Math.abs(l - lRef)
  const room = Math.max(1e-3, l < lRef ? lRef : 1 - lRef)
  const left = l < lRef ? lTo : 1 - lTo
  const more = Math.min(0, left - room) + (l < lRef ? Math.max(0, left - room) * smooth(OUTLINED[1], OUTLINED[0], lRef) : 0)
  const moved = off + more * (off / room) ** (more < 0 ? Math.min(2, room / -more) : 2)
  const now = l < lRef ? lTo - moved : lTo + moved
  // (a shadow is the same colour with less light, a highlight goes to white)
  const chroma = now < lTo ? now / Math.max(1e-3, lTo) : (1 - now) / Math.max(1e-3, 1 - lTo)
  const blush = +blushes * Math.max(0, red - (redRef * l) / Math.max(1e-3, lRef) - BLUSH.from) * BLUSH.kept
  return fromLab([now, a * chroma + blush, b * chroma])
}

/** How far two surfaces' colours are from each other. */
const between = (a: SurfaceSpot, b: SurfaceSpot) =>
  Math.sqrt(gapTo({ ...a, from: -Infinity, to: Infinity, within: Infinity, front: -Infinity }, ...b.rgb, 0, 0, 0))

const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const toLight = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toByte = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)

export const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as Rgb
export const hexOf = (rgb: Rgb) =>
  `#${rgb
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`

/** OKLab: lightness 0…1, green to red, blue to yellow. */
export function toLab(rgb: Rgb): Rgb {
  const [r, g, b] = rgb.map(toLight) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function fromLab([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const light = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  return light.map((c) => toByte(Math.min(1, Math.max(0, c)))) as unknown as Rgb
}

/** A triangle whose piece of the picture is so many times larger than others of its size have is stretched. */
const STRETCHED = 6

/**
 * Lighter files have a few triangles that reach from one piece of the picture to another, over the pieces between: they go
 * to the front of the list, so that spread out flat they lie under those whose place it is. A body looks the same.
 */
export function stretchedFirst(geometry: BufferGeometry): void {
  const { index } = geometry
  const { position, uv } = geometry.attributes
  if (!index || !position || !uv) return
  const n = Math.floor(index.count / 3)
  const spread = new Float32Array(n)
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => index.getX(t * 3 + k)) as [number, number, number]
    const [u, v] = [(i: number) => uv.getX(i) - uv.getX(a), (i: number) => uv.getY(i) - uv.getY(a)]
    const side = (i: number) => [position.getX(i) - position.getX(a), position.getY(i) - position.getY(a), position.getZ(i) - position.getZ(a)] as const
    const [p, q] = [side(b), side(c)]
    const size = Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0])
    spread[t] = Math.abs(u(b) * v(c) - u(c) * v(b)) / Math.max(1e-9, size)
  }
  const most = STRETCHED * (spread.slice().sort()[n >> 1] ?? 0)
  const order = [...spread.keys()].sort((a, b) => Number(spread[b]! > most) - Number(spread[a]! > most))
  if (order.every((from, to) => from === to)) return
  const was = index.array.slice()
  order.forEach((from, to) => index.set(was.subarray(from * 3, from * 3 + 3), to * 3))
  index.needsUpdate = true
}
