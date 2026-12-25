/**
 * What an insect is about: it walks in short runs, climbs its trunk, goes round its rock, hops, rows over the water,
 * flies about its flower or from spot to spot — and what it does when frightened. No picture here (`posture.ts`), no
 * three.js: over a fake world it is tested as it is.
 */
import type { Footing } from '@shared/insectLegs'
import type { Trunk } from '@shared/insectBody'
import {
  bugPause,
  coast,
  comeAbout,
  easeBugSpeed,
  flyTo,
  hopArc,
  hover,
  smoothBugHeading,
  walkTo,
  wrapBugAngle,
  type BugFleeMode,
  type BugGait,
  type Flier,
  type Walker,
} from './behavior'
import type { Config } from './config'
import type { Place } from './spots'
import type { Girth } from './surface'

/** The world as an insect needs it. */
export interface Around {
  cfg: Config
  rand(): number
  /** How high the drawn ground is. */
  land(x: number, z: number): number
  /** May it be there (dry, or afloat), coming from this height? */
  free(x: number, z: number, y: number, afloat: boolean): boolean
  /** How thick a rock is at its foot, this way from its middle. */
  side(rock: Girth, angle: number): number
  /** A stroke's ring on the water. */
  ring(x: number, z: number): void
}

export interface BugLife extends Walker, Flier {
  readonly place: Place
  readonly gait: BugGait
  /** Lives on the wing here: in the air, about a flower, or — with wings — over the water. */
  readonly flier: boolean
  /** It has wing cases to open first. */
  readonly cased: boolean
  /** Half as wide as it is with its legs, half as long (blocks). */
  readonly wide: number
  readonly long: number
  on: Footing
  /** …and where the ground is there. */
  trunk: (Trunk & { y: number }) | null
  rock: Girth | null
  /** The middle of its rock, tree or flower, or where it came. */
  readonly around: { x: number; z: number }
  readonly home: { a: number; b: number; y: number }
  mode: BugFleeMode
  /** What it does: sits (or hangs in the air), is on its way, gathers itself for a hop, is off the ground. */
  doing: 'rest' | 'go' | 'crouch' | 'air'
  /** Seconds left of a rest, since it began what it does, of its life. */
  rest: number
  since: number
  t: number
  life: number
  /** Where it is going, how far that was at first. */
  ta: number
  tb: number
  ty: number
  span: number
  /** A flier off its perch, on its way back to it, and for how long yet. */
  flying: boolean
  landing: boolean
  out: number
  /** Through a hop (0…1), where from, and how high the hop is now. */
  hop: number
  fromA: number
  fromB: number
  high: number
  /** It climbs tail first: too long to turn round on so thin a trunk. */
  backs: boolean
  /** What it was on is gone: it falls so fast (blocks/s), from `high` over the ground. */
  falls: number
  /** Through a stroke of the oars (0…1). */
  row: number
  /** In this rest it cleans itself, or sings. */
  cleans: boolean
  sings: boolean
  /** Seconds since its fright (0: calm), where to, and how much it has rolled up. */
  fled: number
  away: number
  curl: number
}

export function newLife(
  is: Pick<BugLife, 'place' | 'gait' | 'flier' | 'cased' | 'wide' | 'long' | 'on' | 'trunk' | 'rock' | 'around' | 'mode'>,
  at: { x: number; y: number; z: number; heading: number },
  env: Pick<Around, 'cfg' | 'rand'>,
): BugLife {
  const { cfg, rand } = env
  const [a, h] = is.trunk ? [at.x, Math.max(at.y, is.trunk.y + is.long + OFF_GROUND)] : [at.x, at.z]
  const aloft = is.flier && is.place !== 'flowers'
  const b: BugLife = {
    ...is,
    a,
    b: h,
    x: at.x,
    y: at.y,
    z: at.z,
    heading: at.heading,
    home: { a, b: h, y: at.y },
    v: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    turning: 0,
    doing: 'rest',
    rest: is.rock ? 0 : 1 + rand() * 3,
    since: 0,
    t: rand() * 60,
    life: cfg.lifeMin + rand() * Math.max(0, cfg.lifeMax - cfg.lifeMin),
    ta: a,
    tb: h,
    ty: at.y,
    span: 0,
    flying: aloft,
    landing: false,
    out: 0,
    hop: 0,
    fromA: a,
    fromB: h,
    high: 0,
    backs: false,
    falls: 0,
    row: 0,
    cleans: false,
    sings: false,
    fled: 0,
    away: at.heading,
    curl: 0,
  }
  if (!aloft) stands(b)
  return b
}

