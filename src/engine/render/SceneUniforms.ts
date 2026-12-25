import { createDetailUniforms } from './AtlasDetail'
import { createFurUniforms, createPlushUniforms } from './characterMaterial'
import { createCloudUniforms } from './cloudField'
import { createFabricUniforms } from './fabric'
import { createGiUniforms } from './gi/giShader'
import { createGlowUniforms } from './glow'
import { createFieldsUniforms } from './ground/fields'
import { createNoiseUniforms } from './ground/noise'
import { createPuddleUniforms } from './puddles'
import { createSnowUniforms } from './snowCover'
import { createPrintUniforms } from './SnowPrints'
import { createStyleUniforms } from './style'
import { createWeatherUniforms } from './surfaceWeather'
import { createTerrainUniforms, createWaterUniforms } from './terrainMaterial'
import { createWaterFieldUniforms } from './waterField'
import { createWaterLightUniforms } from './waterLight'
import { createWaveMapUniforms, createWaveUniforms } from './LocalWaterWaves'
import { createWaterOpticsUniforms } from './WaterOptics'
import { createProbeUniforms } from './RoomReflections'

/**
 * Everything the materials of one picture share: the season, the weather, the light, the look. A material takes
 * the uniform objects from here when it is compiled, so writing a `.value` changes every material made from the
 * same set — and none made from another. The game has one set (`Renderer.uniforms`, the model library makes its materials from the same); a second renderer (a preview,
 * a test) makes its own and the two do not see each other.
 */
export interface SceneUniforms {
  style: ReturnType<typeof createStyleUniforms>
  terrain: ReturnType<typeof createTerrainUniforms>
  water: ReturnType<typeof createWaterUniforms>
  waterLight: ReturnType<typeof createWaterLightUniforms>
  waterField: ReturnType<typeof createWaterFieldUniforms>
  waterOptics: ReturnType<typeof createWaterOpticsUniforms>
  wave: ReturnType<typeof createWaveUniforms>
  waveMap: ReturnType<typeof createWaveMapUniforms>
  weather: ReturnType<typeof createWeatherUniforms>
  snow: ReturnType<typeof createSnowUniforms>
  prints: ReturnType<typeof createPrintUniforms>
  fields: ReturnType<typeof createFieldsUniforms>
  puddle: ReturnType<typeof createPuddleUniforms>
  glow: ReturnType<typeof createGlowUniforms>
  cloud: ReturnType<typeof createCloudUniforms>
  gi: ReturnType<typeof createGiUniforms>
  detail: ReturnType<typeof createDetailUniforms>
  noise: ReturnType<typeof createNoiseUniforms>
  fur: ReturnType<typeof createFurUniforms>
  plush: ReturnType<typeof createPlushUniforms>
  fabric: ReturnType<typeof createFabricUniforms>
  /** What shiny things mirror of the room they are in. */
  probe: ReturnType<typeof createProbeUniforms>
}

export function createSceneUniforms(): SceneUniforms {
  // those that lend their objects to others come first: one write then reaches every reader
  const cloud = createCloudUniforms()
  const fields = createFieldsUniforms()
  const snow = createSnowUniforms()
  const puddle = createPuddleUniforms()
  const waterLight = createWaterLightUniforms()
  const waterField = createWaterFieldUniforms()
  const weather = createWeatherUniforms()
  const waterOptics = createWaterOpticsUniforms()
  return {
    style: createStyleUniforms(),
    terrain: createTerrainUniforms({ snow, fields, puddle, waterLight, weather, waterOptics }),
    water: createWaterUniforms({ waterField }),
    waterLight,
    waterField,
    waterOptics,
    wave: createWaveUniforms(),
    waveMap: createWaveMapUniforms(),
    weather,
    snow,
    prints: createPrintUniforms(),
    fields,
    puddle,
    glow: createGlowUniforms(),
    cloud,
    gi: createGiUniforms(cloud),
    detail: createDetailUniforms(),
    noise: createNoiseUniforms(),
    fur: createFurUniforms(),
    plush: createPlushUniforms(),
    fabric: createFabricUniforms(),
    probe: createProbeUniforms(),
  }
}
