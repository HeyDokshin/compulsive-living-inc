/** The settings of the boulders. */
import { z } from '@sdk'

const share = (v: number, max = 5) => z.number().min(0).max(max).default(v).meta({ step: 0.05 })
/** Stones of a place of a new island: shares of the usual at its banks and under its cliffs, and the chance per cell of a loose group on open ground. */
const place = (banks: number, cliffs: number, loose = 0) =>
  z.object({ banks: share(banks), cliffs: share(cliffs), loose: z.number().min(0).max(0.5).default(loose).meta({ step: 0.005 }) }).prefault({})
const about = (wide: number, banks: number, cliffs: number, loose: number) =>
  z.object({ ...place(banks, cliffs, loose).unwrap().shape, wide: share(wide) }).prefault({})

export const Config = z.object({
  places: z
    .object({
      green: place(0.8, 0.8),
      meadow: place(0.8, 1),
      wood: place(0.9, 1.3, 0.03),
      orchard: place(0.7, 0.8),
      /** (soft banks, for the reeds and irises) */
      wetland: place(0.4, 0.8),
      heights: place(1.2, 1.7, 0.28),
      dunes: place(1, 1),
    })
    .prefault({}),
  looseSize: z.number().min(0.3).max(1.44).default(1.42).meta({ label: 'loose stone', step: 0.02 }),
  looseOnRock: z.number().min(0).max(20).default(1.8).meta({ label: 'loose stones on bare rock', step: 0.5 }),
  about: z.object({ falls: about(1.6, 1.8, 2, 0.12), ravine: about(1, 1.5, 1.8, 0.05), spring: about(1.2, 1.6, 1.5, 0.1) }).prefault({}),
  /** Chance of a rock per bank side: under a raised bank, along a level grassy shore, on a beach. */
  raisedBank: z.number().min(0).max(1).default(0.62).meta({ label: 'raised bank', step: 0.01 }),
  shore: z.number().min(0).max(1).default(0.42).meta({ step: 0.01 }),
  beach: z.number().min(0).max(1).default(0.06).meta({ step: 0.01 }),
  /** Rocky stretches of the beaches: their share, the chance there and the size. */
  rocky: z.number().min(0).max(1).default(0.38).meta({ label: 'rocky beaches', step: 0.02 }),
  rockyChance: z.number().min(0).max(1).default(0.75).meta({ label: 'rocks there', step: 0.05 }),
  rockyScale: z.number().min(0.1).max(2).default(1.05).meta({ label: 'their scale', step: 0.05 }),
  /** Groups of stones at the foot of cliffs at least `cliffHeight` blocks high (too high to climb): how willingly, and how many cells apart. */
  cliff: z.number().min(0).max(1).default(0.6).meta({ step: 0.01 }),
  cliffHeight: z.number().int().min(2).max(8).default(2).meta({ label: 'cliff height', step: 1 }),
  cliffApart: z.number().int().min(1).max(4).default(1).meta({ label: 'cliff groups apart', step: 1 }),
  /** The big stone of a group (blocks across; it is in the way), and the share of the groups that have only small ones. */
  cliffSize: z.number().min(0.2).max(1.4).default(1.3).meta({ label: 'cliff stone', step: 0.05 }),
  cliffSmall: z.number().min(0).max(1).default(0.2).meta({ label: 'only small ones', step: 0.05 }),
  /** Shares of a stone's size: how deep it sits in the ground, how far before the bank its middle is, how much of it has to be seen. */
  cliffSink: z.number().min(0.05).max(0.5).default(0.16).meta({ label: 'cliff stone sunk', step: 0.01 }),
  cliffOff: z.number().min(0).max(0.5).default(0.15).meta({ label: 'off the bank', step: 0.01 }),
  cliffSeen: z.number().min(0).max(1).default(0.35).meta({ label: 'seen at least', step: 0.05 }),
  /** Deep snow would cover it: how far it comes up with that (a share of how deep it sits). */
  cliffSnow: z.number().min(0).max(1).default(0.85).meta({ label: 'up with the snow', step: 0.05 }),
  /** How it leans at most (radians). */
  cliffTilt: z.number().min(0).max(0.3).default(0.12).meta({ label: 'cliff stone leans', step: 0.01 }),
  /** What a natural cliff is made of; paths no stone lies on, nor on ground as worn as this (0…1), nor this near (cells) to a building. */
  cliffBlocks: z.string().default('#core:ground'),
  keepBlocks: z.string().default('#landscaping:paved'),
  keepWorn: z.number().min(0.05).max(1).default(0.3).meta({ label: 'off trails worn', step: 0.05 }),
  keepBuildings: z.number().int().min(0).max(4).default(2).meta({ label: 'off buildings', step: 1 }),
  /** Blocks across, under a raised bank; level shores and beaches get a share of it. */
  size: z.number().min(0.2).max(3).default(1.15).meta({ step: 0.05 }),
  shoreScale: z.number().min(0.1).max(1).default(0.85).meta({ label: 'shore scale', step: 0.05 }),
  beachScale: z.number().min(0.1).max(1).default(0.4).meta({ label: 'beach scale', step: 0.05 }),
  /** How far a rock may reach over ground one walks on (blocks). */
  overhang: z.number().min(0).max(1).default(0.22).meta({ step: 0.02 }),
  sizeJitter: z.number().min(0).max(1).default(0.45).meta({ label: 'size jitter', step: 0.05 }),
  companion: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  clusterScale: z.number().min(0.01).max(1).default(0.12).meta({ label: 'cluster scale', step: 0.01 }),
  clustering: z.number().min(0).max(1).default(0.7).meta({ step: 0.05 }),
  /** Stone shapes, and how each is made. */
  shapes: z.number().int().min(1).max(8).default(5).meta({ step: 1 }),
  detail: z.number().int().min(1).max(4).default(2).meta({ step: 1 }),
  /** Rocks smaller than this (blocks across) are made one step simpler: nobody sees the difference. */
  plain: z.number().min(0).max(3).default(0.7).meta({ label: 'plain below', step: 0.05 }),
  lumps: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
  chips: z.number().int().min(0).max(12).default(7).meta({ step: 1 }),
  squat: z.number().min(0.3).max(1.2).default(0.95).meta({ step: 0.02 }),
  /** Colours: stone in dents and in the light, moss on top; how much each rock's shade varies. */
  dark: z.string().default('#5f6266').meta({ color: true }),
  light: z.string().default('#b0b2b1').meta({ color: true }),
  moss: z.string().default('#93a865').meta({ color: true }),
  /** Moss: at most this much of the moss colour, the share a dry rock keeps, how much the midday sun on a side keeps
   * it off, and how far from water (blocks) a rock is still damp. */
  mossAmount: z.number().min(0).max(1).default(0.55).meta({ label: 'moss', step: 0.05 }),
  mossDry: z.number().min(0).max(1).default(0.3).meta({ label: 'moss on dry rock', step: 0.05 }),
  mossLit: z.number().min(0).max(1).default(0.85).meta({ label: 'sun keeps moss off', step: 0.05 }),
  mossReach: z.number().min(0).max(12).default(4).meta({ label: 'damp near water (blocks)', step: 0.5 }),
  toneJitter: z.number().min(0).max(0.5).default(0.12).meta({ label: 'tone jitter', step: 0.01 }),
  /** Top blocks that make a beach. */
  beachBlocks: z.string().default('#core:beach'),
  castShadow: z.boolean().default(true),
  /** Side (blocks) of the pieces the island's rocks are drawn in: those off screen are skipped. */
  region: z.number().int().min(8).max(128).default(24).meta({ step: 8 }),
})
export type Config = z.infer<typeof Config>