/** Where a walker is in the world, by its place on its surface. */
function stands(b: BugLife): void {
  if (!b.trunk) {
    b.x = b.a
    b.z = b.b
    b.y = b.on.height(b.a, b.b)
    return
  }
  const angle = -b.a * b.on.curve
  const r = 1 / b.on.curve + b.on.height(b.a, b.b)
  b.x = b.trunk.x + Math.sin(angle) * r
  b.y = b.b
  b.z = b.trunk.z + Math.cos(angle) * r
}

/** Frighten it: `x`, `z` is what it flees from. */
export function frighten(b: BugLife, x: number, z: number): void {
  if (b.fled > 0) return
  b.fled = 1e-3
  b.since = 0
  b.landing = false
  b.away = b.trunk ? (b.heading > -Math.PI / 2 && b.heading < Math.PI / 2 ? 0.5 : -0.5) : Math.atan2(b.x - x, b.z - z)
  // under its rock, if it has one
  if (b.rock && b.mode === 'run') b.away = Math.atan2(b.around.x - b.x, b.around.z - b.z)
}

/** What it lives on is no more (the tree is felled, the flower picked, the rock broken): it is on its own over the ground. */
export function bereft(b: BugLife, ground: Footing, x: number, z: number): void {
  if (!b.flying) {
    // (out from the trunk, as it held on there)
    const out = b.trunk ? Math.atan2(b.x - b.trunk.x, b.z - b.trunk.z) : b.heading
    b.on = ground
    b.a = b.x
    b.b = b.z
    b.high = Math.max(0, b.y - ground.height(b.x, b.z))
    b.heading = out
    b.v = 0
    if (b.mode === 'fly' && b.high > DROPS) {
      // its wings catch it as it falls
      b.flying = true
      b.high = 0
      b.vx = b.vz = b.vy = 0
    } else b.y = ground.height(b.x, b.z)
  }
  b.trunk = null
  b.rock = null
  b.home.a = b.x
  b.home.b = b.z
  b.home.y = ground.height(b.x, b.z)
  b.doing = 'rest'
  b.rest = 0
  frighten(b, x, z)
}
/** From lower than this it does not fall but sit (blocks). */
const DROPS = 0.05
/** How fast a small thing falls (blocks/s²), and at most. */
const FALL = { by: 9, most: 3.5 } as const

/** How long it is on the run till it is gone (s). */
export const FLED = 2.2
/** Running, it weaves (rad) and looks ahead this far (blocks). */
const WEAVE = 0.3
const AHEAD = 0.3
const AWAY = 0.33
/** Flying off, it climbs so fast (blocks/s). */
const CLIMBS = 1.75
/** A hop is at least and at most this long (blocks); a trunk's runs are at least this part of the longest. */
const HOP = { least: 0.5, more: 0.9 } as const
const RUN_LEAST = 0.3
/** The most of a run on a trunk that goes round it (share of its length), and how far round its head may be there of its middle (rad): a longer one goes straighter. */
const ASLANT = 0.7
const OFF_SIDE = 0.6
/** A trunk is climbed no lower than its own half length and this (blocks). */
const OFF_GROUND = 0.12
/** So many times half as long as the trunk is thick, it does not turn round on it but climbs down tail first. */
const TOO_LONG = 1.3
/** On a flower its body keeps within this share of the way to the rim. */
const WITHIN = 0.45
/** Runs on the ground (blocks). */
const RUN = { least: 0.35, more: 1.3 } as const
/** It is there (blocks); it gives up after this long (s). */
const THERE = 0.015
const GIVES_UP = 9
/** From here in the last glide onto a perch it only sinks (blocks). */
const SETTLES = 0.16

