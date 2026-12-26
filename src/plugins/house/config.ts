/** The house's settings (balance and looks; the F2 panel shows them). */
import { z } from '@sdk'

export type HouseConfig = z.infer<typeof Config>
export const Config = z.object({
  floorY: z.number().int().min(2).max(24).default(8).meta({ label: 'floor y', step: 1 }),
  wallHeight: z.number().int().min(2).max(8).default(3).meta({ label: 'wall height', step: 1 }),
  /** House footprint (cells) — matches the models (32 voxels at 1/8). */
  size: z.number().int().min(2).max(8).default(5).meta({ step: 1 }),
  frontRows: z.number().int().min(1).max(4).default(2).meta({ label: 'front rows', step: 1 }),
  clearance: z.number().int().min(0).max(8).default(2).meta({ step: 1 }),
  /** Starting finishes. */
  wall: z.string().default('house:wall_cream'),
  floor: z.string().default('house:floor_planks'),
  /** The attic and the basement: lower walls, their own starting finishes. */
  atticWallHeight: z.number().int().min(2).max(8).default(3).meta({ label: 'attic wall height', step: 1 }),
  atticWall: z.string().default('house:wall_logs'),
  atticFloor: z.string().default('house:floor_planks'),
  basementWallHeight: z.number().int().min(2).max(8).default(3).meta({ label: 'basement wall height', step: 1 }),
  basementWall: z.string().default('house:wall_stone'),
  basementFloor: z.string().default('house:floor_flags'),
  /** Stairs: panelled down to the floor (`closed`) or open under the steps, how many cells long, their surfaces. */
  stairStyle: z.enum(['closed', 'open']).default('closed').meta({ label: 'stairs' }),
  stairCells: z.number().int().min(2).max(8).default(5).meta({ label: 'stairs up (cells)', step: 1 }),
  basementStairCells: z.number().int().min(2).max(8).default(4).meta({ label: 'basement stairs (cells)', step: 1 }),
  /** Wings (the island office builds them): cells added at a time, the most on one side, the price in the hall and its share underground and upstairs. */
  wingCells: z.number().int().min(1).max(2).default(2).meta({ label: 'wing (cells)', step: 1 }),
  wingMost: z.number().int().min(0).max(2).default(2).meta({ label: 'wing: most cells on a side', step: 1 }),
  wingBells: z.number().int().min(0).default(12000).meta({ label: 'wing price', step: 500 }),
  wingItems: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).default([
    { item: 'core:wood', count: 15 },
    { item: 'core:stone', count: 10 },
  ]),
  wingBasement: z.number().min(0.1).max(1).default(0.75).meta({ label: 'wing price: basement share', step: 0.05 }),
  wingAttic: z.number().min(1).max(4).default(1.5).meta({ label: 'wing price: attic share', step: 0.05 }),
  /** A tent has no wings and no rooms: they are built from this level of the house on. */
  worksFromLevel: z.number().int().min(0).max(3).default(1).meta({ label: 'wings and rooms from level', step: 1 }),
  /** A separate room behind a door on a side of the hall: its size (cells, walls included) and its price. */
  roomSize: z.number().int().min(6).max(12).default(8).meta({ label: 'side room size', step: 1 }),
  roomBells: z.number().int().min(0).default(30000).meta({ label: 'side room price', step: 500 }),
  roomItems: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).default([
    { item: 'core:wood', count: 30 },
    { item: 'core:stone', count: 20 },
  ]),
  stairs: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:panel', color: '#f4ead8' }),
  stairsTop: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:painted_wood', color: '#d8a878' }),
  stairsRail: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:painted_wood', color: '#b98655' }),
  /** Seconds to walk over a cell of stairs; how far up or down them one comes into a room (cells). */
  stairPace: z.number().min(0.1).max(2).default(0.44).meta({ label: 'stairs (s/cell)', step: 0.02 }),
  /** Seconds to get going on them. */
  stairEase: z.number().min(0.01).max(1).default(0.12).meta({ label: 'stairs: setting off (s)', step: 0.01 }),
  stairArrive: z.number().min(0.5).max(6).default(2.2).meta({ label: 'arrive on the stairs', step: 0.1 }),
  /** How briskly the legs go on them (`biped.speed`, 1 = walking). */
  stairLegs: z.number().min(0).max(2).default(0.9).meta({ step: 0.05 }),
  /** How far past the middle of the cell before them, facing them, one is taken up or down (cells; touching them is 0.2). */
  stairCatch: z.number().min(0).max(0.2).default(0.15).meta({ step: 0.01 }),
  /** What the house stands on once it has a basement (blocks deep): hides the opening in the floor from the side. */
  footings: z
    .object({ material: z.string(), color: z.string(), depth: z.number().min(0.5).max(5) })
    .default({ material: 'house:masonry', color: '#b9ada0', depth: 2.4 }),
  /** Trims, the door and the mat (rooms kit surfaces). */
  trim: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:painted_wood', color: '#fbf6ee' }),
  door: z.object({ material: z.string(), color: z.string() }).default({ material: 'core:wood', color: '#e9c9a3' }),
  curtain: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:curtain', color: '#fffaf2' }),
  mat: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:doormat', color: '#e8d2ae' }),
  /** With the lights off: share of the room light left. */
  dark: z.number().min(0).max(1).default(0.4).meta({ label: 'lights off', step: 0.05 }),
  /** The mailbox: how far its door opens (radians); how briskly it and the flag swing (times a second), and how long they go on (0 not at all, near 1 long). */
  boxDoor: z.number().min(0).max(2.6).default(1.75).meta({ label: 'mailbox door opens', step: 0.05 }),
  boxDoorBeats: z.number().min(0.2).max(6).default(1.3).meta({ label: 'mailbox door, swings a second', step: 0.1 }),
  boxDoorRings: z.number().min(0).max(0.95).default(0.5).meta({ label: 'mailbox door, goes on swinging', step: 0.05 }),
  flagBeats: z.number().min(0.2).max(6).default(1.8).meta({ label: 'mailbox flag, swings a second', step: 0.1 }),
  flagRings: z.number().min(0).max(0.95).default(0.65).meta({ label: 'mailbox flag, goes on swinging', step: 0.05 }),
  /** Seconds after an island is opened before the house is made ready to be drawn, for the first visit (0: not). */
  rehearseAfter: z.number().min(0).max(60).default(2.5).meta({ label: 'made ready after (s)', step: 0.5 }),
  /** Furniture put in the room the first time you come home. */
  starter: z.array(z.object({ piece: z.string(), variant: z.string(), dx: z.number(), dz: z.number() })).default([
    { piece: 'decor:bed', variant: 'mint', dx: -2, dz: -2 },
    { piece: 'decor:rug_round', variant: 'pink', dx: 0, dz: 0 },
    { piece: 'decor:table', variant: 'natural', dx: 2, dz: -2 },
  ]),
})
