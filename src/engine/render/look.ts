/**
 * The config's look, handed to those who draw: the island's mesh settings, the uniforms of the
 * ground, the water and the weather, how characters are built, the bounced light's settings.
 */
import type { SceneUniforms } from './SceneUniforms'
import type { Color, MeshStandardMaterial } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { ModelLibrary } from '../models/ModelLibrary'
import { bankLean } from '../world/land/bank'
import type { LandParams } from '../world/land/landMesher'
import type { EntityRenderer } from './EntityRenderer'
import type { GiSettings } from './gi/IrradianceVolume'
import { microWidth } from './microBevel'
import { gustWave } from './wind'

type Render = EngineConfig['render']

/** A room's floor: crisp and level, its outline as straight as its walls. */
export function roomLand(m: { subdiv: number; ao: number }): LandParams {
  return { subdiv: m.subdiv, lip: 0.02, lipWidth: 0.2, lean: 0, foot: 0, turf: 0, turfMax: 0, shoreDrop: 0, shoreLean: 0, ao: m.ao }
}

/** The rounded island's shape (null: plain blocks). */
export function landParams(tr: Render['terrain']): LandParams | null {
  return tr.style === 'round'
    ? {
        subdiv: tr.subdiv,
        ...bankLean(tr),
        lipWidth: tr.edgeWidth,
        rim: tr.edgeLight,
        tufts: tr.tufts,
        shoreDrop: tr.shoreDrop,
        shoreWarp: tr.shoreWarp,
        swell: tr.swell,
        swellScale: tr.swellScale,
        ao: tr.ao,
        edgeWarp: tr.edgeWarp,
        edgeScale: tr.edgeScale,
      }
    : null
}

/** What the island's meshes are made by; `key` changes when they have to be made again. */
export function islandMeshLook(render: Render, curvature: number, seed: number, tmp: Color) {
  const ao = render.ao
  const curve: [number, number, number, number] = [1 - ao * 0.75, 1 - ao * 0.5, 1 - ao * 0.25, 1]
  const t = render.tint
  const toMul = (hex: string): [number, number, number] => {
    const c = tmp.set(hex).convertLinearToSRGB()
    return [c.r, c.g, c.b]
  }
  const tint = { seed, scale: t.scale, strength: t.strength, a: toMul(t.sunny), b: toMul(t.shady) }
  const maxMerge = curvature > 0 ? 1 : Infinity
  const tr = render.terrain
  const round = landParams(tr)
  const key = JSON.stringify([curve, tint, maxMerge, round, tr.hills, tr.hillScale, tr.hillCoverage])
  return { curve, tint, maxMerge, round, key }
}

