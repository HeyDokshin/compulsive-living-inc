/** The sky's part of a frame: the clouds' shadows drift with the wind; over the island and the islets stand the sky, the clouds, the sun, the moon and the stars. */
import type { SceneUniforms } from './SceneUniforms'
import { Color, Vector3, type Scene, type WebGLRenderer } from 'three'
import type { EngineConfig } from '../engineConfig'
import { CLOUD_PERIOD } from './cloudField'
import { CloudLayer } from './CloudLayer'
import { nightShare } from './dayCycle'
import { aimHorizon, type DrawnHorizon } from './horizon'
import type { IsoCamera } from './IsoCamera'
import type { SceneLighting } from './SceneLighting'
import { bodyHeight, towards, wayAcross } from './skyBodies'
import { RoomBackdrop } from './RoomBackdrop'
import { createSkyUniforms, SkyDome } from './SkyDome'

/** Who draws the sky (the renderer itself). */
export interface SkyView {
  renderer: WebGLRenderer
  /** With how many pixels the scene is drawn. */
  resolution: { readonly drawn: { readonly width: number; readonly height: number } }
  iso: IsoCamera
  scene: Scene
  lighting: SceneLighting
  /** The height the clouds are counted from, and how much of the sky they cover (0…1). */
  cloudGround: number
  cloudCover: number
  /** How overcast it is (0…1): the sun does not play on the water. */
  overcast: number
  /** How misty it is (0…1). */
  mist: number
  /** Y of the sea's surface. */
  sea: (() => number) | null
}

/** Steps of the light `layers` clouds. */
const LAYERS = 4
const RAD = Math.PI / 180

