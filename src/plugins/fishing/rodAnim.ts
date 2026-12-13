/**
 * Fishing rod, line, and bobber presentation state machine (HEY-118 / HEY-99).
 *
 * Strictly animation-only: driven from the authoritative fishing state (`hasCast`, `hasFish`, `biting`)
 * so visuals never imply an action that did not occur and always reset cleanly on cancel/fail/catch.
 */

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
}

export const CAST_DURATION = 0.28
export const REEL_DURATION = 0.24

export const freshRodAnim = (): RodAnimState => ({
  phase: 'idle',
  phaseT: 0,
  castProgress: 0,
  lineTension: 0,
  rodPitch: 0,
})

export function startCastAnim(anim: RodAnimState): void {
  anim.phase = 'casting'
  anim.phaseT = 0
  anim.castProgress = 0
  anim.lineTension = 0.65
  anim.rodPitch = -0.35
}

export function startReelAnim(anim: RodAnimState): void {
  anim.phase = 'reeling'
  anim.phaseT = 0
  anim.lineTension = 1
  anim.rodPitch = 0.45
}

export function resetRodAnim(anim: RodAnimState): void {
  anim.phase = 'idle'
  anim.phaseT = 0
  anim.castProgress = 0
  anim.lineTension = 0
  anim.rodPitch = 0
}

/**
 * Synchronize presentation animation with authoritative fishing gameplay state.
 */
export function updateRodAnim(anim: RodAnimState, auth: { hasCast: boolean; hasFish: boolean; biting: boolean; dip: number }, dt: number): void {
  anim.phaseT += dt
  if (!auth.hasCast) {
    if (anim.phase === 'reeling' && anim.phaseT < REEL_DURATION) {
      const k = 1 - anim.phaseT / REEL_DURATION
      anim.rodPitch = 0.45 * k
      anim.lineTension = k
      return
    }
    resetRodAnim(anim)
    return
  }

  if (anim.phase === 'casting') {
    anim.castProgress = Math.min(1, anim.phaseT / CAST_DURATION)
    anim.rodPitch = -0.35 * (1 - anim.castProgress) + 0.12 * Math.sin(anim.castProgress * Math.PI)
    anim.lineTension = 0.65 - 0.4 * anim.castProgress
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

  if (anim.phase === 'biting') {
    anim.lineTension = 0.9 + 0.1 * Math.sin(anim.phaseT * 28)
    anim.rodPitch = 0.28 + 0.08 * Math.sin(anim.phaseT * 22)
  } else if (anim.phase === 'nibbling') {
    anim.lineTension = 0.35 + auth.dip * 0.55
    anim.rodPitch = 0.08 + auth.dip * 0.14
  } else {
    anim.lineTension = 0.2
    anim.rodPitch = 0.04 * Math.sin(anim.phaseT * 1.8)
  }
}

/**
 * Compute bobber world position along a parabolic cast arc from `rodTip` to `waterPos`.
 */
export function bobberArcPosition(
  rodTip: { x: number; y: number; z: number },
  waterPos: { x: number; y: number; z: number },
  progress: number,
  bobOffsetY: number,
): { x: number; y: number; z: number } {
  const t = Math.max(0, Math.min(1, progress))
  const arcH = 4 * t * (1 - t) * 0.85
  return {
    x: rodTip.x + (waterPos.x - rodTip.x) * t,
    y: rodTip.y + (waterPos.y - rodTip.y) * t + arcH + (t >= 1 ? bobOffsetY : 0),
    z: rodTip.z + (waterPos.z - rodTip.z) * t,
  }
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
): void {
  const clampedTension = Math.max(0, Math.min(1, tension))
  const sag = (1 - clampedTension) * 0.42
  const vibrate = clampedTension > 0.75 ? Math.sin(time * 42) * 0.025 * clampedTension : 0
  for (let i = 0; i <= segments; i++) {
    const u = i / segments
    const arch = 4 * u * (1 - u)
    const idx = i * 3
    out[idx] = start.x + (end.x - start.x) * u
    out[idx + 1] = start.y + (end.y - start.y) * u - arch * sag + arch * vibrate
    out[idx + 2] = start.z + (end.z - start.z) * u
  }
}