const rests = (b: BugLife, env: Around, seconds: number) => {
  const { gait: g } = b
  b.doing = 'rest'
  b.since = 0
  b.rest = seconds
  b.cleans = seconds > 0.8 && env.rand() < g.clean
  b.sings = !b.cleans && g.hop > 0 && seconds > 1 && env.rand() < 0.5
}
const setOff = (b: BugLife, a: number, bb: number) => {
  b.doing = 'go'
  b.since = 0
  b.ta = a
  b.tb = bb
  b.span = Math.hypot(a - b.a, bb - b.b)
}

/** How much of its way on a trunk may go round it. */
const slant = (b: BugLife) => Math.min(ASLANT, OFF_SIDE / Math.max(0.01, b.long * b.on.curve))
/** …and which way it climbs to be at this height: long ones keep looking where they do. */
const climbs = (b: BugLife, h: number) => {
  b.backs = b.long * b.on.curve > TOO_LONG && h > b.b !== Math.cos(b.heading) > 0
}

/** A step of its life. True when it is gone for good. */
export function live(b: BugLife, dt: number, env: Around): boolean {
  b.t += dt
  b.life -= dt
  b.since += dt
  if (b.on.curve <= 0 && !b.flying && b.doing !== 'air' && b.high > 0) {
    b.falls = Math.min(FALL.most, b.falls + FALL.by * dt)
    b.high = Math.max(0, b.high - b.falls * dt)
    if (b.high === 0) b.falls = 0
    stands(b)
    return false
  }
  const gone = b.fled > 0 ? flees(b, dt, env) : (calm(b, dt, env), false)
  if (!b.flying) stands(b)
  else if (!b.trunk) {
    b.a = b.x
    b.b = b.z
  }
  return gone
}

function calm(b: BugLife, dt: number, env: Around): void {
  if (b.flier) return flits(b, dt, env)
  if (b.gait.hop > 0) return hops(b, dt, env)
  if (b.mode === 'row') return rows(b, dt, env)
  const { cfg } = env
  const full = cfg.crawlSpeed * b.gait.speed * (b.trunk ? cfg.trunkSpeed : 1)
  if (b.doing === 'rest') {
    coast(b, 0, full, cfg.speedRamp, dt)
    if ((b.rest -= dt) <= 0 && !aims(b, env)) rests(b, env, 0.3 + bugPause(b.gait, env.rand()))
    return
  }
  if (walkTo(b, b.ta, b.tb, full, cfg.walkTurn, cfg.turnStop, cfg.speedRamp, dt, b.backs) < THERE || b.since > GIVES_UP)
    rests(b, env, bugPause(b.gait, env.rand()))
}

/** Pick the next place to walk to, if there is one. */
function aims(b: BugLife, env: Around): boolean {
  const { cfg, rand } = env
  if (b.trunk) {
    // up or down, now and then round to the side: aslant, a body across a thin trunk would stick out on both sides
    const run = cfg.trunkRun * (RUN_LEAST + rand() * (1 - RUN_LEAST))
    const side = (rand() * 2 - 1) * run * (rand() < 0.35 ? 1 : 0.5) * slant(b)
    const up = (rand() < 0.5 ? -1 : 1) * Math.sqrt(Math.max(0, run * run - side * side))
    const most = cfg.trunkRound / b.on.curve
    // (its tail stays off the ground too)
    const low = b.trunk.y + Math.max(cfg.trunkLow, b.long + OFF_GROUND)
    const high = Math.max(low, b.trunk.y + cfg.trunkHigh)
    const a = Math.min(b.home.a + most, Math.max(b.home.a - most, b.a + side))
    const h = b.b + up > high || b.b + up < low ? b.b - up : b.b + up
    setOff(b, a, Math.min(high, Math.max(low, h)))
    climbs(b, b.tb)
    return b.span > THERE * 2
  }
  if (b.rock) {
    const now = Math.atan2(b.a - b.around.x, b.b - b.around.z)
    const way = now + (rand() * 2 - 1) * 0.7
    const r = env.side(b.rock, way) + cfg.rockGap + b.wide
    const [x, z] = [b.around.x + Math.sin(way) * r, b.around.z + Math.cos(way) * r]
    if (!env.free(x, z, b.home.y, false) && Math.floor(x) + Math.floor(z) * 1e4 !== Math.floor(b.around.x) + Math.floor(b.around.z) * 1e4) return false
    setOff(b, x, z)
    return true
  }
  if (b.place === 'flowers') {
    const way = rand() * Math.PI * 2
    const { edge } = b.on
    const r = Math.sqrt(rand()) * Math.min(cfg.perchRadius, (edge?.r ?? Infinity) * WITHIN)
    setOff(b, (edge?.a ?? b.home.a) + Math.sin(way) * r, (edge?.b ?? b.home.b) + Math.cos(way) * r)
    return true
  }
  return roams(b, env, b.gait.hop > 0 ? HOP : RUN)
}

