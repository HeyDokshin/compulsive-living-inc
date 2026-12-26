/** What each kind of place of a new island grows (panel F2), and what is about its landmarks. */
import { z } from '@sdk'
import { hash } from './noise'
import { ANYWHERE, type PlaceRules, type Spot } from './places'

type Numbers = Omit<PlaceRules, 'flowers' | 'shrubs'>

const color = (v: string) => z.string().default(v).meta({ color: true })
const share = (v: number, max = 4) => z.number().min(0).max(max).default(v).meta({ step: 0.05 })
/** `flowers`: which grow together; a place gets one of the lists, so that no two meadows are of the same colours. */
const place = (v: Partial<Numbers> & { flowers: string[][]; shrubs: string[] }) => {
  const n = { ...ANYWHERE, ...v }
  return z
    .object({
      tufts: share(n.tufts),
      tall: share(n.tall),
      turf: share(n.turf),
      clover: share(n.clover),
      pebbles: share(n.pebbles, 12),
      plumes: share(n.plumes),
      bushes: share(n.bushes),
      reeds: share(n.reeds),
      blooms: share(n.blooms, 1),
      bloomPer: share(n.bloomPer),
      fern: share(n.fern, 1),
      mushrooms: share(n.mushrooms, 1),
      iris: share(n.iris, 1),
      moss: share(n.moss, 1),
      marram: share(n.marram, 1),
      flowers: z.array(z.array(z.string())).default(v.flowers),
      shrubs: z.array(z.string()).default(v.shrubs),
    })
    .prefault({})
}

const spot = (v: Partial<Omit<Spot, 'x' | 'z' | 'r'>> & { wide?: number }) =>
  z
    .object({
      /** So many times as far as the landmark itself reaches. */
      wide: z
        .number()
        .min(0.2)
        .max(3)
        .default(v.wide ?? 1.3)
        .meta({ step: 0.1 }),
      fern: share(v.fern ?? 0, 1),
      iris: share(v.iris ?? 0, 1),
      moss: share(v.moss ?? 0, 1),
      ring: share(v.ring ?? 0, 12),
    })
    .prefault({})

