/**
 * Fishing rod, line, and bobber presentation state machine (HEY-118 / HEY-99).
 *
 * Strictly animation-only: driven from the authoritative fishing state (`hasCast`, `hasFish`, `biting`)
 * so visuals never imply an action that did not occur and always reset cleanly on cancel/fail/catch.
 * The numbers come in as `RodTuning` (the fishing plugin's `rod` config), so this module stays pure.
 */
import { z } from '@sdk'

/** How the rod, line and bobber move (part of the fishing config). */
export const RodConfig = z
  .object({
    /** Seconds the cast flies and the reel-in springs back. */
    castSeconds: z.number().min(0.05).max(2).default(0.28).meta({ step: 0.01 }),
    reelSeconds: z.number().min(0.05).max(2).default(0.4).meta({ step: 0.01 }),
    /** Cast: rod pitch at the start (rad), the flick on top of it, line tension at the start and how much it slackens in flight. */
    castPitch: z.number().min(-1.5).max(1.5).default(-0.35).meta({ step: 0.01 }),
    castFlick: z.number().min(0).max(1).default(0.12).meta({ step: 0.01 }),
    castTension: z.number().min(0).max(1).default(0.65).meta({ step: 0.05 }),
    castSlack: z.number().min(0).max(1).default(0.4).meta({ step: 0.05 }),
    /** Rod pitch (rad) as the line is reeled in, and how high (blocks) the bobber swings on its way back to the rod. */
    reelPitch: z.number().min(-1.5).max(1.5).default(0.45).meta({ step: 0.01 }),
    reelLift: z.number().min(0).max(2).default(0.3).meta({ step: 0.05 }),
    /** Where the line starts when no rod is drawn in the hand: so far before the angler and so high (blocks), swinging and dropping with the pitch. */
    tipReach: z.number().min(0).max(3).default(0.85).meta({ step: 0.05 }),
    tipSwing: z.number().min(0).max(1).default(0.14).meta({ step: 0.01 }),
    tipHeight: z.number().min(0).max(4).default(1.75).meta({ step: 0.05 }),
    tipDrop: z.number().min(0).max(1).default(0.22).meta({ step: 0.01 }),
    /** On a bite: line tension and rod bend, each shaking by so much at so many rad/s. */
    biteTension: z.number().min(0).max(1).default(0.9).meta({ step: 0.05 }),
    biteTensionShake: z.number().min(0).max(1).default(0.1).meta({ step: 0.01 }),
    biteTensionSpeed: z.number().min(0).max(100).default(28).meta({ step: 1 }),
    bitePitch: z.number().min(-1.5).max(1.5).default(0.28).meta({ step: 0.01 }),
    bitePitchShake: z.number().min(0).max(1).default(0.08).meta({ step: 0.01 }),
    bitePitchSpeed: z.number().min(0).max(100).default(22).meta({ step: 1 }),
    /** On a nibble: line tension and rod bend, plus so much more for a full dip of the bobber. */
    nibbleTension: z.number().min(0).max(1).default(0.35).meta({ step: 0.05 }),
    nibbleTensionDip: z.number().min(0).max(1).default(0.55).meta({ step: 0.05 }),
    nibblePitch: z.number().min(-1.5).max(1.5).default(0.08).meta({ step: 0.01 }),
    nibblePitchDip: z.number().min(0).max(1).default(0.14).meta({ step: 0.01 }),
    /** Bobber floating: line tension, the rod's idle sway (rad) and its speed (rad/s). */
    floatTension: z.number().min(0).max(1).default(0.2).meta({ step: 0.05 }),
    floatSway: z.number().min(0).max(0.5).default(0.04).meta({ step: 0.01 }),
    floatSwaySpeed: z.number().min(0).max(20).default(1.8).meta({ step: 0.1 }),
    /** Height of the cast arc (blocks), the sag of a slack line, and the taut line's hum: above this tension, so fast (rad/s), so wide. */
    arcHeight: z.number().min(0).max(4).default(0.85).meta({ step: 0.05 }),
    lineSag: z.number().min(0).max(2).default(0.42).meta({ step: 0.01 }),
    humFrom: z.number().min(0).max(1).default(0.75).meta({ step: 0.05 }),
    humSpeed: z.number().min(0).max(100).default(42).meta({ step: 1 }),
    hum: z.number().min(0).max(0.2).default(0.025).meta({ step: 0.005 }),
  })
  .prefault({})