/** Somewhere within its bounds, with a clear way there. */
function roams(b: BugLife, env: Around, long: { least: number; more: number }): boolean {
  const { cfg, rand } = env
  const afloat = b.place === 'water'
  for (let i = 0; i < 6; i++) {
    // (rather ahead than back)
    const way = b.heading + (rand() * 2 - 1) * (1.2 + i * 0.6)
    const far = long.least + rand() * long.more
    const a = b.a + Math.sin(way) * far
    const z = b.b + Math.cos(way) * far
    if (Math.hypot(a - b.home.a, z - b.home.b) > cfg.roam) continue
    let clear = true
    for (let d = 0.25; clear && d < far + 0.25; d += 0.25) clear = env.free(b.a + Math.sin(way) * d, b.b + Math.cos(way) * d, b.home.y, afloat)
    if (!clear) continue
    setOff(b, a, z)
    return true
  }
  // nowhere from here but home
  if (Math.hypot(b.a - b.home.a, b.b - b.home.b) < 0.3) return false
  setOff(b, b.home.a, b.home.b)
  return true
}

/** Turn to the spot on its feet, crouch, off — and down again. */
function hops(b: BugLife, dt: number, env: Around, times = 1): void {
  const { cfg } = env
  if (b.doing === 'rest') {
    b.v = 0
    if ((b.rest -= dt) <= 0 && !aims(b, env)) rests(b, env, 0.3 + bugPause(b.gait, env.rand()))
  } else if (b.doing === 'go') {
    const way = Math.atan2(b.ta - b.a, b.tb - b.b)
    b.heading = smoothBugHeading(b.heading, way, times > 1 ? cfg.fleeTurn : cfg.walkTurn, dt)
    if (Math.abs(wrapBugAngle(way - b.heading)) < 0.08) {
      b.doing = 'crouch'
      b.since = 0
    }
  } else if (b.doing === 'crouch') {
    if (b.since < cfg.hopCrouch) return
    b.doing = 'air'
    b.hop = 0
    b.fromA = b.a
    b.fromB = b.b
  } else if (hopOn(b, dt, env, times)) {
    if (times > 1) b.doing = 'crouch'
    rests(b, env, times > 1 ? 0 : bugPause(b.gait, env.rand()))
  }
}

/** Through the air; true when it is down. */
function hopOn(b: BugLife, dt: number, { cfg }: Around, times: number): boolean {
  b.hop = Math.min(1, b.hop + (dt * cfg.crawlSpeed * b.gait.speed * (times > 1 ? 1.4 : 1)) / Math.max(0.2, b.span))
  b.a = b.fromA + (b.ta - b.fromA) * b.hop
  b.b = b.fromB + (b.tb - b.fromB) * b.hop
  b.high = hopArc(b.hop) * b.gait.hop * times * Math.min(1, b.span / 0.8)
  return b.hop >= 1
}

