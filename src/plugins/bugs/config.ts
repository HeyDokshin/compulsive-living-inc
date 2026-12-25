/** Every number of the insects: where and how many, what frightens them, how each body plan moves. */
import { z } from '@sdk'

const num = (least: number, most: number, usual: number, label: string, step: number) => z.number().min(least).max(most).default(usual).meta({ label, step })

/** One body plan's way of moving (see `BugGait`); every number has a default per gait below. */
const gait = (d: {
  speed: number
  pause?: [number, number]
  wing?: [number, number, number]
  bob?: [number, number]
  lean?: number
  hop?: number
  glide?: number
  look?: number
  breath?: number
  stretch?: number
  wander?: number
  clean?: number
  steps?: [number, number, number]
}) =>
  z
    .object({
      speed: num(0.05, 12, d.speed, 'speed', 0.05),
      pauseMin: num(0, 30, d.pause?.[0] ?? 0, 'pause min (s)', 0.1),
      pauseMax: num(0, 30, d.pause?.[1] ?? 0, 'pause max (s)', 0.1),
      wingRate: num(0, 120, d.wing?.[0] ?? 0, 'wing beat (rad/s)', 1),
      wingSwing: num(0, 1.5, d.wing?.[1] ?? 0, 'wing swing (rad)', 0.01),
      wingRest: num(0, 1.5, d.wing?.[2] ?? 0, 'wings at rest (rad)', 0.01),
      bob: num(0, 0.5, d.bob?.[0] ?? 0, 'bob (blocks)', 0.005),
      bobRate: num(0, 30, d.bob?.[1] ?? 0, 'bob speed (rad/s)', 0.1),
      lean: num(0, 0.6, d.lean ?? 0, 'leans in flight (rad)', 0.01),
      hop: num(0, 2, d.hop ?? 0, 'hop height (blocks)', 0.05),
      glide: num(0, 0.9, d.glide ?? 0, 'glides (share of time)', 0.01),
      look: num(0, 1.5, d.look ?? 0, 'looks about (rad)', 0.01),
      breath: num(0, 0.3, d.breath ?? 0, 'breath (share of height)', 0.005),
      stretch: num(0, 0.4, d.stretch ?? 0, 'stretch (share of length)', 0.01),
      wander: num(0, 2, d.wander ?? 0, 'strays from its way in flight (share of speed)', 0.05),
      clean: num(0, 1, d.clean ?? 0, 'cleans itself at rest (share of pauses)', 0.05),
      steps: z
        .object({
          stride: num(0.1, 0.95, d.steps?.[0] ?? 0.7, 'stride (share of the reach)', 0.05),
          down: num(0.5, 0.95, d.steps?.[1] ?? 0.58, 'a foot is down (share of a stride)', 0.01),
          high: num(0, 1, d.steps?.[2] ?? 0.3, 'lifts a foot (share of the knee)', 0.05),
          settle: num(0.2, 10, 2.5, 'puts its feet right (strides/s)', 0.1),
        })
        .prefault({}),
    })
    .prefault({})

