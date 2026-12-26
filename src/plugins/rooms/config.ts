/** The rooms kit's settings (the F2 panel shows them). */
import { z } from '@sdk'

const Hex = z.string()

const Cover = z.object({ material: z.string(), color: Hex })

/** The light of a room's lanterns (dressing that is a `lamp`). */
export const Lanterns = z.object({
  /** Their color, how bright by day and in the middle of the night, how far they light (blocks). */
  color: Hex.default('#ffc27a').meta({ color: true }),
  day: z.number().min(0).max(4).default(0.6).meta({ label: 'by day', step: 0.05 }),
  night: z.number().min(0).max(4).default(1.3).meta({ label: 'at night', step: 0.05 }),
  reach: z.number().min(0.5).max(12).default(4).meta({ step: 0.1 }),
  /** Pools of lamplight painted on the floor and the tops: how bright, when they come on, when they are full (hours of light: the sun sets at 18, see `api.time.sunHour`). */
  strength: z.number().min(0).max(4).default(1).meta({ label: 'pools', step: 0.05 }),
  from: z.number().min(12).max(24).default(17.5).meta({ label: 'pools from', step: 0.1 }),
  full: z.number().min(12).max(24).default(20).meta({ label: 'pools full', step: 0.1 }),
  /** Under each lantern where the quality level gives lamps no light of their own: radius, brightness. */
  pool: z.tuple([z.number(), z.number()]).default([2.2, 0.8]),
})
export type Lanterns = z.infer<typeof Lanterns>