/** Stroke by stroke: a pull, and it glides until the next. */
function rows(b: BugLife, dt: number, env: Around, times = 1): void {
  const { cfg } = env
  const full = cfg.crawlSpeed * b.gait.speed * times
  b.v *= Math.exp(-cfg.strokeDrag * dt)
  const goes = b.doing === 'go' || times > 1
  if (!goes) {
    // the oars come to rest where they are drawn at rest
    if (b.row > 0) b.row = Math.min(1, b.row + dt * cfg.strokeRate)
    if (b.row >= 1) b.row = 0
    if ((b.rest -= dt) <= 0 && !roams(b, env, RUN)) rests(b, env, 0.3 + bugPause(b.gait, env.rand()))
  } else {
    if (times === 1) {
      const left = Math.hypot(b.ta - b.a, b.tb - b.b)
      b.heading = smoothBugHeading(b.heading, Math.atan2(b.ta - b.a, b.tb - b.b), cfg.walkTurn, dt)
      if (left < 0.12 || b.since > GIVES_UP) rests(b, env, bugPause(b.gait, env.rand()))
    }
    const was = b.row
    b.row += dt * cfg.strokeRate * (times > 1 ? 1.8 : 1)
    if (was === 0 || b.row >= 1) {
      b.row = b.row >= 1 ? b.row - 1 : b.row
      b.v += full
      env.ring(b.a, b.b)
    }
  }
  coast(b, b.v, full, 0, dt)
}

/** On the wing: from spot to spot, or off its flower for a while and back onto it. */
function flits(b: BugLife, dt: number, env: Around): void {
  const { cfg, rand } = env
  const { gait: g } = b
  const speed = cfg.flySpeed * g.speed
  const flower = b.place === 'flowers'
  if (!b.flying) {
    // sitting on the flower
    if ((b.rest -= dt) > 0) return
    b.flying = true
    b.landing = false
    b.out = 3 + rand() * 4
    b.vx = b.vz = 0
    b.vy = 0.3
    away(b, env)
    return
  }
  b.out -= dt
  if (b.landing) {
    const left = Math.hypot(b.home.a - b.x, b.home.b - b.z)
    if (left > SETTLES) {
      flyTo(
        b,
        b.home.a,
        b.home.y + Math.min(0.3, left * 0.5),
        b.home.b,
        speed * easeBugSpeed(left, b.since, cfg.arriveRadius, cfg.speedRamp, 0.3),
        g.wander * 0.3,
        b.t,
        dt,
      )
      return
    }
    // the last of it straight down onto its feet
    const k = 1 - Math.exp(-dt * 6)
    b.x += (b.home.a - b.x) * k
    b.z += (b.home.b - b.z) * k
    b.y = Math.max(b.home.y, b.y - Math.min(speed, 0.15 + (b.y - b.home.y) * 3) * dt)
    b.vx = b.vz = b.vy = 0
    b.turning *= 1 - k
    if (b.y - b.home.y < 0.004 && left < 0.02) {
      b.flying = b.landing = false
      b.a = b.x
      b.b = b.z
      rests(b, env, 3 + rand() * 5)
    }
    return
  }
  if (flower && b.out <= 0) {
    b.landing = true
    b.since = 0
    return
  }
  if (b.doing === 'rest') {
    hover(b, b.ty, dt)
    if ((b.rest -= dt) <= 0) away(b, env)
    return
  }
  const left = flyTo(
    b,
    b.ta,
    b.ty,
    b.tb,
    speed * easeBugSpeed(Math.hypot(b.ta - b.x, b.tb - b.z), b.since, cfg.arriveRadius, cfg.speedRamp, cfg.easeFloor),
    g.wander,
    b.t,
    dt,
  )
  if (left > 0.12 && b.since < GIVES_UP) return
  if (g.pauseMax > 0) rests(b, env, bugPause(g, rand()))
  else away(b, env)
}

/** The next spot in the air. */
function away(b: BugLife, env: Around): void {
  const { cfg, rand } = env
  b.doing = 'go'
  b.since = 0
  if (b.place === 'flowers') {
    const way = Math.atan2(b.x - b.home.a, b.z - b.home.b) + 0.8 + rand() * 2.2
    const r = 0.3 + rand() * 0.45
    b.ta = b.home.a + Math.sin(way) * r
    b.tb = b.home.b + Math.cos(way) * r
    b.ty = b.home.y + 0.2 + rand() * 0.4
    return
  }
  b.ta = b.home.a + (rand() * 2 - 1) * 3.5
  b.tb = b.home.b + (rand() * 2 - 1) * 3.5
  const under = env.land(b.ta, b.tb)
  // over the water it keeps low, and clears the bank where the spot is ashore
  b.ty = b.place === 'water' ? Math.max(under, b.home.y) + cfg.skimHeight + rand() * cfg.skimSpan : Math.max(under, b.home.y - 1.3) + 1.1 + rand() * 1.2
}