export const Places = z
  .object({
    /** Open, cropped short: daisies and clover. */
    green: place({
      tufts: 0.75,
      tall: 0.7,
      clover: 1.8,
      plumes: 0.3,
      bushes: 0.45,
      blooms: 0.16,
      bloomPer: 0.8,
      flowers: [['meadow:primrose', 'meadow:buttercup']],
      shrubs: ['meadow:shrub_small', 'meadow:jasmine', 'meadow:camellia'],
    }),
    meadow: place({
      tall: 1.25,
      plumes: 1.5,
      bushes: 0.35,
      blooms: 0.72,
      bloomPer: 1.15,
      flowers: [
        ['meadow:buttercup', 'meadow:lavender', 'meadow:starflower'],
        ['meadow:zinnia', 'meadow:hibiscus', 'meadow:buttercup'],
        ['meadow:orchid', 'meadow:rose', 'meadow:primrose'],
        ['meadow:sunflower', 'meadow:lavender', 'meadow:zinnia'],
      ],
      shrubs: ['meadow:jasmine', 'meadow:camellia', 'meadow:shrub_small'],
    }),
    wood: place({
      tufts: 0.6,
      tall: 0.85,
      turf: 0.8,
      clover: 0.8,
      plumes: 0.2,
      bushes: 2.3,
      blooms: 0.14,
      bloomPer: 0.9,
      fern: 0.24,
      mushrooms: 0.05,
      moss: 0.05,
      flowers: [
        ['meadow:starflower', 'meadow:lavender'],
        ['meadow:primrose', 'meadow:starflower'],
      ],
      shrubs: ['meadow:shrub', 'meadow:hosta', 'meadow:shrub_small'],
    }),
    orchard: place({
      tufts: 0.85,
      clover: 2.2,
      plumes: 0.7,
      bushes: 0.4,
      blooms: 0.3,
      flowers: [
        ['meadow:buttercup', 'meadow:primrose'],
        ['meadow:primrose', 'meadow:zinnia'],
      ],
      shrubs: ['meadow:shrub_small', 'meadow:jasmine'],
    }),
    wetland: place({
      tufts: 1.15,
      tall: 1.35,
      turf: 1.2,
      clover: 0.4,
      plumes: 2,
      bushes: 0.5,
      reeds: 1.7,
      blooms: 0.14,
      fern: 0.05,
      iris: 0.5,
      moss: 0.05,
      flowers: [['meadow:orchid', 'meadow:starflower']],
      shrubs: ['meadow:hosta', 'meadow:rosette', 'meadow:shrub_small'],
    }),
    heights: place({
      tufts: 0.7,
      tall: 0.6,
      clover: 0.3,
      pebbles: 2.5,
      plumes: 0.6,
      bushes: 0.5,
      blooms: 0.22,
      bloomPer: 0.9,
      fern: 0.02,
      moss: 0.17,
      flowers: [
        ['meadow:lavender', 'meadow:starflower'],
        ['meadow:lavender', 'meadow:buttercup'],
      ],
      shrubs: ['meadow:sagebrush', 'meadow:shrub_small'],
    }),
    dunes: place({
      tufts: 0.5,
      clover: 0,
      plumes: 0.8,
      bushes: 0.4,
      blooms: 0.12,
      marram: 0.42,
      flowers: [['meadow:buttercup', 'meadow:primrose']],
      shrubs: ['meadow:sagebrush', 'meadow:dracaena'],
    }),
    /** About the landmarks. */
    about: z
      .object({
        lake: spot({ iris: 0.4, wide: 1.5 }),
        falls: spot({ fern: 0.45, iris: 0.35, moss: 0.3, wide: 1.8 }),
        fork: spot({ iris: 0.4 }),
        ravine: spot({ fern: 0.22, moss: 0.1, wide: 0.9 }),
        stacks: spot({}),
        spring: spot({ iris: 0.4, moss: 0.35, fern: 0.15, wide: 1.3 }),
        old_tree: spot({ moss: 0.12, fern: 0.06, ring: 3.3, wide: 0.6 }),
      })
      .prefault({}),
    /** What grows only here and there: how tall it stands (blocks) and its colours; mushrooms through the year (a share, in the middle of each month). */
    fern: z
      .object({
        height: z.number().min(0.1).max(1.5).default(0.46).meta({ step: 0.02 }),
        root: color('#3f6d34'),
        tip: color('#86b551'),
        autumn: color('#c08a45'),
      })
      .prefault({}),
    mushrooms: z
      .object({
        height: z.number().min(0.05).max(0.8).default(0.2).meta({ step: 0.01 }),
        year: z.array(z.number().min(0).max(1)).length(12).default([0, 0, 0.1, 0.3, 0.45, 0.6, 0.75, 1, 1, 1, 0.6, 0.1]),
        stem: color('#f3e8d2'),
        gills: color('#fff8ea'),
        caps: z
          .array(z.string().meta({ color: true }))
          .length(4)
          .default(['#c9793f', '#d9553f', '#e3b069', '#b8653a']),
      })
      .prefault({}),
    iris: z
      .object({
        height: z.number().min(0.2).max(1.5).default(0.68).meta({ step: 0.02 }),
        root: color('#4d8045'),
        tip: color('#9cc46c'),
        petals: z
          .array(z.string().meta({ color: true }))
          .length(4)
          .default(['#7d6fd6', '#8f7fe6', '#f2d35e', '#b9a4f0']),
      })
      .prefault({}),
    moss: z
      .object({
        root: color('#4c7434'),
        tip: color('#86ab4c'),
        /** Tiny flowers on some of the cushions. */
        stars: z
          .array(z.string().meta({ color: true }))
          .length(4)
          .default(['#a9c663', '#e79bbd', '#a9c663', '#f3eadb']),
      })
      .prefault({}),
    marram: z
      .object({
        height: z.number().min(0.1).max(1.5).default(0.6).meta({ step: 0.02 }),
        root: color('#a9a466'),
        tip: color('#d3cb8b'),
        summer: color('#b9c27a'),
      })
      .prefault({}),
  })
  .prefault({})
export type PlacesConfig = z.infer<typeof Places>

/** What the config says of each place of an island (`kinds`: what kind each is); which of its lists of flowers grows there is the seed's choice. */
export function placeRules(
  c: { places: PlacesConfig; blooms: { models: string[] }; bushes: { models: string[] } },
  kinds: readonly string[],
  seed: number,
): PlaceRules[] {
  const numbers = (ids: readonly string[], models: readonly string[]) => ids.map((id) => models.indexOf(id)).filter((n) => n >= 0)
  const byKind = c.places as unknown as Record<string, Omit<PlaceRules, 'flowers' | 'shrubs'> & { flowers: string[][]; shrubs: string[] }>
  return kinds.map((kind, n) => {
    const p = byKind[kind]
    if (!p) return ANYWHERE
    const list = p.flowers[Math.floor(hash(n, 0, 195, seed) * p.flowers.length)] ?? []
    return { ...p, flowers: numbers(list, c.blooms.models), shrubs: numbers(p.shrubs, c.bushes.models) }
  })
}

/** What is about the landmarks. */
export function spotsOf(c: { places: PlacesConfig }, marks: ReadonlyArray<{ kind: string; x: number; z: number; r: number }>): Spot[] {
  const about = c.places.about as Record<string, Omit<Spot, 'x' | 'z' | 'r'> & { wide: number }>
  return marks.flatMap(({ kind, x, z, r }) => (about[kind] ? [{ ...about[kind], x, z, r: r * about[kind].wide }] : []))
}