export const Config = z.object({
  maxBugs: z.number().int().min(0).max(40).default(9).meta({ label: 'max bugs', step: 1 }),
  radius: z.number().min(5).max(40).default(15).meta({ step: 1 }),
  spawnEvery: num(0.1, 30, 1.6, 'spawn every (s)', 0.1),
  /** Bugs never appear closer than this to the player. */
  minSpawnDistance: num(0, 20, 5, 'min spawn distance', 0.5),
  /** A walking player scares bugs closer than this (blocks): closer than that one sneaks. 0: walking never scares. */
  walkScareRadius: num(0, 10, 0.45, 'scare radius: walking', 0.1),
  /** A running player scares bugs closer than this (blocks). */
  runScareRadius: num(0, 10, 2, 'scare radius: running', 0.1),
  /** Short hysteresis cooldown (s) after spawning or scaring to avoid oscillation. */
  scareCooldown: num(0, 5, 0.6, 'scare cooldown (s)', 0.1),
  /** A missed net swing scares bugs this close (blocks). */
  missScareRadius: num(0, 10, 2.5, 'scare radius: miss', 0.1),
  /** The net catches bugs this close to the swing point in front of the player. */
  netReach: num(0.3, 3, 1.8, 'net reach', 0.05),
  scale: num(0.2, 2, 0.55, 'bug scale', 0.01),
  /** How dark the shade under one that walks is. */
  shade: num(0, 1, 0.42, 'shade under it', 0.02),
  /** Brightness of glowing bugs (fireflies, moths) at night. */
  glow: z.number().min(0).max(2).default(1).meta({ step: 0.05 }),
  /** …and how wide their light is (× the species' own), at most what share of the picture's height. */
  haloScale: num(0, 2, 0.75, 'halo size', 0.05),
  haloMost: num(0.01, 0.5, 0.12, 'largest halo (share of the picture)', 0.01),
  flySpeed: num(0.1, 6, 1.1, 'fly speed', 0.1),
  crawlSpeed: num(0.05, 3, 0.35, 'crawl speed', 0.05),
  /** Seconds a bug stays before it may leave (when the player isn't close). */
  lifeMin: z.number().min(5).max(600).default(50).meta({ step: 5 }),
  lifeMax: z.number().min(5).max(900).default(140).meta({ step: 5 }),
  /** A crawler on a flower wanders this far from the middle of it (blocks). */
  perchRadius: num(0, 1, 0.12, 'perch radius', 0.01),
  /** On the ground it keeps within this of where it lives (blocks); about a rock, this far from its foot. */
  roam: num(0.2, 6, 2, 'roams (blocks)', 0.1),
  rockGap: num(0, 0.6, 0.09, 'off a rock (blocks)', 0.01),
  /** On a trunk: from how high to how high above its foot, and how far round it from the side it is seen on (rad). */
  trunkLow: num(0.2, 2, 0.4, 'on a trunk from (blocks)', 0.05),
  trunkHigh: num(0.4, 3, 1, 'on a trunk to (blocks)', 0.05),
  trunkRound: num(0, 3.1, 0.9, 'round a trunk (rad)', 0.05),
  /** The longest run up or down it at once (blocks), and how fast it climbs (share of its crawl). */
  trunkRun: num(0.05, 1, 0.3, 'run on a trunk (blocks)', 0.05),
  trunkSpeed: num(0.1, 2, 0.7, 'climbs (share of its speed)', 0.05),
  /** A flier slows down over the last blocks before the spot it flies to, and takes this long (s) to pick up speed. */
  arriveRadius: num(0, 3, 0.7, 'arrive radius', 0.05),
  /** A winged bug of the water (a damselfly) flies this low over it: the least height and how much more at random (blocks). */
  skimHeight: num(0, 2, 0.25, 'skim height', 0.05),
  skimSpan: num(0, 2, 0.5, 'skim span', 0.05),
  speedRamp: num(0, 2, 0.25, 'speed ramp (s)', 0.05),
  /** Sitting down on a perch and taking off is spread over this long; a body turns and leans over in about this long (s). */
  settleTime: num(0.01, 2, 0.28, 'takes off, sits down (s)', 0.02),
  leanTime: num(0.01, 1, 0.12, 'leans over (s)', 0.01),
  /** A beetle opens its wing cases this long before it lets go (s). */
  openTime: num(0.02, 2, 0.32, 'opens its wing cases (s)', 0.02),
  /** Turning on its feet (rad/s): walking, and on the run. Beyond this off its way it stops to turn (rad). */
  walkTurn: num(0.5, 20, 3.4, 'turns on its feet (rad/s)', 0.1),
  runTurn: num(0.5, 30, 9, 'turns on the run (rad/s)', 0.5),
  turnStop: num(0.2, 3, 1.1, 'stops to turn beyond (rad)', 0.05),
  /** Before a hop it crouches this long, so deep (share of its height). */
  hopCrouch: num(0.02, 1, 0.16, 'crouches before a hop (s)', 0.01),
  hopDeep: num(0, 0.8, 0.4, 'crouches so deep (share)', 0.05),
  /** A skater's stroke: how often (a second) and how much of the speed is gone by the next one. */
  strokeRate: num(0.3, 5, 1.7, 'strokes a second', 0.1),
  strokeDrag: num(0.2, 8, 2.6, 'glides out (1/s)', 0.1),
  /** The ring each stroke leaves on the water (blocks), and how high. */
  ringWide: num(0, 1, 0.14, 'ring of a stroke (blocks)', 0.01),
  ringHigh: num(0, 1, 0.12, 'ring of a stroke (height)', 0.01),
  /** Frightened, it crouches this long before it springs off (s), and turns away this fast (rad/s). A new one grows out this long (s). */
  crouch: num(0, 1, 0.09, 'crouches (s)', 0.01),
  fleeTurn: num(1, 60, 14, 'turns away (rad/s)', 1),
  growIn: num(0.01, 3, 0.5, 'grows in (s)', 0.05),
  /** Running, hopping and flying off: so many times its usual speed; a hop on the run is so many times as high. */
  fleeRun: num(1, 12, 5, 'runs off (× its crawl)', 0.5),
  fleeFly: num(1, 12, 3, 'flies off (× its flight)', 0.5),
  fleeHop: num(1, 5, 2, 'hops off (× as high)', 0.1),
  /** How long what rolls up or draws in stays so (s), and how long it takes to. */
  curlFor: num(0.5, 30, 4, 'stays rolled up (s)', 0.5),
  curlTime: num(0.05, 2, 0.3, 'rolls up (s)', 0.05),
  /** The slowest a flier gets while easing in and out (share of its speed). */
  easeFloor: num(0.01, 1, 0.12, 'ease floor', 0.01),
  /** How each body plan moves: speed, pauses (a hover in the air), wing beat, bobbing, hops, steps. */
  gaits: z
    .object({
      butterfly: gait({ speed: 0.8, wing: [9, 1.2, 0.45], bob: [0.07, 4.6], lean: 0.14, glide: 0.22, wander: 0.8, look: 0.15 }),
      moth: gait({ speed: 1, wing: [17, 0.75, 0.1], bob: [0.04, 7], lean: 0.1, glide: 0.08, wander: 0.5, look: 0.15 }),
      bee: gait({ speed: 0.9, pause: [0.3, 1.2], wing: [70, 0.35, 0], bob: [0.02, 6], lean: 0.1, look: 0.25, wander: 0.25, clean: 0.6 }),
      dragonfly: gait({ speed: 2.6, pause: [0.7, 2], wing: [55, 0.16, 0], bob: [0.012, 3], lean: 0.07, look: 0.5, clean: 0.3 }),
      beetle: gait({ speed: 1, pause: [0.6, 2.6], wing: [60, 0.4, 0], bob: [0.02, 5], lean: 0.1, look: 0.3, breath: 0.03, wander: 0.3, clean: 0.35 }),
      scurry: gait({ speed: 2.2, pause: [0.2, 1], look: 0.45, clean: 0.3, steps: [0.8, 0.55, 0.3] }),
      hopper: gait({ speed: 5, pause: [1.2, 3.5], hop: 0.4, look: 0.2, breath: 0.04, clean: 0.3 }),
      skater: gait({ speed: 2.2, pause: [0.3, 1.4], look: 0.15 }),
      creeper: gait({ speed: 0.3, pause: [0, 0.6], look: 0.12, stretch: 0.1, steps: [0.6, 0.7, 0.3] }),
    })
    .prefault({}),
})
export type Config = z.infer<typeof Config>
