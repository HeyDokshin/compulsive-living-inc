/** The light of the game's own day, and of a room in the evening, for page.ts: what SceneLighting.ts makes of the hour. */
import {
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LightProbe,
  PMREMGenerator,
  PointLight,
  type DirectionalLight,
  type HemisphereLight,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { sampleLight } from '../../../src/engine/render/dayCycle'
import { RoomReflections } from '../../../src/engine/render/RoomReflections'
import type { SceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { skyEquirect, skySH, type Rgb, type SkyLook } from '../../../src/engine/render/skyLight'
import { evening, type LampsBy } from './trees'

export type Hour = 'dawn' | 'noon' | 'night' | 'room'
const CLOCK = { dawn: 6.8, noon: 12, night: 22.5, room: 20 }

interface Lit {
  renderer: WebGLRenderer
  scene: Scene
  uniforms: SceneUniforms
  sun: DirectionalLight
  sky: HemisphereLight
  bulb: PointLight
}

export interface Light {
  /** The sky, as the water mirrors it. */
  mirror(): Texture
  /** The room is pictured for what is shiny in it; `again`, as a moment later. */
  picture(again?: boolean): void
}

export function lightAt(hour: Hour, lamps: LampsBy | undefined, { renderer, scene, uniforms, sun, sky, bulb }: Lit): Light {
  const { light, fx, style } = EngineConfigSchema.parse({})
  const st = sampleLight(light.keys, CLOCK[hour], light.sunAzimuth, light.maxElevation, undefined, light.minElevation, light.sunSweep)
  const indoors = hour === 'room'
  const rgb = ({ r, g, b }: { r: number; g: number; b: number }): Rgb => [r, g, b]
  const look: SkyLook = {
    zenith: rgb(st.sky),
    horizon: rgb(st.sky.clone().lerp(st.background, indoors ? 0 : fx.sky.horizonMix)),
    ground: rgb(st.ground),
    sun: rgb(st.sun),
    sunDir: st.dir,
    intensity: st.ambient * fx.sky.intensity,
    horizonFalloff: fx.sky.horizonFalloff,
    glow: indoors ? 0 : fx.sky.glow,
    glowPower: fx.sky.glowPower,
  }
  sun.color.copy(st.sun)
  sun.intensity = st.sunIntensity * (indoors ? 1 : fx.sky.sun)
  sun.shadow.intensity = style.shadowStrength
  sun.position.set(...st.dir).multiplyScalar(26)
  sky.color.copy(st.sky)
  sky.groundColor.copy(st.ground)
  sky.intensity = 0
  const probe = new LightProbe()
  const sh = skySH(look)
  probe.sh.coefficients.forEach((c, i) => c.fromArray(sh, i * 3))
  scene.add(probe)
  evening(uniforms, lamps)
  uniforms.weather.uWeatherOn.value = indoors ? 0 : 1
  // (by day no lamp is lit: `LampCells` leaves the grid empty)
  if (hour !== 'night') uniforms.weather.uLampCount.value = uniforms.weather.uLampGridCount.value = uniforms.weather.uLampGrid.value.w = 0
  uniforms.gi.uGILampsOn.value = hour === 'night' || indoors ? 1 : 0
  if (!indoors) {
    return {
      picture: () => {},
      mirror: () => {
        const [w, h] = [64, 32]
        const px = Uint16Array.from(skyEquirect(look, w, h, new Float32Array(w * h * 4)), (v, i) => DataUtils.toHalfFloat(i % 4 === 3 ? 1 : v * look.intensity))
        const picture = new DataTexture(px, w, h)
        picture.type = HalfFloatType
        picture.mapping = EquirectangularReflectionMapping
        picture.needsUpdate = true
        return new PMREMGenerator(renderer).fromEquirectangular(picture).texture
      },
    }
  }
  uniforms.gi.uGIOn.value = uniforms.gi.uClouds.value = 0
  bulb.visible = true
  const far = new PointLight(0xffd9a0, 40, 12, 2)
  far.position.set(3.5, 2.5, 1)
  const dark = new PointLight(0xffffff, 0, 1, 2)
  scene.add(far, dark)
  const reflections = new RoomReflections(renderer, scene, uniforms.probe)
  reflections.room({ x0: -7, y0: 0, z0: -5, x1: 7, y1: 6, z1: 8 })
  reflections.clock.settled()
  const seen = { ...fx.reflections, enabled: true, diffuse: 0.4, strength: 0.6, mode: 'updated' as const }
  return {
    mirror: () => uniforms.probe.shown.picture!,
    picture: (again) => {
      if (again) far.color.set(0x60a0ff)
      reflections.update(again ? 60 : 0, seen, sky)
    },
  }
}
