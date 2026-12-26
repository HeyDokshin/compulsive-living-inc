/** The meadow's balance and look (panel F2; `config/meadow.json5` overrides). */
import { z } from '@sdk'
import { Places } from './placesConfig'

const color = () => z.string().meta({ color: true })
export const Config = z.object({
  /** Tufts per lawn cell where it is thickest; patches (per block) and how much the thin parts thin out. */
  tufts: z.number().min(0).max(8).default(3.2).meta({ step: 0.1 }),
  patchScale: z.number().min(0.01).max(1).default(0.12).meta({ label: 'patch scale', step: 0.01 }),
  patchiness: z.number().min(0).max(1).default(0.55).meta({ step: 0.05 }),
  /** How much a cell's tufts gather into a clump (0 = spread evenly), and how much patches of tall grass stand out. */
  clump: z.number().min(0).max(1).default(0.55).meta({ step: 0.05 }),
  tall: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
  /** How much thicker the grass grows along the edges of a lawn (sand, banks, trails). */
  edging: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
  /** Chances per cell. */
  clover: z.number().min(0).max(1).default(0.09).meta({ step: 0.01 }),
  pebbles: z.number().min(0).max(1).default(0.055).meta({ step: 0.005 }),
  shells: z.number().min(0).max(1).default(0.07).meta({ step: 0.01 }),
  reeds: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  /** How the grass is drawn: 'soft' — smooth blades; 'voxel' — blades of little upright boxes, `grassVoxels` to a block. */
  grass: z.enum(['soft', 'voxel']).default('soft').meta({ label: 'grass style' }),
  grassVoxels: z.number().int().min(8).max(64).default(32).meta({ label: 'grass voxels per block', step: 1 }),
  /** Blades per tuft and their height (blocks). */
  blades: z.number().int().min(2).max(12).default(7).meta({ step: 1 }),
  height: z.number().min(0.1).max(1).default(0.27).meta({ step: 0.01 }),
  reedHeight: z.number().min(0.2).max(2).default(0.95).meta({ label: 'reed height', step: 0.05 }),
  /** Sway (blocks at the tip, in a light breeze); how far around a walker the grass parts, and how much. */
  sway: z.number().min(0).max(0.5).default(0.06).meta({ step: 0.01 }),
  pushRadius: z.number().min(0.1).max(3).default(0.65).meta({ label: 'push radius', step: 0.05 }),
  pushStrength: z.number().min(0).max(2).default(1).meta({ label: 'push strength', step: 0.05 }),
  /** …and how far aside the top of each goes (blocks): a tall flower farther than the grass, so that no leg shows through it. */
  push: z
    .object({
      grass: z.number().min(0).max(1).default(0.22).meta({ step: 0.01 }),
      blooms: z.number().min(0).max(1).default(0.42).meta({ step: 0.01 }),
      bushes: z.number().min(0).max(1).default(0.3).meta({ step: 0.01 }),
    })
    .prefault({}),
  /** Where walkers went the grass stays pressed and stands back up: the square kept around the focus (cells, block
   * per cell), how many seconds the grass takes to rise (time constant), how deep a step presses (0 … 1). */
  trace: z
    .object({
      cells: z.number().int().min(16).max(256).default(96).meta({ step: 8 }),
      cell: z.number().min(0.05).max(1).default(0.25).meta({ step: 0.05 }),
      recover: z.number().min(0.1).max(60).default(6).meta({ label: 'recover (s)', step: 0.1 }),
      depth: z.number().min(0).max(1).default(0.7).meta({ step: 0.05 }),
    })
    .prefault({}),
  /** Screen pixels per block below which the grass has sunk into the ground, and above which it stands full. */
  fadeOut: z.number().min(0).max(200).default(12).meta({ label: 'fade out (px/block)', step: 1 }),
  fadeIn: z.number().min(0).max(200).default(24).meta({ label: 'fade in (px/block)', step: 1 }),
  /** Grass: root matches the lawn ground so tufts feel velvety, tips catch warm sunlight. */
  grassRoot: color().default('#7cad5c'),
  grassTip: z
    .object({ spring: color().default('#b4d274'), summer: color().default('#a0c460'), autumn: color().default('#d6b458'), winter: color().default('#94a060') })
    .prefault({}),
  /** The roots take the lawn's own colour under them (its patches, its season): how much of it, whose colour, and what that is multiplied by (the ground's picture is darker and warmer than its colour). */
  soil: z
    .object({
      share: z.number().min(0).max(1).default(1).meta({ label: 'root like the lawn', step: 0.05 }),
      block: z.string().default('core:grass'),
      tone: color().default('#cfd195'),
    })
    .prefault({}),
  /**
   * How much of the corners' shade (ambient occlusion) thin plants take at the root and at the tip: that shade is worked out
   * from the picture's depth, takes a blade leaning over for a ceiling and blackens it.
   */
  shade: z
    .object({
      root: z.number().min(0).max(1).default(0.6).meta({ label: 'corner shade at the root', step: 0.05 }),
      tip: z.number().min(0).max(1).default(0.1).meta({ label: 'corner shade at the tip', step: 0.05 }),
    })
    .prefault({}),
  grassDry: color().default('#d4c36e'),
  dryAmount: z.number().min(0).max(1).default(0.32).meta({ label: 'dry patches', step: 0.05 }),
  cloverColors: z
    .object({
      root: color().default('#5b9a42'),
      tip: color().default('#92c966'),
      heads: z.array(color()).length(4).default(['#f6f1e6', '#f3d5de', '#e9a9c0', '#f6f1e6']),
    })
    .prefault({}),
  stone: z.object({ root: color().default('#8c8880'), tip: color().default('#d4cfc4') }).prefault({}),
  shell: z.object({ root: color().default('#e7b9a2'), tip: color().default('#fbefe4') }).prefault({}),
  reed: z.object({ root: color().default('#5e8b46'), tip: color().default('#bfcc7e'), head: color().default('#7a4a2b') }).prefault({}),
  lily: z
    .object({
      root: color().default('#4c944c'),
      tip: color().default('#8dc870'),
      /** Models they look like, and how many of them (neighbours in the list) float in one place. */
      models: z
        .array(z.string())
        .default([
          'meadow:lily_raft',
          'meadow:lily_pad',
          'meadow:lily_bloom',
          'meadow:lily_round',
          'meadow:lily_wide',
          'meadow:lily_buds',
          'meadow:lily_double',
        ]),
      kinds: z.number().int().min(1).max(16).default(3).meta({ step: 1 }),
      /** Those of them that have no flower: while snow lies about only these float. */
      leaves: z.array(z.string()).default(['meadow:lily_pad', 'meadow:lily_wide']),
      /** These are one flower or leaf: so many leaves of that model float round each. */
      single: z.array(z.string()).default(['meadow:lily_bloom', 'meadow:lily_pad', 'meadow:lily_wide']),
      mates: z.number().int().min(0).max(8).default(4).meta({ label: 'leaves round a single one', step: 1 }),
      mate: z.string().default('meadow:lily_pad'),
      /** Chance per cell of still water: on a pond, on a river away from its falls, in a bay of the sea shut in by land. Of two side by side one grows. */
      pond: z.number().min(0).max(1).default(0.7).meta({ step: 0.05 }),
      river: z.number().min(0).max(1).default(0.3).meta({ step: 0.05 }),
      bay: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
      /** They keep within this many cells of the bank; no river is still this near a fall. */
      bank: z.number().int().min(1).max(8).default(3).meta({ step: 1 }),
      fall: z.number().int().min(0).max(8).default(3).meta({ step: 1 }),
      /** A cell of the sea is in a bay where this share of the directions meets land within so many cells (off a straight beach it is under a half). */
      shut: z.number().min(0).max(1).default(0.7).meta({ label: 'bay: shut in', step: 0.05 }),
      reach: z.number().int().min(1).max(16).default(8).meta({ label: 'bay: land within', step: 1 }),
      /** Half across of a lily of the usual size, and the open water it leaves to the bank and to rocks (blocks). */
      half: z.number().min(0.1).max(1).default(0.58).meta({ step: 0.01 }),
      clear: z.number().min(0).max(0.5).default(0.1).meta({ step: 0.01 }),
      /** It lies this far over the water as it is drawn, and rides up and down on it by so much (blocks; less than that, or it dips under). */
      over: z.number().min(0).max(0.2).default(0.02).meta({ step: 0.005 }),
      bob: z.number().min(0).max(0.1).default(0.012).meta({ step: 0.002 }),
      /** The soft shade under it on the water: how dark, how much wider than the lily, its colour. */
      shade: z
        .object({
          dark: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
          wide: z.number().min(0.5).max(3).default(1.35).meta({ step: 0.05 }),
          color: color().default('#06202a'),
        })
        .prefault({}),
    })
    .prefault({}),
  /** Bushes: chance per lawn cell at the foot of a terrace, by a tree, rock or house, and in the open (in patches). */
  bushes: z
    .object({
      edge: z.number().min(0).max(1).default(0.34).meta({ step: 0.01 }),
      near: z.number().min(0).max(1).default(0.16).meta({ step: 0.01 }),
      field: z.number().min(0).max(0.2).default(0.03).meta({ step: 0.002 }),
      /** …and where the lawn ends: beside paths, trails, sand and banks. */
      border: z.number().min(0).max(1).default(0.18).meta({ step: 0.01 }),
      root: color().default('#508236'),
      tip: color().default('#8fc056'),
      /** Some lean to this (flowering, or yellower). */
      alt: color().default('#b7cf68'),
      sway: z.number().min(0).max(0.3).default(0.025).meta({ step: 0.005 }),
      /** Models they look like (`mesh` ones; one each by chance). Empty: the drawn shape. */
      models: z
        .array(z.string())
        .default([
          'meadow:shrub',
          'meadow:camellia',
          'meadow:hosta',
          'meadow:topiary',
          'meadow:shrub_small',
          'meadow:dracaena',
          'meadow:jasmine',
          'meadow:rosette',
          'meadow:sagebrush',
          'meadow:bromeliad',
        ]),
      /** Snow comes off a bush someone walks through: one within `reach` blocks of them, where snow lies at least `deep` (blocks); the bush is found `radius` blocks around where it stands, and the puff rises from `height` up it. Looked for every `every` seconds. */
      snow: z
        .object({
          reach: z.number().min(0.1).max(2).default(0.6).meta({ step: 0.05 }),
          radius: z.number().min(0.05).max(1).default(0.25).meta({ step: 0.05 }),
          deep: z.number().min(0).max(0.2).default(0.01).meta({ step: 0.005 }),
          height: z.number().min(0).max(2).default(0.5).meta({ step: 0.05 }),
          every: z.number().min(0).max(1).default(0.1).meta({ step: 0.01 }),
        })
        .prefault({}),
      /** How many of them (neighbours in the list) grow in one place: a region this large (blocks), as each is drawn again for its shadow. */
      kinds: z.number().int().min(1).max(16).default(3).meta({ step: 1 }),
      region: z.number().int().min(8).max(128).default(32).meta({ step: 8 }),
    })
    .prefault({}),
  /** Wildflowers: the share of the lawn in their patches, flowers per cell there, how much a patch mixes colours, their height and colours. */
  blooms: z
    .object({
      share: z.number().min(0).max(1).default(0.42).meta({ step: 0.01 }),
      per: z.number().min(0).max(5).default(1.7).meta({ step: 0.1 }),
      /** More of them in each cell that has any (each cell gives one to dig up, so clumps make nobody richer). */
      clump: z.number().min(0).max(4).default(1.4).meta({ step: 0.1 }),
      /** More of them per cell where the lawn ends: beside paths, trails, sand and banks. */
      border: z.number().min(0).max(5).default(0.4).meta({ step: 0.1 }),
      mix: z.number().min(0).max(1).default(0.25).meta({ step: 0.05 }),
      /** How far the mixed ones stray from the patch's own (a share of the list). */
      stray: z.number().min(0).max(1).default(0.3).meta({ step: 0.05 }),
      height: z.number().min(0.05).max(0.8).default(0.22).meta({ step: 0.01 }),
      stem: color().default('#6ca444'),
      leaf: color().default('#95ca64'),
      colors: z.array(color()).length(4).default(['#fcf8ee', '#ffd96a', '#f5a8c2', '#bfb0f2']),
      /** Models, in place of the four colours. */
      models: z
        .array(z.string())
        .default([
          'meadow:primrose',
          'meadow:rose',
          'meadow:buttercup',
          'meadow:orchid',
          'meadow:zinnia',
          'meadow:hibiscus',
          'meadow:sunflower',
          'meadow:lavender',
          'meadow:starflower',
          'meadow:strelitzia',
        ]),
      /** How many of them grow in one place (a `region`): the commonest there. */
      kinds: z.number().int().min(1).max(16).default(3).meta({ step: 1 }),
      /** They are over while more snow than this (0…1, the season's) lies on the island, and back when it is under `back`; a dry stalk stands in this share of their cells. */
      snow: z
        .object({
          over: z.number().min(0).max(1).default(0.08).meta({ step: 0.01 }),
          back: z.number().min(0).max(1).default(0.03).meta({ step: 0.01 }),
          stalks: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
        })
        .prefault({}),
    })
    .prefault({}),
  /** Weeds (the `weed` entities of the weeds plugin, drawn here like the rest of the lawn): soft, compact, hidden under snow. */
  weeds: z
    .object({
      height: z.number().min(0.1).max(1.2).default(0.36).meta({ step: 0.01 }),
      stalks: z.number().int().min(0).max(5).default(2).meta({ step: 1 }),
      root: color().default('#6b9d42'),
      tip: color().default('#9dc462'),
      autumn: color().default('#bfa654'),
      head: color().default('#f5f0e2'),
      sway: z.number().min(0).max(0.3).default(0.04).meta({ step: 0.005 }),
      models: z.array(z.string()).default(['meadow:weed', 'meadow:weed_dark']),
    })
    .prefault({}),
  /** Short grass all over the lawns: blades per cell at full vegetation (none at the lowest), their height, and through the year (a share of it, in the middle of each month). */
  turf: z
    .object({
      blades: z.number().int().min(0).max(64).default(24).meta({ step: 1 }),
      /** Vegetation density up to which there is none, and from which there is all of it. */
      from: z.number().min(0).max(2).default(0.3).meta({ step: 0.05 }),
      full: z.number().min(0).max(2).default(1.25).meta({ step: 0.05 }),
      height: z.number().min(0.02).max(0.6).default(0.16).meta({ step: 0.01 }),
      year: z.array(z.number().min(0).max(2)).length(12).default([0.5, 0.5, 0.65, 0.85, 1, 1.1, 1.15, 1.1, 1, 0.85, 0.7, 0.55]),
    })
    .prefault({}),
  /** Grass gone to seed: the share of the lawn (in the middle of each month), its height and the colour of its heads. */
  plumes: z
    .object({
      year: z.array(z.number().min(0).max(1)).length(12).default([0, 0, 0.01, 0.06, 0.14, 0.24, 0.32, 0.36, 0.3, 0.2, 0.1, 0.02]),
      height: z.number().min(0.1).max(1.5).default(0.52).meta({ step: 0.02 }),
      head: color().default('#d8c48a'),
    })
    .prefault({}),
  /** Grass pulled up comes back: how much of it a day by season, how many times faster after rain, and how long new blades take to rise in the morning (seconds). */
  growth: z
    .object({
      perDay: z
        .object({
          spring: z.number().min(0).max(1).default(0.34),
          summer: z.number().min(0).max(1).default(0.25),
          autumn: z.number().min(0).max(1).default(0.17),
          winter: z.number().min(0).max(1).default(0),
        })
        .prefault({}),
      rain: z.number().min(1).max(4).default(1.6).meta({ step: 0.1 }),
      rise: z.number().min(0).max(120).default(20).meta({ step: 1 }),
    })
    .prefault({}),
  /** Below this vegetation density (the quality level's) plants are drawn by their light copies alone, where they have one. */
  lightBelow: z.number().min(0).max(2).default(0.8).meta({ label: 'light copies below', step: 0.05 }),
  /** Above it: full models where a block takes at least this many pixels of the picture, light copies where it looks smaller. */
  fullPixels: z.number().min(0).max(400).default(140).meta({ label: 'full models from px a block', step: 5 }),
  /** Round where the camera looks (blocks) the grass is drawn blade by blade, with midribs and small ones between; it needs a block to be this many pixels of the picture. */
  close: z
    .object({
      distance: z.number().min(0).max(24).default(6).meta({ label: 'fine grass within', step: 0.5 }),
      pixels: z.number().min(0).max(400).default(90).meta({ label: 'fine grass from px a block', step: 5 }),
      /** Where the quality draws a smaller share of the plants than this (Low), there is none. */
      least: z.number().min(0).max(1).default(0.5).meta({ label: 'fine grass from share of plants', step: 0.05 }),
      /** …and the light tufts, all the grass there is then, are that much bigger: so many blades more, a blade so many times wider than a fine one, so many times taller. */
      alone: z
        .object({
          width: z.number().min(1).max(4).default(2.1).meta({ step: 0.05 }),
          height: z.number().min(0.5).max(2).default(1.3).meta({ step: 0.05 }),
          blades: z.number().int().min(0).max(8).default(2).meta({ step: 1 }),
        })
        .prefault({}),
    })
    .prefault({}),
  /** When all the land has to be laid anew (its hills changed), this many squares of it a frame. */
  squares: z.number().int().min(1).max(400).default(8).meta({ label: 'squares laid a frame', step: 1 }),
  /** Side of the regions (blocks) in which only a few kinds of flowers and lilies grow. */
  region: z.number().int().min(8).max(128).default(8).meta({ step: 8 }),
  /** What the places of a new island grow, and what is about its landmarks. */
  places: Places,
  /** Top blocks that make a lawn, and a beach, and those that are natural rock. */
  lawn: z.string().default('#core:flora_soil'),
  beach: z.string().default('#core:beach'),
  rock: z.string().default('#core:rock'),
  /** What lies or grows there becomes: a pebble, a shell, a bush dug up, flowers dug up (one of these). */
  stoneItem: z.string().default('core:stone'),
  shellItem: z.string().default('core:shell'),
  bushItem: z.string().default('meadow:bush'),
  flowerItems: z.string().default('#garden:wild'),
  /** Snow deeper than this (blocks) hides what lies on the ground. */
  underSnow: z.number().min(0).max(1).default(0.03).meta({ label: 'hidden under snow', step: 0.01 }),
})
export type MeadowConfig = z.infer<typeof Config>