export type RodTuning = z.infer<typeof RodConfig>

export type RodPhase = 'idle' | 'casting' | 'floating' | 'nibbling' | 'biting' | 'reeling'

export interface RodAnimState {
  phase: RodPhase
  /** Elapsed seconds in the current phase. */
  phaseT: number
  /** 0 -> 1 cast flight progress (bobber arcs from rod tip to water). */
  castProgress: number
  /** 0 (relaxed catenary) -> 1 (taut vibrating line on bite/reel). */
  lineTension: number
  /** Visual rod pitch offset (radians) for cast flick, bite bend, and reel pull. */
  rodPitch: number
  /** Preserve the current pose when the player interrupts a cast. */
  fromPitch: number
  fromTension: number
}

const ease = (v: number) => {
  const t = Math.max(0, Math.min(1, v))
  return t * t * (3 - 2 * t)
}
export const freshRodAnim = (): RodAnimState => ({
  phase: 'idle',
  phaseT: 0,
  castProgress: 0,
  lineTension: 0,
  rodPitch: 0,
  fromPitch: 0,
  fromTension: 0,
})

export function startCastAnim(anim: RodAnimState, tune: RodTuning): void {
  anim.phase = 'casting'
  anim.phaseT = 0
  anim.castProgress = 0
  anim.lineTension = tune.castTension
  anim.rodPitch = 0
  anim.fromPitch = anim.fromTension = 0
}

export function startReelAnim(anim: RodAnimState, _tune: RodTuning): void {
  anim.phase = 'reeling'
  anim.phaseT = 0
  anim.fromPitch = anim.rodPitch
  anim.fromTension = anim.lineTension
}

export function resetRodAnim(anim: RodAnimState): void {
  anim.phase = 'idle'
  anim.phaseT = 0
  anim.castProgress = 0
  anim.lineTension = 0
  anim.rodPitch = 0
  anim.fromPitch = anim.fromTension = 0
}

/**
 * Synchronize presentation animation with authoritative fishing gameplay state.
 */
export function updateRodAnim(
  anim: RodAnimState,
  auth: { hasCast: boolean; hasFish: boolean; biting: boolean; dip: number },
  dt: number,
  tune: RodTuning,
): void {
  anim.phaseT += dt
  if (!auth.hasCast) {
    if (anim.phase === 'reeling' && anim.phaseT < tune.reelSeconds) {
      const u = anim.phaseT / tune.reelSeconds
      const pull = ease(u / 0.24)
      const relax = 1 - ease((u - 0.24) / 0.76)
      anim.rodPitch = (anim.fromPitch + (tune.reelPitch - anim.fromPitch) * pull) * relax
      anim.lineTension = (anim.fromTension + (1 - anim.fromTension) * pull) * (1 - ease((u - 0.72) / 0.28))
      return
    }
    resetRodAnim(anim)
    return
  }

  if (anim.phase === 'casting') {
    // Load the rod before release. Keep the bobber on the tip during the backswing.
    const u = Math.min(1, anim.phaseT / tune.castSeconds)
    anim.castProgress = Math.max(0, (u - 0.24) / 0.76)
    anim.rodPitch = tune.castPitch * (ease(u / 0.24) - ease((u - 0.24) / 0.32)) + tune.castFlick * (ease((u - 0.24) / 0.32) - ease((u - 0.56) / 0.44))
    anim.lineTension =
      tune.castTension - tune.castSlack * Math.sin(anim.castProgress * Math.PI) + (tune.floatTension - tune.castTension) * ease((u - 0.68) / 0.32)
    if (anim.castProgress >= 1) {
      anim.phase = auth.biting ? 'biting' : auth.hasFish ? 'nibbling' : 'floating'
      anim.phaseT = 0
    }
    return
  }

  const nextPhase: RodPhase = auth.biting ? 'biting' : auth.hasFish ? 'nibbling' : 'floating'
  if (anim.phase !== nextPhase) {
    anim.phase = nextPhase
    anim.phaseT = 0
  }
  anim.castProgress = 1

  let pitch: number, tension: number
  if (anim.phase === 'biting') {
    tension = tune.biteTension + tune.biteTensionShake * Math.sin(anim.phaseT * tune.biteTensionSpeed)
    pitch = tune.bitePitch + tune.bitePitchShake * Math.sin(anim.phaseT * tune.bitePitchSpeed)
  } else if (anim.phase === 'nibbling') {
    tension = tune.nibbleTension + auth.dip * tune.nibbleTensionDip
    pitch = tune.nibblePitch + auth.dip * tune.nibblePitchDip
  } else {
    tension = tune.floatTension
    pitch = tune.floatSway * Math.sin(anim.phaseT * tune.floatSwaySpeed)
  }
  const blend = -Math.expm1(-dt / (auth.biting ? 0.028 : 0.072))
  anim.rodPitch += (pitch - anim.rodPitch) * blend
  anim.lineTension += (Math.max(0, Math.min(1, tension)) - anim.lineTension) * blend
}