/** The ground's and the weather's uniforms. */
export function applyTerrainLook(uniforms: SceneUniforms, render: Render, tmp: Color): void {
  const tr = render.terrain
  uniforms.terrain.uDetailStrength.value = tr.detail
  uniforms.terrain.uDetailScale.value = tr.detailScale
  uniforms.terrain.uDetailFine.value = tr.detailFine
  uniforms.terrain.uDetailFineScale.value = tr.detailFineScale
  uniforms.terrain.uDetailSharp.value = tr.detailSharp
  uniforms.terrain.uDetailContrast.value = tr.detailContrast
  uniforms.terrain.uDetailBump.value = tr.detailBump
  uniforms.terrain.uEdgeHeight.value = tr.edgeHeight
  uniforms.terrain.uMacro.value = tr.macro
  uniforms.terrain.uEdgeRagged.value = tr.edgeRagged
  uniforms.terrain.uLip.value = tr.lip
  uniforms.terrain.uUnderLip.value = tr.underLip
  uniforms.terrain.uStrata.value = tr.strata
  uniforms.terrain.uPaving.value.set(tr.pavingBevel, tr.pavingBevelTilt, tr.pavingShade, tr.pavingShadeWidth)
  uniforms.terrain.uBankLean.value = tr.bankLean
  uniforms.terrain.uSnowDepth.value = tr.snowDepth
  uniforms.terrain.uSnowEdge.value = tr.snowEdge
  uniforms.terrain.uSnowRimShadow.value = tr.snowRimShadow
  uniforms.terrain.uSnowGlint.value = tr.snowGlint
  uniforms.terrain.uPuddles.value = tr.puddles
  uniforms.terrain.uSoaked.value = tr.soaked
  uniforms.terrain.uSnowBreak.value = tr.snowBreak
  uniforms.terrain.uSnowRelief.value = tr.snowRelief
  tmp.set(tr.snowColor).multiplyScalar(tr.snowBright).toArray(uniforms.terrain.uSnowColor.value)
  uniforms.terrain.uSnowNeutral.value = tr.snowNeutral
  uniforms.terrain.uSnowLip.value = [tr.snowLip, tr.snowLipHigh]
  uniforms.terrain.uSnowCap.value = [tr.snowCap, tr.snowCapMore]
  uniforms.weather.uThingWet.value = tr.thingWet
  uniforms.weather.uWetSheen.value = tr.wetSheen
  uniforms.weather.uThingSnow.value = tr.thingSnow
  uniforms.weather.uSnowBack.value = tr.thingSnowBack
  uniforms.weather.uWeatherDetail.value = render.weatherDetail
  uniforms.style.uGust.value = gustWave(render.wind.gustLength, render.wind.gustSpeed, render.wind.gustDepth)
  uniforms.terrain.uFrostWhite.value = tr.frost
  uniforms.terrain.uVarietyScale.value = tr.varietyScale
  uniforms.terrain.uVarietyTint.value = tr.varietyTint
  uniforms.terrain.uVarietySoft.value = tr.varietySoft
}

/** The water's colours, waves and foam. */
export function applyWaterLook(uniforms: SceneUniforms, wa: Render['water'], material: MeshStandardMaterial, tmp: Color): void {
  const lin = (hex: string, out: [number, number, number]) => {
    const c = tmp.set(hex)
    out[0] = c.r
    out[1] = c.g
    out[2] = c.b
  }
  lin(wa.shallow, uniforms.terrain.uWaterShallow.value)
  lin(wa.deep, uniforms.terrain.uWaterDeep.value)
  lin(wa.foamColor, uniforms.water.uFoamColor.value)
  uniforms.water.uRefractionStrength.value = wa.refractionStrength
  uniforms.water.uClarity.value = wa.clarity
  uniforms.water.uShallowAlpha.value = wa.shallowAlpha
  uniforms.water.uDeepAlpha.value = wa.deepAlpha
  uniforms.water.uFoam.value = wa.foam
  uniforms.water.uFoamWidth.value = wa.foamWidth
  uniforms.water.uEdgeFoam.value.set(wa.pondFoam, wa.riverFoam, wa.edgeFoamWidth)
  uniforms.water.uGlints.value = wa.glints
  uniforms.water.uSheen.value = wa.sheen
  uniforms.water.uSeaEnd.value.set(wa.horizonMix, wa.horizonSoft)
  uniforms.water.uRainRings.value = wa.rainRings
  uniforms.water.uWaveScale.value = wa.waveScale
  uniforms.water.uWaveStrength.value = wa.waveStrength
  uniforms.water.uPondCalm.value = wa.pondCalm
  uniforms.water.uRiverCalm.value = wa.riverCalm
  uniforms.water.uFlowSpeed.value = wa.flowSpeed
  uniforms.water.uFlow.value = wa.flow
  uniforms.terrain.uCaustics.value = wa.caustics
  uniforms.terrain.uCausticScale.value = wa.causticScale
  uniforms.terrain.uCausticFade.value = wa.causticFade
  uniforms.terrain.uWetDark.value = wa.wetDark
  uniforms.terrain.uWetRim.value.set(wa.wetRim, wa.wetRimDark)
  uniforms.terrain.uBedTint.value = wa.bedTint
  material.roughness = wa.roughness
  material.envMapIntensity = wa.reflectionStrength
}