const Key = z.object({ h: z.number().min(0).max(24), color: Hex, light: z.number().min(0).max(2) })
export const Config = z.object({
  /** Wall slab thickness, door and window heights, trims (blocks). A door opening is 120 % of the player's height
   * (docs/20-visual-rules.md, «Масштаб»; tested in tests/architecture/proportions.test.ts). */
  thick: z.number().min(0.1).max(0.9).default(0.32).meta({ step: 0.01 }),
  lowHeight: z.number().min(0.1).max(2).default(0.55).meta({ label: 'cutaway wall height', step: 0.05 }),
  doorTop: z.number().min(1.5).max(3.5).default(1.68).meta({ label: 'door top', step: 0.05 }),
  sill: z.number().min(0.3).max(2).default(0.85).meta({ step: 0.05 }),
  windowTop: z.number().min(1.5).max(3.8).default(1.95).meta({ label: 'window top', step: 0.05 }),
  /** Wall lamps hang this high (above what hangs on the wall beside a window: pictures end at 1.85); the door's knob sits at this share of the door's height. */
  lampHeight: z.number().min(0.5).max(3.5).default(2).meta({ label: 'wall lamp height', step: 0.05 }),
  /** …and this far to the side of the window: clear of its curtain and rod. */
  lampAside: z.number().min(0.3).max(2).default(0.75).meta({ label: 'wall lamp aside', step: 0.05 }),
  knobHeight: z.number().min(0.2).max(0.8).default(0.45).meta({ label: 'door knob (share of door)', step: 0.01 }),
  baseboard: z.number().min(0).max(0.5).default(0.17).meta({ step: 0.01 }),
  cornice: z.number().min(0).max(0.5).default(0.14).meta({ step: 0.01 }),
  trimDepth: z.number().min(0.01).max(0.2).default(0.05).meta({ label: 'trim depth', step: 0.005 }),
  frame: z.number().min(0.02).max(0.3).default(0.1).meta({ step: 0.01 }),
  /** Stairs: steps per block, their thickness and overhang, the handrail and its posts, the board along the side. */
  stairs: z
    .object({
      steps: z.number().int().min(2).max(6).default(3).meta({ step: 1 }),
      tread: z.number().min(0.02).max(0.2).default(0.07).meta({ step: 0.01 }),
      nosing: z.number().min(0).max(0.1).default(0.03).meta({ step: 0.005 }),
      rail: z.number().min(0.3).max(1.5).default(0.8).meta({ step: 0.05 }),
      post: z.number().min(0.04).max(0.2).default(0.1).meta({ step: 0.01 }),
      stringer: z.number().min(0.05).max(0.6).default(0.28).meta({ step: 0.01 }),
    })
    .prefault({}),
  /** An opening in the floor: how deep one sees into it, and how dark it is down there (1 = not). */
  wellDepth: z.number().min(0.5).max(4).default(2.2).meta({ label: 'well depth', step: 0.1 }),
  wellDark: z.number().min(0).max(1).default(0.12).meta({ label: 'well dark', step: 0.01 }),
  /** Below the ground: the colors of the light and how strong it is. */
  under: z
    .object({
      sky: Hex.default('#fff0dc').meta({ color: true }),
      ground: Hex.default('#a8988a').meta({ color: true }),
      ambient: z.number().min(0).max(3).default(1.25).meta({ step: 0.05 }),
      sun: z.number().min(0).max(1).default(0.15).meta({ step: 0.01 }),
    })
    .prefault({}),
  /** Material repeats per block on walls, and on floors. */
  tiles: z.number().min(0.1).max(4).default(0.5).meta({ step: 0.05 }),
  floorTiles: z.number().min(0.1).max(4).default(1).meta({ label: 'floor tiles', step: 0.05 }),
  textureSize: z.number().int().min(64).max(1024).default(512).meta({ label: 'texture size', step: 64 }),
  /** Corners and the floor along the walls get darker (0 off … 1 strong), over this many blocks. */
  floorShade: z.number().min(0).max(1).default(0.32).meta({ label: 'floor shade', step: 0.01 }),
  floorShadeReach: z.number().min(0.2).max(4).default(1.4).meta({ label: 'floor shade reach', step: 0.1 }),
  /** The sky behind the windows and the light through them along the day (wraps round midnight). */
  sky: z.array(Key).default([
    { h: 0, color: '#1d2850', light: 0.12 },
    { h: 5, color: '#2a3766', light: 0.1 },
    { h: 6.5, color: '#f2b48e', light: 0.55 },
    { h: 8.5, color: '#a9dcf6', light: 0.9 },
    { h: 15.5, color: '#9fd6f4', light: 0.95 },
    { h: 18, color: '#f6a676', light: 0.75 },
    { h: 19.5, color: '#6b4f86', light: 0.25 },
    { h: 21, color: '#1d2850', light: 0.12 },
  ]),
  /** Light falling through the windows: color by day and by night, strength. */
  sunlight: Hex.default('#fff1cf').meta({ color: true }),
  moonlight: Hex.default('#9fb6ff').meta({ color: true }),
  lightPool: z.number().min(0).max(1).default(0.42).meta({ label: 'light pool', step: 0.01 }),
  /** The light in the air under a window: how bright a block of it is seen through, and in how many thin sheets it is drawn. */
  beam: z.number().min(0).max(1).default(0.35).meta({ step: 0.01 }),
  beamSheets: z.number().int().min(1).max(48).default(16).meta({ label: 'beam sheets', step: 1 }),
  motes: z.number().int().min(0).max(200).default(36).meta({ label: 'dust motes per window', step: 1 }),
  /** The sun's (and the moon's) own patch through each window: it follows the light and breaks at the walls (`windowSun.ts`). */
  sun: z
    .object({
      light: z.number().min(0).max(1).default(0.62).meta({ step: 0.01 }),
      /** What is left of the soft pool under a window while the sun's patch lies in the room (0…1). */
      pool: z.number().min(0).max(1).default(0.45).meta({ label: 'pool under the sun', step: 0.05 }),
      /** How high the sun stands at noon and where (degrees; 0: towards +z, 90: +x); it crosses half the sky in a day. */
      noon: z.number().min(10).max(85).default(52).meta({ step: 1 }),
      azimuth: z.number().min(0).max(360).default(135).meta({ step: 5 }),
      panesX: z.number().int().min(1).max(6).default(2).meta({ label: 'panes across', step: 1 }),
      panesY: z.number().int().min(1).max(6).default(2).meta({ label: 'panes up', step: 1 }),
      bar: z.number().min(0).max(0.3).default(0.07).meta({ label: 'frame bar', step: 0.005 }),
      soft: z.number().min(0).max(0.3).default(0.018).meta({ label: 'blur per block', step: 0.005 }),
      fade: z.number().min(0).max(1).default(0.08).meta({ label: 'dimmer per block', step: 0.01 }),
      margin: z.number().min(0).max(1).default(0.3).meta({ step: 0.05 }),
      leaves: z.number().min(0).max(1).default(0.14).meta({ label: 'leaf shade', step: 0.01 }),
      leafSize: z.number().min(0.1).max(4).default(1).meta({ label: 'leaf size', step: 0.05 }),
      leafSpeed: z.number().min(0).max(2).default(0.12).meta({ label: 'leaf stir', step: 0.01 }),
    })
    .prefault({}),
  /** Rooms that are tents (`tent` of a shell). */
  tent: z
    .object({
      /** The cloth stands so far from the middle, goes straight up to the eave and leans in to the ridge; the slopes hang through by `sag` (blocks). */
      half: z.number().min(2).max(6).default(2.55).meta({ step: 0.05 }),
      eave: z.number().min(0).max(2).default(0.7).meta({ step: 0.05 }),
      ridge: z.number().min(2).max(6).default(3.25).meta({ step: 0.05 }),
      sag: z.number().min(0).max(0.6).default(0.15).meta({ step: 0.01 }),
      /** How high a side rolled up before the camera still stands. */
      rolled: z.number().min(0.1).max(1).default(0.36).meta({ step: 0.02 }),
      /** How much of the day shines through the cloth, and how much more with the sun behind it. */
      through: z.number().min(0).max(1).default(0.36).meta({ label: 'light through', step: 0.02 }),
      behind: z.number().min(0).max(1).default(0.34).meta({ label: 'sun behind', step: 0.02 }),
      /** How far a breeze moves the cloth (blocks) and swings the lantern (radians). */
      stir: z.number().min(0).max(0.2).default(0.022).meta({ step: 0.002 }),
      swing: z.number().min(0).max(0.5).default(0.05).meta({ step: 0.01 }),
      /** Rain on the cloth: how loud, how high it sounds (Hz). */
      patter: z.number().min(0).max(1).default(0.1).meta({ step: 0.01 }),
      patterPitch: z.number().min(200).max(6000).default(1500).meta({ label: 'patter pitch', step: 50 }),
      /** The lantern hangs so far under the ridge; how bright it lights and how far (blocks). */
      drop: z.number().min(0).max(2).default(0.3).meta({ step: 0.05 }),
      lantern: z.number().min(0).max(8).default(1.5).meta({ label: 'lantern light', step: 0.05 }),
      reach: z.number().min(0.5).max(12).default(6).meta({ step: 0.1 }),
      /** What hangs there (half a block high, standing on its foot). */
      lamp: z.string().default('house:camp_lantern'),
      /** The sheet on the ground, its folded edge, the poles, the ropes and ties, the ground it stands on (and under snow). */
      ground: Cover.default({ material: 'house:doormat', color: '#ecd3a2' }),
      hem: Cover.default({ material: 'core:canvas', color: '#c99c62' }),
      pole: Cover.default({ material: 'core:wood', color: '#e6c39a' }),
      rope: Cover.default({ material: 'core:canvas', color: '#ead2a0' }),
      lawn: Cover.default({ material: 'core:grass', color: '#ffffff' }),
      lawnInWinter: Cover.default({ material: 'core:snow_crust', color: '#e8f0fa' }),
      /** The air under the cloth, unless the room brings its own `mood`: the day comes in soft and warm. */
      air: z
        .object({ color: Hex, tint: z.number().min(0).max(1), ambient: z.number().min(0).max(4), sun: z.number().min(0).max(2) })
        .default({ color: '#ffe2b4', tint: 0.45, ambient: 1.3, sun: 0.55 }),
    })
    .prefault({}),
  /** Lamps on the walls: their color and their glow. */
  lamp: Hex.default('#ffc978').meta({ color: true }),
  lampGlow: z.number().min(0).max(2).default(0.9).meta({ label: 'lamp glow', step: 0.05 }),
  glowForward: z.number().min(0).max(2).default(0.7).meta({ label: 'glow forward', step: 0.05 }),
  /** Where lamps get real light (`api.render.lights.max`): how bright a wall lamp lights the room, how far (blocks). */
  lampLight: z.number().min(0).max(8).default(0.55).meta({ label: 'lamp light', step: 0.05 }),
  lampReach: z.number().min(0.5).max(12).default(4.5).meta({ label: 'lamp reach', step: 0.1 }),
  /** Lanterns among a room's dressing, unless it brings its own light for them. */
  lanterns: Lanterns.prefault({}),
  /** A room after dark, unless it brings its own (`night` of a shell): how bright the light everywhere is (1 = as it comes) and how far its
   * color turns to the lamps' (0…1). Lamps reach a few blocks: this is what is seen by between them. */
  nightAmbient: z.number().min(0).max(4).default(1.4).meta({ label: 'night ambient', step: 0.05 }),
  nightWarm: z.number().min(0).max(1).default(0.6).meta({ label: 'night warmth', step: 0.05 }),
})
export type Config = z.infer<typeof Config>