const ramp = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export class IslandSky {
  /** The moon's age now, as a share of its month (0 new, ½ full), from the game. */
  moon: () => number = () => 0.5
  private readonly shared = createSkyUniforms()
  private readonly dome: SkyDome
  /** What stands behind a closed room instead of the sky. */
  readonly backdrop: RoomBackdrop
  private readonly horizon: DrawnHorizon = { slope: 0, angle: 0, row: 0 }
  private layer?: CloudLayer
  /** What the quads are drawn by, if not by GLSL (`render.nodes.sky`). */
  private nodes: SceneLighting['nodes']['sky'] = null
  private readonly light = new Color()
  private readonly tint = new Color()

  constructor(
    private uniforms: SceneUniforms,
    scene: Scene,
  ) {
    this.dome = new SkyDome(this.shared, uniforms.style.uTime, scene)
    this.backdrop = new RoomBackdrop(scene)
  }

  /** Are clouds in the last picture? */
  clouded = false

  /** The config changed. Clouds are drawn into half-float pictures: only with the HDR picture. */
  configure(sky: EngineConfig['fx']['sky'], hdr: boolean): void {
    if (hdr && sky.enabled && sky.cloudMode !== 'off') this.layer ??= new CloudLayer(this.uniforms, this.shared)
    else {
      this.layer?.dispose()
      this.layer = undefined
    }
  }

  /** Move the clouds on. `dark`: how dark their shadows are (0 in a room). */
  drift(dt: number, dark: number): void {
    const at = this.uniforms.gi.uCloudAt.value
    const drift = dt * this.uniforms.style.uWind.value
    at.set(at.x + drift, at.y + drift * 0.35)
    if (this.layer) {
      // (it repeats)
      at.x %= CLOUD_PERIOD
      at.y %= CLOUD_PERIOD
    }
    this.uniforms.gi.uClouds.value = dark
  }

  /** Before the picture: aim the sky and draw its clouds (`show`: outdoors, under a plain sky colour), or hide it: a room has its backdrop. */
  draw(show: boolean, view: SkyView, cfg: EngineConfig): void {
    const nodes = view.lighting.nodes.sky
    if (this.nodes !== nodes) this.drawBy(nodes)
    const background = view.scene.background
    this.dome.visible = this.clouded = false
    this.backdrop.visible = !show
    if (!show || !(background instanceof Color)) return this.layer?.hide()
    const { style } = this.uniforms
    const { camera } = view.iso
    const sky = cfg.fx.sky
    const u = this.shared
    camera.updateMatrixWorld()
    const forward = style.uCurveDir.value
    const curve = style.uCurve.value
    const crest = style.uCurveCenter.value
    const { row, angle } = aimHorizon(this.horizon, camera, crest, forward, view.sea?.() ?? view.cloudGround, curve)
    u.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
    u.eye.value.copy(camera.position)
    u.forwardXZ.value.copy(forward)
    u.horizonAngle.value = angle
    u.gradient.value = sky.gradient
    u.soft.value = sky.cloudHaze
    this.colours(background, view, sky)
    this.shine(view, cfg)
    if (this.layer) {
      const steps = sky.cloudMode === 'layers' ? LAYERS : sky.cloudSteps
      this.layer.draw(
        view.renderer,
        view.resolution.drawn,
        view.lighting.sunDir,
        view.cloudGround + sky.cloudAltitude,
        view.cloudCover,
        steps,
        row,
        crest,
        curve,
      )
      this.dome.uniforms.clouds.value = this.layer.picture
    }
    this.dome.uniforms.cloudy.value = this.layer ? 1 : 0
    this.dome.uniforms.fog.value = view.mist
    if (row >= 1) return
    this.dome.visible = true
    this.clouded = !!this.layer
    this.bodies(view, cfg)
  }

  private drawBy(nodes: SceneLighting['nodes']['sky']): void {
    this.nodes = nodes
    this.dome.drawBy(nodes && nodes.skyNodes)
    this.backdrop.drawBy(nodes && nodes.backdropNodes)
  }

  /** After the picture: the sky stands in no other one of the scene (a room's mirrors take theirs before the next `draw`). */
  rest(): void {
    this.dome.visible = this.backdrop.visible = false
  }

  /** The sky's own colours: blue high up on a clear day, one grey under a closed sky; and what the sea turns into where it ends. */
  private colours(background: Color, view: SkyView, sky: EngineConfig['fx']['sky']): void {
    const u = this.shared
    const { ambient, sun } = view.lighting
    const daylight = Math.min(1, background.r + background.g)
    const closed = ramp(0.7, 1, view.cloudCover)
    // (over the sea a closed sky is lighter than overhead, but no longer bright; mist keeps its own light)
    u.horizon.value.copy(background).multiplyScalar(1 - closed * (1 - view.mist) * sky.closedEdge)
    const high = u.zenith.value.copy(ambient.color).multiplyScalar(0.18 + 0.82 * daylight)
    high.r *= 0.29
    high.g *= 0.56
    high.b *= 0.92
    const grey = sky.closedSky
    high.r += (background.r * grey - high.r) * closed
    high.g += (background.g * grey - high.g) * closed
    high.b += (background.b * grey - high.b) * closed
    u.lightTint.value.copy(sun.color).multiplyScalar(daylight)
    u.gloom.value = view.lighting.gloom
    u.horizon.value.toArray(this.uniforms.water.uSkyEdge.value)
    // (lit as a level matte thing is)
    const { uWaterDeep } = this.uniforms.terrain
    this.light.copy(sun.color).multiplyScalar(sun.intensity * Math.max(0, view.lighting.sunDir.y))
    this.light.add(this.tint.copy(ambient.color).multiplyScalar(ambient.intensity)).multiplyScalar(1 / Math.PI)
    this.dome.uniforms.under.value.fromArray(uWaterDeep.value).multiply(this.light)
  }

  /** The sun plays on the water less in gloom, and by night only the moon does. */
  private shine(view: SkyView, cfg: EngineConfig): void {
    const night = nightShare(cfg.light.time)
    const full = night > 0 ? 0.5 - 0.5 * Math.cos(this.moon() * 2 * Math.PI) : 0
    this.uniforms.water.uPlay.value = (1 - view.overcast) * (1 - night + night * full * cfg.render.water.moonGlints)
  }

  private bodies(view: SkyView, cfg: EngineConfig): void {
    const sky = cfg.fx.sky
    const hour = cfg.light.time
    const u = this.dome.uniforms
    // (without a layer of clouds it is the cover itself that hides them)
    const clear = this.layer ? 1 - ramp(0.8, 1, view.cloudCover) : 1 - ramp(0.3, 0.9, view.cloudCover)
    const night = nightShare(hour)
    u.sunColor.value.copy(view.lighting.sun.color).multiplyScalar(clear)
    u.moonColor.value.copy(view.lighting.sun.color).multiplyScalar(clear * night)
    this.place(u.sunAt.value, sky.sunHigh, sky.sunSize * (1 - night), wayAcross(hour, false), 1, cfg)
    this.place(u.moonAt.value, sky.moonHigh, sky.moonSize * (night > 0 ? 1 : 0), wayAcross(hour, true), -1, cfg)
    if (night > 0) u.moonAge.value = this.moon()
    u.stars.value = this.uniforms.terrain.uStars.value * sky.stars * clear
    u.starSize.value = sky.starSize * RAD
    const camera = view.iso.camera
    u.pixel.value = (2 * Math.tan((camera.fov * RAD) / 2)) / Math.max(1, view.resolution.drawn.height)
  }

  private readonly to = new Vector3()
  /** Put a body where it is on its way (0 … 1); the moon goes back the way the sun came (`turn` −1), as the light does. */
  private place(at: SkyDome['uniforms']['sunAt']['value'], high: number, size: number, way: number, turn: 1 | -1, cfg: EngineConfig): void {
    const radius = size * RAD
    const height = bodyHeight(way, high)
    const azimuth = cfg.light.sunAzimuth + turn * (way - 0.5) * cfg.fx.sky.bodyArc
    const seen = radius > 0 && height > -8 * radius && towards(this.to, azimuth, height, this.horizon.angle, this.shared.forwardXZ.value)
    at.set(this.to.x, this.to.y, this.to.z, seen ? radius : 0)
  }

  dispose(): void {
    this.layer?.dispose()
    this.dome.dispose()
    this.backdrop.dispose()
  }
}
