/** The island office's settings (the F2 panel shows them), and the schemas of its data. */
import { z } from '@sdk'

const Hex = z.string()
const Pool = z.tuple([z.number(), z.number(), z.number(), z.number()])

/** Its room, and Капа in it. */
export const HallConfig = z.object({
  /** Floor level of the room (one stands a block above). */
  floorY: z.number().int().min(2).max(24).default(8).meta({ label: 'floor y', step: 1 }),
  /** A public hall, higher than a home; its windows' sill is level with the panelling. */
  wallHeight: z.number().int().min(3).max(6).default(4).meta({ label: 'wall height', step: 1 }),
  sill: z.number().min(0.3).max(2).default(0.95).meta({ step: 0.05 }),
  /** How near one comes in: the whole room, map and all, is in the picture. */
  zoom: z.number().min(1).max(8).default(2.75).meta({ step: 0.05 }),
  /** The close-up at the desk (`deskShot`, layout.ts). */
  shot: z
    .object({
      yaw: z.number().min(0).max(90).default(48).meta({ label: 'shot yaw (°)', step: 1 }),
      pitch: z.number().min(2).max(60).default(17).meta({ label: 'shot pitch (°)', step: 1 }),
      zoom: z.number().min(1).max(20).default(6.6).meta({ label: 'shot zoom', step: 0.1 }),
      apart: z.number().min(0.5).max(4).default(1.5).meta({ label: 'shot: across from one another', step: 0.05 }),
      height: z.number().min(0).max(3).default(1).meta({ label: 'shot height', step: 0.05 }),
      aside: z.number().min(0).max(20).default(11).meta({ label: 'room for the window', step: 0.25 }),
      above: z.number().min(0).max(20).default(4.2).meta({ label: 'room under them', step: 0.25 }),
      aspect: z.number().min(0.5).max(3).default(1.68).meta({ label: 'shot: the screen it is set for', step: 0.02 }),
      wide: z.number().min(0.5).max(3).default(1.1).meta({ label: 'wide screen from', step: 0.05 }),
    })
    .prefault({}),
  /** Its air at any hour: warm, and lighter than a home's, for it is a big hall with small windows. */
  mood: z
    .object({ color: Hex, tint: z.number().min(0).max(1), ambient: z.number().min(0).max(4), sun: z.number().min(0).max(4) })
    .default({ color: '#fff0d4', tint: 0.4, ambient: 1.45, sun: 1.25 }),
  /** After dark (see the rooms kit), its lanterns by day, and the pools of lamplight: x, z from the corner, radius, strength. */
  night: z.object({ ambient: z.number().min(0).max(4), warm: z.number().min(0).max(1) }).default({ ambient: 1, warm: 0.55 }),
  lanternDay: z.number().min(0).max(4).default(0.45).meta({ label: 'lanterns by day', step: 0.05 }),
  pools: z.array(Pool).default([
    [7, 2.6, 3, 0.6],
    [7, 5.6, 3.4, 0.4],
    [2, 6, 2.2, 0.55],
    [12, 6, 2.2, 0.45],
  ]),
  /** How high the seat's top is, how high Капа's hips are over her feet as she sits, how far back the chair stands from her (blocks). */
  seat: z.number().min(0.2).max(1).default(0.56).meta({ label: 'seat height', step: 0.01 }),
  hips: z.number().min(0).max(1).default(0.4).meta({ label: 'hips over feet', step: 0.01 }),
  /** She turns to you no further than this (degrees), this fast (1/s). */
  turn: z.number().min(0).max(90).default(42).meta({ label: 'turns to you (°)', step: 1 }),
  turnSpeed: z.number().min(0.5).max(20).default(4).meta({ label: 'turn speed', step: 0.5 }),
  /** Seconds after the door before she looks up and waves, and how long she waves. */
  notice: z.number().min(0).max(5).default(0.6).meta({ label: 'looks up after (s)', step: 0.1 }),
  wave: z.number().min(0).max(6).default(2.2).meta({ label: 'waves for (s)', step: 0.1 }),
  /** She looks at whoever is this near (blocks) and moving; so many seconds after that she writes on. */
  near: z.number().min(1).max(12).default(4.2).meta({ label: 'looks at within', step: 0.1 }),
  attention: z.number().min(0).max(30).default(3.5).meta({ label: 'writes on after (s)', step: 0.5 }),
  /** The island on the table: how wide its land is and how high it rises there (blocks; hills are made this many times steeper), cells to a facet, trees at most. */
  modelSize: z.number().min(0.5).max(1.8).default(1.68).meta({ label: 'model width', step: 0.02 }),
  modelRise: z.number().min(1).max(8).default(3).meta({ label: 'model hills ×', step: 0.25 }),
  modelStep: z.number().int().min(1).max(6).default(2).meta({ label: 'model facet (cells)', step: 1 }),
  modelTrees: z.number().int().min(0).max(400).default(140).meta({ label: 'model trees', step: 10 }),
  /** The map on the wall: pixels to a voxel of its frame. */
  mapDetail: z.number().int().min(6).max(32).default(18).meta({ label: 'map pixels', step: 1 }),
  /** …and how much of its own light it has from the lamp over it. */
  mapLight: z.number().min(0).max(1).default(0.3).meta({ label: 'map lamp', step: 0.05 }),
  voicePitch: z.number().min(80).max(900).default(300).meta({ label: 'voice pitch', step: 10 }),
  typeSpeed: z.number().min(0).max(0.2).default(0.032).meta({ label: 'type speed (s)', step: 0.002 }),
  colors: z
    .object({ wall: Hex, panel: Hex, floor: Hex, trim: Hex, door: Hex, curtain: Hex, mat: Hex })
    .default({ wall: '#ffebc2', panel: '#86a894', floor: '#cf9d68', trim: '#a9774c', door: '#8f5e38', curtain: '#86a9c9', mat: '#c9a06c' }),
})
export type HallConfig = z.infer<typeof HallConfig>