/** How far the reel-in has got, 0 to 1 (1 when nothing is being reeled). */
export const reelProgress = (anim: RodAnimState, tune: RodTuning): number => (anim.phase === 'reeling' ? Math.min(1, anim.phaseT / tune.reelSeconds) : 1)

/**
 * The bobber on its way back from the water (`from`) to the rod's tip as the line is reeled in: slow off the
 * water, quick to the hand, a little up in between. Writes into `out` (reused per frame) and returns it.
 */
export function reelBobberPosition(
  from: { x: number; y: number; z: number },
  rodTip: { x: number; y: number; z: number },
  progress: number,
  tune: RodTuning,
  out: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const t = Math.max(0, Math.min(1, progress))
  const k = t * t * (3 - 2 * t)
  out.x = from.x + (rodTip.x - from.x) * k
  out.y = from.y + (rodTip.y - from.y) * k + Math.sin(t * Math.PI) * tune.reelLift
  out.z = from.z + (rodTip.z - from.z) * k
  return out
}

/**
 * Compute bobber world position along a parabolic cast arc from `rodTip` to `waterPos`.
 * Writes into `out` (reused per frame) and returns it.
 */
export function bobberArcPosition(
  rodTip: { x: number; y: number; z: number },
  waterPos: { x: number; y: number; z: number },
  progress: number,
  bobOffsetY: number,
  tune: RodTuning,
  out: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
): { x: number; y: number; z: number } {
  const t = Math.max(0, Math.min(1, progress))
  const arcH = 4 * t * (1 - t) * tune.arcHeight
  out.x = rodTip.x + (waterPos.x - rodTip.x) * t
  out.y = rodTip.y + (waterPos.y - rodTip.y) * t + arcH + (t >= 1 ? bobOffsetY : 0)
  out.z = rodTip.z + (waterPos.z - rodTip.z) * t
  return out
}

/**
 * Write a curved catenary/taut fishing line into a preallocated `Float32Array` of length `(segments + 1) * 3`.
 * Zero heap allocations per frame.
 */
export function writeFishingLine(
  out: Float32Array,
  segments: number,
  start: { x: number; y: number; z: number },
  end: { x: number; y: number; z: number },
  tension: number,
  time: number,
  tune: RodTuning,
): void {
  const clampedTension = Math.max(0, Math.min(1, tension))
  const span = Math.hypot(end.x - start.x, end.z - start.z)
  const sag = (1 - clampedTension) * Math.min(tune.lineSag, span * 0.16)
  const vibrate = clampedTension > tune.humFrom ? Math.sin(time * tune.humSpeed) * tune.hum * clampedTension : 0
  for (let i = 0; i <= segments; i++) {
    const u = i / segments
    const arch = 4 * u * (1 - u)
    const idx = i * 3
    out[idx] = start.x + (end.x - start.x) * u
    out[idx + 1] = start.y + (end.y - start.y) * u - arch * sag + arch * vibrate
    out[idx + 2] = start.z + (end.z - start.z) * u
  }
}
