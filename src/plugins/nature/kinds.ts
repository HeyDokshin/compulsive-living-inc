/** The kinds of trees (`nature:trees`): what they bear, how they look and where they grow. */
import { z, type RegistryEntry, type Season } from '@sdk'

export interface TreeKind extends RegistryEntry {
  name: string
  /** One of old age: what it is called, and which model it is. */
  aged?: { name: string; look: string }
  fruitItem?: string
  /** Never the fruit an island is full of: a rare tree here and there. */
  exotic: boolean
  /** Grows only away from home (on an expedition's islet): at home, only where one plants it. */
  away: boolean
  /** Shaking it may bring a stick down: how likely, once a day. */
  stick?: { chance: number }
  fruitModel?: string
  sapling?: string
  /** Rigs it may look like (one by where it stands). */
  looks: string[]
  /** How often it grows wild, beside the other kinds without fruit (0 = never by itself). */
  weight: number
  /** How well it does in each kind of place of a new island (`terrain:zones`), or as the tree of a landmark there: 0 or left out: it grows neither. */
  places: Record<string, number>
  /** Canopy palette per season (chars l, d, h). */
  seasons?: Partial<Record<Season, Record<string, string>>>
}

const Canopy = z.record(z.string(), z.string()).optional()
export const TreeSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  aged: z.object({ name: z.string(), look: z.string() }).optional(),
  fruitItem: z.string().optional(),
  exotic: z.boolean().default(false),
  away: z.boolean().default(false),
  stick: z.object({ chance: z.number().min(0).max(1) }).optional(),
  fruitModel: z.string().optional(),
  sapling: z.string().optional(),
  looks: z.array(z.string()).default([]),
  weight: z.number().min(0).default(0),
  places: z.record(z.string(), z.number().min(0)).default({}),
  seasons: z.object({ spring: Canopy, summer: Canopy, autumn: Canopy, winter: Canopy }).optional(),
})

// l, d, h: the leaves' colours, most of them and the deeper and lighter ones among them; tint: how far a tree's own
// colours lean to these (0…1); fill: how full the crown is
// (0…1). Crowns stay whole all year: a tree is one closed shell with no boughs inside, so a thinned crown shows
// torn holes and crumbs, not bare boughs; a kind may still thin its own (`seasons` in its def)
export const SEASON_CANOPY: Record<Season, Record<string, string>> = {
  // (blossom, with young green leaves among it)
  spring: { l: '#f6cfdb', d: '#9cc468', h: '#fff1f3', tint: '0.92', fill: '1' },
  summer: { l: '#7ab858', d: '#548c3e', h: '#a2d478', tint: '0.3', fill: '1' },
  autumn: { l: '#e69c48', d: '#c27436', h: '#f4c868', tint: '0.75', fill: '1' },
  // (what is white on them in winter is the snow itself)
  winter: { l: '#6f8f66', d: '#4c6b50', h: '#8aa67c', tint: '0.7', fill: '1' },
}