export const Config = z.object({
  /** The building (a model id), and the plot it stands on (cells): the hall's door is 120 % of the player
   * (docs/20-visual-rules.md, «Масштаб»), which makes it 6.7 × 5.4 blocks. */
  building: z.string().default('administration:office'),
  width: z.number().int().min(2).max(12).default(7).meta({ step: 1 }),
  depth: z.number().int().min(2).max(12).default(6).meta({ step: 1 }),
  /** How high it is to what flies or is thrown over it (blocks). */
  height: z.number().int().min(2).max(12).default(9).meta({ step: 1 }),
  /** The board with its name: where it hangs from the middle of the building (blocks: right, up, forward). No model, no board. */
  signboard: z
    .object({ model: z.string(), x: z.number(), y: z.number(), z: z.number() })
    .default({ model: 'administration:signboard', x: 0.35, y: 2.8, z: 1.74 }),
  /** A neighbour's plot (cells square, as the neighbours' `homeSize`): the marker's cell is its middle. */
  homeSize: z.number().int().min(2).max(8).default(4).meta({ step: 1 }),
  /** Where it stands: this far north of the island's middle (cells), or as near as there is room; free ground around it. */
  offset: z.number().int().min(-40).max(40).default(12).meta({ step: 1 }),
  clearance: z.number().int().min(0).max(10).default(2).meta({ step: 1 }),
  /** Whistles for moving a home. */
  moveCost: z.number().int().min(0).max(100000).default(3000).meta({ label: 'move a home (whistles)', step: 100 }),
  marker: z.string().default('administration:plot_marker'),
  /** The office's level from which buildings are improved here, and what a house over a neighbour's tent costs. */
  buildingsLevel: z.number().int().min(1).max(5).default(2).meta({ step: 1 }),
  homeCost: z
    .object({ bells: z.number().int().min(0).default(8000), items: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).default([]) })
    .default({
      bells: 8000,
      items: [
        { item: 'core:wood', count: 20 },
        { item: 'core:stone', count: 10 },
      ],
    }),
  /** What the third level sends by letter, and the shop holds back until then. */
  shovel: z.string().default('landscaping:big_shovel'),
  shovelLevel: z.number().int().min(1).max(5).default(3).meta({ step: 1 }),
  /** What the fifth level sends by letter: the home computer (patterns of one's own are drawn at it). */
  computer: z.string().default('decor:computer_white'),
  computerLevel: z.number().int().min(1).max(5).default(5).meta({ step: 1 }),
  /** Inside. */
  hall: HallConfig.prefault({}),
})

export const CatalogSchema = z.object({
  id: z.string(),
  title: z.string(),
  tag: z.string(),
  exclude: z.array(z.string()).default([]),
  counts: z.array(z.number().int().min(-1)).length(5),
  markup: z.number().min(0.1).max(10).default(1),
  order: z.number().default(0),
})

export const LevelSchema = z.object({
  id: z.string(),
  level: z.number().int().min(2).max(5),
  bells: z.number().int().min(0),
  items: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).default([]),
  soon: z.boolean().default(false),
})
