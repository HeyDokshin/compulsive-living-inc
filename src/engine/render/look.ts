/**
 * The config's look, handed to those who draw: the island's mesh settings, the uniforms of the
 * ground, the water and the weather, how characters are built, the bounced light's settings.
 */
import type { Color, MeshStandardMaterial } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { ModelLibrary } from '../models/ModelLibrary'
import type { LandParams } from '../world/land/landMesher'
import type { EntityRenderer } from './EntityRenderer'
import type { GiSettings } from './gi/IrradianceVolume'
import { microWidth } from './microBevel'
import { styleUniforms } from './style'
import { weatherUniforms } from './surfaceWeather'
import { terrainUniforms, waterUniforms } from './terrainMaterial'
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
        lip: tr.edgeBend,
        lipWidth: tr.edgeWidth,
        rim: tr.edgeLight,
        lean: tr.bankLean,
        foot: tr.bankFoot,
        turf: tr.turf,
        turfMax: tr.turfMax,
        shoreDrop: tr.shoreDrop,
        shoreLean: tr.shoreLean,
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
export function applyTerrainLook(render: Render): void {
  const tr = render.terrain
  terrainUniforms.uDetailStrength.value = tr.detail
  terrainUniforms.uDetailScale.value = tr.detailScale
  terrainUniforms.uDetailFine.value = tr.detailFine
  terrainUniforms.uDetailFineScale.value = tr.detailFineScale
  terrainUniforms.uDetailSharp.value = tr.detailSharp
  terrainUniforms.uDetailContrast.value = tr.detailContrast
  terrainUniforms.uDetailBump.value = tr.detailBump
  terrainUniforms.uEdgeHeight.value = tr.edgeHeight
  terrainUniforms.uMacro.value = tr.macro
  terrainUniforms.uEdgeRagged.value = tr.edgeRagged
  terrainUniforms.uLip.value = tr.lip
  terrainUniforms.uUnderLip.value = tr.underLip
  terrainUniforms.uStrata.value = tr.strata
  terrainUniforms.uPebbles.value = tr.pebbles
  terrainUniforms.uBankLean.value = tr.bankLean
  terrainUniforms.uSnowDepth.value = tr.snowDepth
  terrainUniforms.uSnowEdge.value = tr.snowEdge
  terrainUniforms.uSnowRimShadow.value = tr.snowRimShadow
  terrainUniforms.uSnowGlint.value = tr.snowGlint
  terrainUniforms.uPuddles.value = tr.puddles
  terrainUniforms.uSoaked.value = tr.soaked
  terrainUniforms.uSnowBreak.value = tr.snowBreak
  terrainUniforms.uSnowRelief.value = tr.snowRelief
  weatherUniforms.uThingWet.value = tr.thingWet
  weatherUniforms.uWetSheen.value = tr.wetSheen
  weatherUniforms.uThingSnow.value = tr.thingSnow
  weatherUniforms.uWeatherDetail.value = render.weatherDetail
  styleUniforms.uGust.value = gustWave(render.wind.gustLength, render.wind.gustSpeed, render.wind.gustDepth)
  terrainUniforms.uFrostWhite.value = tr.frost
  terrainUniforms.uVarietyScale.value = tr.varietyScale
  terrainUniforms.uVarietyTint.value = tr.varietyTint
  terrainUniforms.uVarietySoft.value = tr.varietySoft
}

/** The water's colours, waves and foam. */
export function applyWaterLook(wa: Render['water'], material: MeshStandardMaterial, tmp: Color): void {
  const lin = (hex: string, out: [number, number, number]) => {
    const c = tmp.set(hex)
    out[0] = c.r
    out[1] = c.g
    out[2] = c.b
  }
  lin(wa.shallow, terrainUniforms.uWaterShallow.value)
  lin(wa.deep, terrainUniforms.uWaterDeep.value)
  lin(wa.foamColor, waterUniforms.uFoamColor.value)
  waterUniforms.uRefractionStrength.value = wa.refractionStrength
  waterUniforms.uClarity.value = wa.clarity
  waterUniforms.uShallowAlpha.value = wa.shallowAlpha
  waterUniforms.uDeepAlpha.value = wa.deepAlpha
  waterUniforms.uFoam.value = wa.foam
  waterUniforms.uFoamWidth.value = wa.foamWidth
  waterUniforms.uGlints.value = wa.glints
  waterUniforms.uWaveScale.value = wa.waveScale
  waterUniforms.uWaveStrength.value = wa.waveStrength
  waterUniforms.uPondCalm.value = wa.pondCalm
  waterUniforms.uRiverCalm.value = wa.riverCalm
  waterUniforms.uFlowSpeed.value = wa.flowSpeed
  waterUniforms.uFlow.value = wa.flow
  terrainUniforms.uCaustics.value = wa.caustics
  terrainUniforms.uCausticScale.value = wa.causticScale
  terrainUniforms.uCausticFade.value = wa.causticFade
  terrainUniforms.uWetDark.value = wa.wetDark
  terrainUniforms.uBedTint.value = wa.bedTint
  material.roughness = wa.roughness
  material.envMapIntensity = wa.reflectionStrength
}

/** How characters and models are built and move. The key changes when every view has to be built again. */
export function applyCharacterLook(library: ModelLibrary, entities: EntityRenderer, render: Render): string {
  const look = render.characters
  const lookKey = JSON.stringify([look.round, look.fur, look.faces, look.fabric, look.maxShells, look.light, render.models])
  Object.assign(library.look, look)
  library.skinned.light = look.light
  library.skinned.blending.blend = look.blend
  library.skinned.blending.gait = look.gait
  library.skinned.blending.idleRate = look.idleRate
  library.skinned.blending.breath = look.breath
  library.skinned.blending.breathEvery = look.breathEvery
  library.skinned.blending.lean = look.lean
  library.skinned.blending.glance = look.glance
  library.skinned.blending.sway = look.sway
  entities.turnTime = look.turn
  entities.lodTransition = render.lodTransition
  entities.lodDistance = render.lodDistance
  weatherUniforms.uWetSpecularAA.value = render.wetSpecularAA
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
  }
}

/** The bounced light's settings from the config. */
export function applyGiConfig(gs: GiSettings, gi: EngineConfig['fx']['gi'], tmp: Color): void {
  gs.enabled = gi.enabled
  gs.sky = gi.sky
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
}
