/** How an insect holds itself while it does what it does: its life put into the pose its body takes (`@shared/insectBody`). */
import type { InsectPose } from '@shared/insectPose'
import { hopAir, lookAbout, wingsAloft, wingsAtRest } from './behavior'
import type { Config } from './config'
import type { BugLife } from './life'

/** Wings beat this much faster in fright. */
const HURRY = 1.35
/** It leans into a turn by so much of how hard it turns, and no further (rad). */
const BANKS = 0.09
const BANKS_MOST = 0.7
/** Nose down by its speed (rad per block/s), at most. */
const DIPS = 0.12
const DIPS_MOST = 0.35
/** Cleaning and singing come and go over the first and last of a rest (s). */
const COMES = 0.35
/** Landing from a hop it sinks this deep and comes up again (share of its height, s). */
const GIVES = { deep: 0.3, over: 0.22 } as const
/** Breath and a creeper's ripple (rad/s). */
const BREATH = 2.2
const RIPPLE = 5
/** How it holds itself off the ground in a hop: nose up by so much of the slope of its flight. */
const HOP_PITCH = 0.55

/** Move one number towards another over about `time` seconds. */
const near = (now: number, to: number, time: number, dt: number) => now + (to - now) * (1 - Math.exp(-dt / time))
const steady = (now: number, to: number, time: number, dt: number) => (to > now ? Math.min(to, now + dt / time) : Math.max(to, now - dt / time))
const within = (x: number, most: number) => Math.min(most, Math.max(-most, x))

/** What it holds from frame to frame beside its pose. */
export interface Hold {
  pose: InsectPose
  /** Radians into its wing beats: a change of pace then breaks no beat. */
  beat: number
}

export function hold(h: Hold, b: BugLife, flap: 'flutter' | 'buzz', size: number, dt: number, cfg: Config): InsectPose {
  const { pose: p } = h
  const { gait: g } = b
  const scared = b.fled > 0
  const calm = b.doing === 'rest' && !scared
  p.t = b.t
  p.size = size
  p.heading = b.heading
  p.a = b.flying ? b.x : b.a
  p.b = b.flying ? b.z : b.b
  p.curl = b.curl
  h.beat += g.wingRate * (scared ? HURRY : 1) * dt

  // on the wing, in a hop, or on its feet
  p.spread = steady(p.spread, b.flying ? 1 : 0, cfg.settleTime, dt)
  const hopping = b.doing === 'air' && !b.flying
  p.air = hopping ? hopAir(b.hop) : b.falls > 0 ? 1 : p.spread
  const opens = b.cased && (b.flying || (scared && b.mode === 'fly' && b.fled > cfg.crouch * 0.5))
  p.open = steady(p.open, opens ? 1 : 0, cfg.openTime, dt)
  const beats = b.cased ? Math.max(0, p.open - 0.5) * 2 : p.spread
  p.wing = beats > 0 ? wingsAloft(b.cased ? 'buzz' : flap, g, h.beat, b.t, scared) * beats + wingsAtRest(flap, g, b.t) * (1 - beats) : wingsAtRest(flap, g, b.t)

  if (b.flying) {
    p.high = (Math.sin(b.t * g.bobRate) + (flap === 'buzz' ? 0 : 0.6 * Math.sin(b.t * g.bobRate * 0.37 + 1.3))) * g.bob * p.spread
    const fast = Math.hypot(b.vx, b.vz)
    p.pitch = near(
      p.pitch,
      -Math.min(DIPS_MOST, fast * DIPS) * (g.lean > 0 ? 1 : 0) + Math.sin(b.t * g.bobRate * 0.8) * g.lean * 0.4 + within(b.vy * 0.12, 0.3),
      cfg.leanTime,
      dt,
    )
    // (to the left is a turn the way the angle grows: the left side goes down)
    p.roll = near(p.roll, within(-b.turning * BANKS, BANKS_MOST) + Math.sin(b.t * g.bobRate * 0.6) * g.lean * 0.5, cfg.leanTime, dt)
    p.yaw = near(p.yaw, calm ? g.look * lookAbout(b.t) : 0, cfg.leanTime * 2, dt)
    p.look = near(p.look, 0, cfg.leanTime, dt)
  } else {
    p.high = b.high
    const nose = hopping ? HOP_PITCH * Math.atan2(b.gait.hop * 4 * (1 - 2 * b.hop), Math.max(0.3, b.span)) : 0
    p.pitch = near(p.pitch, nose, hopping ? 0.05 : cfg.leanTime, dt)
    p.roll = near(p.roll, 0, cfg.leanTime, dt)
    p.yaw = near(p.yaw, 0, cfg.leanTime, dt)
    p.look = near(p.look, calm ? g.look * lookAbout(b.t) : 0, cfg.leanTime * 2, dt)
  }

  // gathered for a spring, giving as it lands, breathing at rest
  let low = 0
  if (b.doing === 'crouch') low = cfg.hopDeep * Math.min(1, b.since / cfg.hopCrouch)
  else if (scared && b.mode === 'fly' && !b.flying) low = cfg.hopDeep * 0.6 * Math.min(1, b.fled / Math.max(0.01, cfg.crouch))
  else if (g.hop > 0 && calm && b.since < GIVES.over) low = GIVES.deep * Math.sin((Math.PI * b.since) / GIVES.over)
  else if (calm) low = -g.breath * Math.sin(b.t * BREATH)
  p.low = near(p.low, low, 0.03, dt)

  const part = calm ? Math.min(1, b.since / COMES, b.rest / COMES) : 0
  p.clean = near(p.clean, b.cleans ? Math.max(0, part) : 0, 0.08, dt)
  p.sing = near(p.sing, b.sings ? Math.max(0, part) : 0, 0.08, dt)
  p.feel = near(p.feel, scared || b.flying ? 0.15 : p.clean > 0.3 ? 0.2 : calm ? 0.75 : 1, 0.15, dt)
  p.back = near(p.back, scared || b.flying || hopping ? 1 : 0, 0.12, dt)
  p.row = b.mode === 'row' ? b.row : -1
  p.stretch = 1 + (b.v > 1e-3 ? g.stretch : 0) * Math.sin(b.t * RIPPLE)
  return p
}
