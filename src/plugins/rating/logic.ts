/**
 * The island rating, pure (tested in tests/plugins/rating/rating.test.ts): what stands and grows on the
 * island → points by criterion → stars. Every criterion saturates, so nothing counts for ever, and a
 * piece put out again and again soon counts for nothing.
 */
import { z } from '@sdk'

export type Quality = 'normal' | 'whimsical' | 'mythical' | 'patterned'

/** A thing the player put out: which piece, the style of its colour, its quality. */
export interface Thing {
  piece: string
  style: string
  quality: Quality
}

/** What the rating looks at. */
export interface Census {
  bushes: number
  flowers: number
  things: readonly Thing[]
}

const step = { step: 0.5 }
/** `max` points at most; half of them at `half` of the amount, three quarters at twice that, and so on. */
const curve = (max: number, half: number) => ({
  max: z
    .number()
    .min(0)
    .max(100)
    .default(max)
    .meta({ label: 'points at most', ...step }),
  half: z
    .number()
    .min(0.1)
    .max(500)
    .default(half)
    .meta({ label: 'half of them at', ...step }),
})

export const RulesSchema = z.object({
  /** Bushes and flowers planted: what one of each adds to the amount. */
  plants: z
    .object({ ...curve(20, 40), bush: z.number().min(0).max(10).default(1.5).meta(step), flower: z.number().min(0).max(10).default(1).meta(step) })
    .prefault({}),
  /** How many things are out (the same piece again counts less each time). */
  count: z.object(curve(25, 14)).prefault({}),
  /** How many different pieces. */
  variety: z.object(curve(25, 12)).prefault({}),
  /** Things of the island's main style, less for all that is at odds with it. */
  style: z.object(curve(15, 10)).prefault({}),
  /** Finer qualities: what a thing of each adds. */
  quality: z
    .object({
      ...curve(15, 8),
      whimsical: z.number().min(0).max(10).default(1).meta(step),
      patterned: z.number().min(0).max(10).default(1.5).meta(step),
      mythical: z.number().min(0).max(10).default(2.5).meta(step),
    })
    .prefault({}),
  /** Each further copy of one piece counts this share of the one before. */
  repeat: z.number().min(0).max(0.95).default(0.5).meta({ step: 0.05 }),
  /** Points for each star, rising (ten of them). */
  stars: z.array(z.number().min(0)).length(10).default([12, 20, 28, 36, 44, 52, 60, 68, 77, 86]),
  /** A colour's style: plain below this much colour (light from this brightness up), else by its hue (degrees, each family up to `to`). */
  styles: z
    .object({
      plain: z.number().min(0).max(1).default(0.14).meta({ step: 0.01 }),
      light: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
      hues: z.array(z.object({ id: z.string(), to: z.number().min(0).max(360) })).default([
        { id: 'red', to: 20 },
        { id: 'wood', to: 50 },
        { id: 'yellow', to: 75 },
        { id: 'green', to: 170 },
        { id: 'blue', to: 260 },
        { id: 'pink', to: 350 },
        { id: 'red', to: 360 },
      ]),
    })
    .prefault({}),
})
export type Rules = z.infer<typeof RulesSchema>
export const DEFAULT_RULES: Rules = RulesSchema.parse({})

export type CriterionId = 'plants' | 'count' | 'variety' | 'style' | 'quality'

/** What one criterion gave: how much of it there is, the points for it and the most it can give. */
export interface Part {
  id: CriterionId
  amount: number
  points: number
  max: number
}

export interface Rating {
  /** 0…10. */
  stars: number
  score: number
  /** Points the next star takes (null: all ten are there). */
  next: number | null
  parts: Part[]
}

/** The style of a colour (`#rrggbb`): wood, a colour family, or plain light or dark. */
export function styleOf(hex: string, styles: Rules['styles']): string {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (!(d >= styles.plain)) return max >= styles.light ? 'light' : 'dark'
  const turn = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  const hue = turn * 60
  return styles.hues.find((h) => hue < h.to)?.id ?? styles.hues[0]?.id ?? 'plain'
}

const saturate = (amount: number, c: { max: number; half: number }) => c.max * (1 - Math.pow(2, -amount / c.half))
/** `n` copies of one piece: 1 + r + r² + … */
const copies = (n: number, r: number) => (r === 1 ? n : (1 - Math.pow(r, n)) / (1 - r))

export function rate(census: Census, rules: Rules): Rating {
  const byPiece = new Map<string, number[]>()
  const byStyle = new Map<string, { all: number; pieces: Map<string, number> }>()
  for (const t of census.things) {
    const weights = byPiece.get(t.piece) ?? []
    if (!weights.length) byPiece.set(t.piece, weights)
    weights.push(t.quality === 'normal' ? 0 : rules.quality[t.quality])
    const s = byStyle.get(t.style) ?? { all: 0, pieces: new Map<string, number>() }
    if (!s.all) byStyle.set(t.style, s)
    s.all++
    s.pieces.set(t.piece, (s.pieces.get(t.piece) ?? 0) + 1)
  }
  let count = 0
  let quality = 0
  for (const weights of byPiece.values()) {
    count += copies(weights.length, rules.repeat)
    weights.sort((a, b) => b - a)
    let share = 1
    for (const w of weights) {
      quality += w * share
      share *= rules.repeat
    }
  }
  // the main style: the one with the most to show; all that is of another style thins it
  let style = 0
  for (const s of byStyle.values()) {
    let tuned = 0
    for (const n of s.pieces.values()) tuned += copies(n, rules.repeat)
    style = Math.max(style, (tuned * s.all) / census.things.length)
  }
  const amounts: Record<CriterionId, number> = {
    plants: census.bushes * rules.plants.bush + census.flowers * rules.plants.flower,
    count,
    variety: byPiece.size,
    style,
    quality,
  }
  const parts = (Object.keys(amounts) as CriterionId[]).map((id) => ({ id, amount: amounts[id], points: saturate(amounts[id], rules[id]), max: rules[id].max }))
  const score = Math.round(parts.reduce((sum, p) => sum + p.points, 0))
  const stars = rules.stars.filter((s) => score >= s).length
  return { stars, score, next: rules.stars[stars] ?? null, parts }
}