/** How characters and models are built and move. The key changes when every view has to be built again. */
export function applyCharacterLook(uniforms: SceneUniforms, library: ModelLibrary, entities: EntityRenderer, render: Render): string {
  const look = render.characters
  const lookKey = JSON.stringify([look.round, look.fur, look.fabric, look.maxShells, look.light, look.build, render.models])
  Object.assign(library.look, look)
  library.skinned.light = look.light
  library.skinned.limits = look.build
  library.meshes.fine = render.vegetation.fine
  library.pictures.keep = library.skinned.keep = render.picturesKept
  Object.assign(library.pictures.sizes, look.pictures)
  entities.reach = render.modelReach
  library.skinned.blending.blend = look.blend
  library.skinned.blending.gait = look.gait
  library.skinned.blending.idleRate = look.idleRate
  library.skinned.blending.breath = look.breath
  library.skinned.blending.breathEvery = look.breathEvery
  library.skinned.blending.lean = look.lean
  library.skinned.blending.glance = look.glance
  library.skinned.blending.sway = look.sway
  library.skinned.blending.manner = look.manner
  library.skinned.blending.soft = look.soft
  library.skinned.blending.lively = look.lively
  entities.turnTime = look.turn
  entities.worn.share = look.worn
  entities.worn.pace = look.wornPace
  entities.feet.strength = look.footShade
  entities.feet.sunTakes = look.footShadeSun
  entities.feet.round = look.footShadeRound
  entities.lodTransition = render.lodTransition
  entities.lodDistance = render.lodDistance
  entities.lodPoints = render.lodPoints
  entities.batches.fading = render.lodTransition > 0
  entities.batches.leafShare = render.vegetation.leaves.share
  entities.leafTime = render.vegetation.leaves.time
  uniforms.weather.uWetSpecularAA.value = render.wetSpecularAA
  microWidth.value = render.models.microBevel
  library.microBevel = microWidth.value > 0
  library.surfaceDetail = render.models.surfaceDetail
  Object.assign(library.build, render.models)
  return lookKey
}

export function defaultGiSettings(): GiSettings {
  return {
    enabled: true,
    sky: 0.85,
    bent: 0,
    bentStep: 2,
    bounce: 0.9,
    bias: 0.6,
    sunStep: 4,
    fade: 2,
    boxColor: [0.5, 0.5, 0.5],
    cell: 2,
    rays: 32,
    reach: 16,
    above: 8,
    range: 1,
    lamps: { enabled: true, strength: 0.7, cell: 2, rays: 48, reach: 6, above: 8, fade: 1.2, step: 0.2, decay: 1, boxColor: [0.5, 0.5, 0.5] },
  }
}

/** The bounced light's settings from the config. */
export function applyGiConfig(gs: GiSettings, gi: EngineConfig['fx']['gi'], tmp: Color, lampDecay: number, floor: { value: number }): void {
  gs.enabled = gi.enabled
  gs.sky = gi.sky
  gs.bent = gi.bent
  gs.bentStep = gi.bentStep
  gs.bounce = gi.bounce
  gs.bias = gi.bias
  gs.sunStep = gi.sunStep
  gs.fade = gi.fade
  gs.cell = gi.cell
  gs.rays = gi.rays
  gs.reach = gi.reach
  gs.above = gi.above
  tmp.set(gi.boxColor)
  gs.boxColor = [tmp.r, tmp.g, tmp.b]
  const l = gs.lamps
  l.enabled = gi.enabled && gi.lamps.enabled
  l.strength = gi.lamps.strength
  l.cell = gi.cell
  l.rays = gi.lamps.rays
  l.reach = gi.lamps.reach
  l.above = gi.above
  l.fade = gi.lamps.fade
  l.step = gi.lamps.step
  l.decay = lampDecay
  l.boxColor = gs.boxColor
  floor.value = gi.lamps.floor
}