function flees(b: BugLife, dt: number, env: Around): boolean {
  const { cfg } = env
  b.fled += dt
  if (b.mode === 'curl') {
    // it lies rolled up till all is quiet, then goes on
    b.v = 0
    const still = b.fled < cfg.curlFor
    b.curl = Math.min(1, Math.max(0, b.curl + (still ? dt : -dt) / cfg.curlTime))
    if (!still && b.curl <= 0) {
      b.fled = 0
      rests(b, env, 0.6)
    }
    return false
  }
  if (b.mode === 'fly') {
    const ready = b.flying ? 0 : cfg.crouch + (b.cased ? cfg.openTime : 0)
    if (b.fled < ready) return false
    if (!b.flying) {
      b.flying = true
      // off the bark, or up from the ground
      if (b.trunk) b.away = Math.atan2(b.x - b.trunk.x, b.z - b.trunk.z)
      b.vy = 0.6
    }
    const speed = cfg.flySpeed * cfg.fleeFly
    const k = 1 - Math.exp(-dt / Math.max(0.01, cfg.speedRamp))
    const way = b.away + b.gait.wander * 0.7 * Math.sin(b.t * 5)
    b.vx += (Math.sin(way) * speed - b.vx) * k
    b.vz += (Math.cos(way) * speed - b.vz) * k
    b.vy += (CLIMBS - b.vy) * k
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.z += b.vz * dt
    comeAbout(b, dt)
    return b.fled > FLED + ready
  }
  if (b.mode === 'row') {
    if (!env.free(b.a + Math.sin(b.heading) * AHEAD, b.b + Math.cos(b.heading) * AHEAD, b.y, true)) b.away += 5 * dt
    b.heading = smoothBugHeading(b.heading, b.away, cfg.runTurn, dt)
    rows(b, dt, env, cfg.fleeRun * 0.4)
    return b.fled > FLED
  }
  if (b.mode === 'hop') {
    if (b.doing === 'rest' || (b.doing === 'go' && b.since > 1)) {
      // the next hop, turned aside from what is in the way
      for (let i = 0; i < 6; i++) {
        const way = b.away + (i % 2 ? 1 : -1) * i * 0.45
        const far = (HOP.least + HOP.more) * 1.2
        b.ta = b.a + Math.sin(way) * far
        b.tb = b.b + Math.cos(way) * far
        if (env.free(b.ta, b.tb, b.y, false)) break
      }
      setOff(b, b.ta, b.tb)
    }
    hops(b, dt, env, cfg.fleeHop)
    return b.fled > FLED && b.high <= 0.02
  }
  const full = cfg.crawlSpeed * Math.max(0.5, b.gait.speed) * cfg.fleeRun * (b.gait.speed > 1 ? 0.55 : 1)
  if (b.trunk) {
    // round to the other side of the tree and up
    climbs(b, b.b + 1)
    walkTo(b, b.a + Math.sign(b.away) * AWAY * slant(b), b.b + AWAY * 0.75, full * cfg.trunkSpeed, cfg.runTurn, cfg.turnStop, cfg.speedRamp, dt, b.backs)
    return b.fled > FLED
  }
  if (b.rock) {
    walkTo(b, b.around.x, b.around.z, full, cfg.runTurn, cfg.turnStop, cfg.speedRamp, dt)
    return Math.hypot(b.a - b.around.x, b.b - b.around.z) < env.side(b.rock, Math.atan2(b.a - b.around.x, b.b - b.around.z)) - b.wide || b.fled > FLED * 2
  }
  if (!env.free(b.a + Math.sin(b.away) * AHEAD, b.b + Math.cos(b.away) * AHEAD, b.y, false)) b.away += 6 * dt
  b.heading = smoothBugHeading(b.heading, b.away + Math.sin(b.t * 9) * WEAVE, cfg.runTurn, dt)
  coast(b, full * Math.max(0, Math.cos(wrapBugAngle(b.away - b.heading))), full, cfg.speedRamp, dt)
  return b.fled > FLED
}
