import { REHEARSED } from './Rehearsal'
import type { SceneUniforms } from './SceneUniforms'
import {
  BasicShadowMap,
  Color,
  DataTexture,
  DataUtils,
  DirectionalLight,
  EquirectangularReflectionMapping,
  HalfFloatType,
  HemisphereLight,
  LightProbe,
  LinearFilter,
  MathUtils,
  NoToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  PointLight,
  RGBAFormat,
  ShaderChunk,
  Vector3,
  type Mesh,
  type MeshStandardMaterial,
  type Quaternion,
  type Scene,
  type WebGLCubeRenderTarget,
  type WebGLRenderer,
} from 'three'
import type { EngineConfig } from '../engineConfig'
import { createLightState, nightShare, sampleLight, type LightState } from './dayCycle'
import { sunShare } from './footShade'
import { gloomLights, lightsOn } from './glow'
import { puddleSky } from './puddles'
import { RoomReflections } from './RoomReflections'
import { HdrFX } from './HdrFX'
import { LampCells } from './lampCells'
import { LAMP_STRIDE, LampList } from './lamps'
import type { LampBounce } from './gi/LampBounce'
import { NodeMaterials } from './nodeMaterials'
import { penumbraScale, withPcss } from './pcss'
import { skyEquirect, skySH, type SkyLook } from './skyLight'
import { drawsShadows } from './shownIn'
import { MAX_LAMPS } from './surfaceWeather'
import { shadowHalf, type CullView } from './ViewCull'

/** Soft shadows (PCSS) live in the plain shadow branch: patched in once when SceneLighting initializes. */
function ensurePcssChunk(): boolean {
  if (ShaderChunk.shadowmap_pars_fragment.includes('pcssBlockers')) return true
  const patched = withPcss(ShaderChunk.shadowmap_pars_fragment)
  if (!patched) return false
  ShaderChunk.shadowmap_pars_fragment = patched
  return true
}

const SH_EPS = 1e-4

export interface LightingUpdateContext {
  dt: number
  cull: CullView
  target: Vector3
  cameraQuat: Quaternion
  pipeline: 'none' | 'classic' | 'hdr'
  hdr: HdrFX | null
  waterMaterial: MeshStandardMaterial
}

/**
 * Owns direct, sky, lamp, and water-reflection lighting for the active space (`Scene`), keeping
 * `Renderer` decoupled from time-of-day curves, SH probe baking, PMREM caching, and bulb shadow maps.
 */
export class SceneLighting {
  readonly sun = new DirectionalLight()
  private skyColor: [number, number, number] = [0, 0, 0]
  readonly ambient = new HemisphereLight()
  /** Light from the whole sky (HDR picture; the hemisphere light stands in otherwise). */
  readonly probe = new LightProbe()
  /** The island's lamps listed by cells of ground (`render.lamps.mode`). */
  readonly lampCells: LampCells
  /** What shiny things in the room the camera is in mirror (`api.render.reflections.room`). */
  readonly reflections: RoomReflections
  /** Lamps that shine this frame: plugins add theirs every frame (`api.render.lamp`). */
  readonly lamps = new LampList()
  /** Who bounces the lamps' light off what stands around (takes the list each frame, before it is cleared). */
  bounce: LampBounce | null = null
  readonly bulbs: PointLight[] = []
  readonly sunDir = new Vector3()
  /** True when rendering outdoors (island or `open: true` rooms). */
  outdoors = true
  /** How gloomy the day is now (0…1, see `LightState.gloom`). */
  gloom = 0
  /** How much sun there is for things to cast a shadow in (0…1); 0 in a room, at night and with shadows off. */
  sunlit = 0
  /** Per-frame light adjustment (the engine routes it through the `light:adjust` hook — weather). */
  adjustLight?: (state: LightState, hour: number) => LightState

  private readonly lightState = createLightState()
  private readonly lampPick = new Int32Array(8)
  private readonly lampScore = new Float32Array(8)
  private readonly sh = new Float32Array(27)
  private hasSh = false
  private readonly lastSh: SkyLook = {
    zenith: [0, 0, 0],
    horizon: [0, 0, 0],
    ground: [0, 0, 0],
    sun: [0, 0, 0],
    sunDir: [0, 1, 0],
    intensity: -1,
    horizonFalloff: -1,
    glow: -1,
    glowPower: -1,
  }
  private readonly skyLook: SkyLook = {
    zenith: [0, 0, 0],
    horizon: [0, 0, 0],
    ground: [0, 0, 0],
    sun: [0, 0, 0],
    sunDir: [0, 1, 0],
    intensity: 1,
    horizonFalloff: 1,
    glow: 0,
    glowPower: 1,
  }

  private static readonly SKY_W = 64
  private static readonly SKY_H = 32
  private static readonly SKY_EVERY = 0.5
  /** The sky as the waves see it: under the horizon is the sea again, not the ground. */
  private readonly mirror: SkyLook = { ...this.skyLook, ground: [0, 0, 0] }
  private readonly skyPixels = new Float32Array(SceneLighting.SKY_W * SceneLighting.SKY_H * 4)
  private readonly skyHalf = new Uint16Array(SceneLighting.SKY_W * SceneLighting.SKY_H * 4)
  private readonly skyPicture = (() => {
    const t = new DataTexture(this.skyHalf, SceneLighting.SKY_W, SceneLighting.SKY_H, RGBAFormat, HalfFloatType)
    t.mapping = EquirectangularReflectionMapping
    t.magFilter = LinearFilter
    t.minFilter = LinearFilter
    return t
  })()
  private pmrem: PMREMGenerator | null = null
  private skyEnv: WebGLCubeRenderTarget | null = null
  private skyEnvKey = ''
  private skyEnvAt = -Infinity

  private readonly tmpVec = new Vector3()
  private readonly tmpVec2 = new Vector3()
  private readonly sunRight = new Vector3()
  private readonly sunUp = new Vector3()
  private readonly sunAt = new Vector3()
  /** The square of the world the sun's shadow map covers. */
  readonly square = { sun: this.sunDir, right: this.sunRight, up: this.sunUp, at: this.sunAt, half: 0 }
  private readonly pcssAvailable: boolean
  /** Materials made of nodes. */
  readonly nodes: NodeMaterials

  constructor(
    private uniforms: SceneUniforms,
    private scene: Scene,
    private renderer: WebGLRenderer,
    private cfg: EngineConfig,
  ) {
    this.pcssAvailable = ensurePcssChunk()
    this.reflections = new RoomReflections(renderer, scene, uniforms.probe)
    this.lampCells = new LampCells(uniforms.weather)
    this.nodes = new NodeMaterials(renderer, uniforms)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const s = this.sun.shadow.camera
    drawsShadows(s)
    s.near = 1
    s.far = 400
    this.sun.shadow.bias = -0.00035
    this.sun.shadow.normalBias = 0.035
    this.scene.add(this.sun, this.sun.target, this.ambient, this.probe)
  }

  applyConfig(): void {
    const { render, light, style } = this.cfg
    this.renderer.shadowMap.enabled = render.shadows
    this.sun.castShadow = render.shadows
    this.sun.shadow.intensity = style.shadowStrength

    // PCSS reads the shadow map as depth: the plain map type; otherwise hardware-filtered PCF
    const type = render.softShadows && this.pcssAvailable ? BasicShadowMap : PCFShadowMap
    this.nodes.applyConfig(render.nodes)
    if (this.renderer.shadowMap.type !== type) {
      this.renderer.shadowMap.type = type
      this.scene.traverse((o) => {
        const m = (o as Mesh).material
        if (Array.isArray(m)) for (const x of m) x.needsUpdate = true
        else if (m) m.needsUpdate = true
      })
      // (a map of the other kind can't be read: things may be compiled before the next picture makes them anew)
      for (const { shadow } of [this.sun, ...this.bulbs]) {
        shadow.map?.dispose()
        shadow.map = null
      }
    }

    if (this.sun.shadow.mapSize.x !== render.shadowMapSize) {
      this.sun.shadow.mapSize.set(render.shadowMapSize, render.shadowMapSize)
      this.sun.shadow.map?.dispose() // re-created at the new size on the next frame
      this.sun.shadow.map = null
    }

    if (!light.dayCycle) {
      this.scene.background = new Color(render.background)
      this.sun.color.set(light.sunColor)
      this.sun.intensity = light.sunIntensity
      this.ambient.color.set(light.skyColor)
      this.ambient.groundColor.set(light.groundColor)
      this.ambient.intensity = light.ambientIntensity
      this.renderer.toneMappingExposure = this.cfg.fx.pipeline === 'hdr' ? this.cfg.fx.exposure : style.exposure
      if (this.cfg.fx.pipeline === 'hdr' && HdrFX.supported(this.renderer) && style.postfx) {
        this.renderer.toneMapping = NoToneMapping
      }
    }
  }

  resetReflections(): void {
    this.skyEnvKey = ''
  }

  /** `held`: nothing is drawn in this frame, the room's reflections neither. */
  update(ctx: LightingUpdateContext, held = false): void {
    this.updateLight(ctx)
    this.updateLamps(ctx.target)
    if (held) this.reflections.clock.settled()
    else this.reflections.update(ctx.dt, this.cfg.fx.reflections, this.ambient)
    if (this.cfg.fx.haze.volume) ctx.hdr?.setLamp(this.outdoors ? undefined : this.bulbs[0])
  }

  private updateLight(ctx: LightingUpdateContext): void {
    const light = this.cfg.light
    let dir: [number, number, number]
    this.gloom = 0
    if (light.dayCycle) {
      if (light.timeSpeed > 0) light.time = (light.time + light.timeSpeed * ctx.dt) % 24
      let st = sampleLight(light.keys, light.time, light.sunAzimuth, light.maxElevation, this.lightState, light.minElevation, light.sunSweep)
      if (this.adjustLight) st = this.adjustLight(st, light.time)
      this.gloom = st.gloom
      this.sun.color.copy(st.sun)
      this.sun.intensity = st.sunIntensity
      this.ambient.color.copy(st.sky)
      this.ambient.groundColor.copy(st.ground)
      this.ambient.intensity = st.ambient
      if (this.scene.background instanceof Color) this.scene.background.copy(st.background)
      else this.scene.background = st.background.clone()
      dir = st.dir
      this.skyColor[0] = st.background.r
      this.skyColor[1] = st.background.g
      this.skyColor[2] = st.background.b
      puddleSky(this.skyColor, this.gloom, this.cfg.render.terrain.puddleDim, this.uniforms.terrain.uPuddleSky.value)
      this.skyLight(st, ctx)
      this.closeNight(ctx)
    } else {
      if (this.cfg.fx.haze.volume) ctx.hdr?.setSunShafts(0, 0, 0, 1, 0, 0, 0)
      const az = MathUtils.degToRad(light.sunAzimuth)
      const el = MathUtils.degToRad(light.sunElevation)
      dir = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)]
      this.probe.intensity = 0
    }
    this.placeSun(dir, ctx.cull, ctx.target)
    this.sunlit = this.outdoors && this.sun.castShadow ? sunShare(light.dayCycle ? this.lightState.sunIntensity : light.sunIntensity) : 0
    // windows and lamps: lit in the evening outside, always in a room
    const g = this.cfg.render.glow
    this.uniforms.glow.uGlow.value =
      (!this.outdoors ? g.indoor : Math.max(lightsOn(light.time, g.on, g.off, g.fade, g.late), gloomLights(this.gloom, g.gloomFrom, g.gloomFull) * g.gloomy)) *
      g.intensity
  }

  private readonly moonTint = new Color()
  private moonTintOf = ''

  /** At night the lights of the sky and the moon grow as the view comes close: a face is made out, the far view stays dark (`light.closeNight`). */
  private closeNight(ctx: LightingUpdateContext): void {
    const c = this.cfg.light.closeNight
    const night = this.outdoors ? nightShare(this.cfg.light.time) : 0
    if (night <= 0) return
    const zoom = this.cfg.camera.viewSize / 2 / Math.max(1e-3, ctx.cull.halfH)
    const near = MathUtils.smoothstep(zoom, c.from, Math.max(c.from + 0.1, c.full))
    const k = night * near * MathUtils.lerp(1, c.snow, Math.min(1, this.uniforms.snow.uSnow.value)) * (ctx.pipeline === 'hdr' ? 1 : c.plain)
    // (only how strong they shine: what the water mirrors and the sky's own light are not worked out again for it)
    const sky = 1 + (c.sky - 1) * k
    this.probe.intensity *= sky
    this.ambient.intensity *= sky
    this.sun.intensity *= 1 + (c.moon - 1) * k
    if (this.moonTintOf !== c.tint) this.moonTint.set((this.moonTintOf = c.tint))
    this.sun.color.lerp(this.moonTint, k)
  }

  /** So many lights there are at least (dark until they are used). */
  private hang(want: number): void {
    while (this.bulbs.length < want) {
      const b = new PointLight(0xffffff, 0, 1, 2)
      b.shadow.bias = -0.003
      b.shadow.normalBias = 0.02
      b.shadow.radius = 3
      // a lamp's light sits inside its own shade: what is that close casts no shadow
      b.shadow.camera.near = 0.5
      drawsShadows(b.shadow.camera)
      b.visible = false
      this.scene.add(b)
      this.bulbs.push(b)
    }
  }

  /** Run `draw` as if one were in a room: its lamps are part of the scene (see `Rehearsal`). */
  asIndoors(draw: () => void): void {
    const c = this.cfg.render.lamps
    const want = Math.min(c.lights, this.lampPick.length)
    this.hang(want)
    const was = this.bulbs.map((b) => [b.visible, b.castShadow] as const)
    this.bulbs.forEach((b, i) => {
      b.visible = i < want
      b.castShadow = b.visible && i < c.shadows && this.cfg.render.shadows
    })
    const lights = [this.sun, this.ambient, this.probe, ...this.bulbs]
    for (const l of lights) l.layers.enable(REHEARSED)
    try {
      draw()
    } finally {
      for (const l of lights) l.layers.disable(REHEARSED)
      this.bulbs.forEach((b, i) => ([b.visible, b.castShadow] = was[i]!))
    }
  }

  private updateLamps(target: Vector3): void {
    const c = this.cfg.render.lamps
    // how many lights there are is part of every lit material's shader: while inside, the count stays
    // the same (unused ones are dark), and outdoors there are none
    const want = !this.outdoors ? Math.min(c.lights, this.lampPick.length) : 0
    this.hang(want)
    const outdoors = this.outdoors
    const n = this.lamps.choose(target.x, target.y, target.z, outdoors ? Math.min(c.island, MAX_LAMPS) : want, this.lampPick, this.lampScore)
    const d = this.lamps.data
    // outdoors they are not lights of the scene but a few numbers the island's materials read (any count, no recompiling)
    const lit = outdoors ? n : 0
    this.uniforms.weather.uLampCount.value = lit
    this.lampCells.update(this.lamps, target, c, c.outdoors, outdoors)
    for (let i = 0; i < lit; i++) {
      const o = this.lampPick[i]! * LAMP_STRIDE
      const at = this.uniforms.weather.uLampAt.value
      const color = this.uniforms.weather.uLampColor.value
      const k = d[o + 6]! * c.outdoors
      at[i * 4] = d[o]!
      at[i * 4 + 1] = d[o + 1]!
      at[i * 4 + 2] = d[o + 2]!
      at[i * 4 + 3] = d[o + 7]!
      color[i * 3] = d[o + 3]! * k
      color[i * 3 + 1] = d[o + 4]! * k
      color[i * 3 + 2] = d[o + 5]! * k
    }
    for (let i = 0; i < this.bulbs.length; i++) {
      const b = this.bulbs[i]!
      const visible = i < want
      b.visible = visible
      const shadow = visible && i < c.shadows && this.cfg.render.shadows
      if (b.castShadow !== shadow) b.castShadow = shadow
      if (!shadow && b.shadow.map) {
        b.shadow.map.dispose()
        b.shadow.map = null
      }
      if (shadow && b.shadow.mapSize.x !== c.shadowSize) {
        b.shadow.mapSize.set(c.shadowSize, c.shadowSize)
        b.shadow.map?.dispose()
        b.shadow.map = null
      }
      if (!visible || i >= n) {
        b.intensity = 0
        continue
      }
      const o = this.lampPick[i]! * LAMP_STRIDE
      b.position.set(d[o]!, d[o + 1]!, d[o + 2]!)
      b.color.setRGB(d[o + 3]!, d[o + 4]!, d[o + 5]!)
      b.intensity = d[o + 6]! * c.intensity
      b.distance = d[o + 7]!
      b.decay = c.decay
      b.shadow.camera.far = b.distance
    }
    this.bounce?.collect(this.lamps, outdoors ? c.outdoors : c.intensity)
    this.lamps.clear()
  }

  private shChanged(l: SkyLook): boolean {
    if (!this.hasSh) return true
    const p = this.lastSh
    if (
      Math.abs(l.intensity - p.intensity) > SH_EPS ||
      Math.abs(l.horizonFalloff - p.horizonFalloff) > SH_EPS ||
      Math.abs(l.glow - p.glow) > SH_EPS ||
      Math.abs(l.glowPower - p.glowPower) > SH_EPS
    ) {
      return true
    }
    for (let c = 0; c < 3; c++) {
      if (
        Math.abs(l.zenith[c]! - p.zenith[c]!) > SH_EPS ||
        Math.abs(l.horizon[c]! - p.horizon[c]!) > SH_EPS ||
        Math.abs(l.ground[c]! - p.ground[c]!) > SH_EPS ||
        Math.abs(l.sun[c]! - p.sun[c]!) > SH_EPS ||
        Math.abs(l.sunDir[c]! - p.sunDir[c]!) > SH_EPS
      ) {
        return true
      }
    }
    return false
  }

  private rememberSh(l: SkyLook): void {
    const p = this.lastSh
    for (let c = 0; c < 3; c++) {
      p.zenith[c] = l.zenith[c]!
      p.horizon[c] = l.horizon[c]!
      p.ground[c] = l.ground[c]!
      p.sun[c] = l.sun[c]!
    }
    p.sunDir = [l.sunDir[0], l.sunDir[1], l.sunDir[2]]
    p.intensity = l.intensity
    p.horizonFalloff = l.horizonFalloff
    p.glow = l.glow
    p.glowPower = l.glowPower
    this.hasSh = true
  }

  private skyLight(st: LightState, ctx: LightingUpdateContext): void {
    const sky = this.cfg.fx.sky
    const on = ctx.pipeline === 'hdr' && sky.enabled
    // both lights stay in the scene (another light count would recompile every material)
    this.probe.intensity = on ? 1 : 0
    // inside an enclosed room the sky outside doesn't show: no horizon colour, no glow, no air
    const outside = this.outdoors
    if (!on) {
      ctx.hdr?.setSunShafts(0, 0, 0, 1, 0, 0, 0)
      ctx.hdr?.setAir(st.background.r, st.background.g, st.background.b, outside)
      this.dropMirror(ctx.waterMaterial)
      return
    }
    this.ambient.intensity = 0
    // outdoors the sun is the key light and the sky the fill: shadows read (the classic picture keeps the old balance)
    if (outside) this.sun.intensity *= sky.sun
    const k = outside ? sky.horizonMix : 0
    const l = this.skyLook
    for (let c = 0; c < 3; c++) {
      const key = c === 0 ? 'r' : c === 1 ? 'g' : 'b'
      l.zenith[c] = st.sky[key]
      l.horizon[c] = st.sky[key] + (st.background[key] - st.sky[key]) * k
      l.ground[c] = st.ground[key]
      l.sun[c] = st.sun[key]
    }
    l.sunDir = st.dir
    l.intensity = st.ambient * sky.intensity
    l.horizonFalloff = sky.horizonFalloff
    l.glow = outside ? sky.glow : 0
    l.glowPower = sky.glowPower

    if (this.shChanged(l)) {
      this.rememberSh(l)
      skySH(l, this.sh)
      const co = this.probe.sh.coefficients
      for (let j = 0; j < 9; j++) co[j]!.set(this.sh[j * 3]!, this.sh[j * 3 + 1]!, this.sh[j * 3 + 2]!)
    }

    if (outside) this.skyReflection(l, ctx.waterMaterial)
    const air = l.intensity
    ctx.hdr?.setAir(l.horizon[0] * air, l.horizon[1] * air, l.horizon[2] * air, outside)

    // Soft atmospheric sun shafts: strongest during warm low-elevation golden hour / morning sun outdoors
    const haze = this.cfg.fx.haze
    const sunElev = st.dir[1]
    const lowSun = Math.max(0, 1 - Math.abs(sunElev - haze.shaftElevation) / haze.shaftElevationSpan)
    const shaftStrength =
      outside && !(haze.volume && st.isNight) && st.sunIntensity > haze.shaftMinSun ? haze.shaftStrength * lowSun * Math.min(1, st.sunIntensity) : 0
    // Project sun direction onto camera right/up for screen-space ray orientation
    const camRight = this.tmpVec.set(1, 0, 0).applyQuaternion(ctx.cameraQuat)
    const camUp = this.tmpVec2.set(0, 1, 0).applyQuaternion(ctx.cameraQuat)
    const sdx = st.dir[0] * camRight.x + st.dir[1] * camRight.y + st.dir[2] * camRight.z
    const sdy = st.dir[0] * camUp.x + st.dir[1] * camUp.y + st.dir[2] * camUp.z
    ctx.hdr?.setSunShafts(st.sun.r, st.sun.g, st.sun.b, sdx || 0.7, sdy || 0.7, shaftStrength, this.uniforms.style.uTime.value)
  }

  /** The water mirrors no sky (it would keep the one of the moment it was last drawn). */
  private dropMirror(wm: MeshStandardMaterial): void {
    if (!wm.envMap) return
    wm.envMap = null
    wm.needsUpdate = true
    this.skyEnvKey = ''
  }

  private skyReflection(l: SkyLook, wm: MeshStandardMaterial): void {
    const wa = this.cfg.render.water
    if (!wa.reflections) return this.dropMirror(wm)
    // the sky drifts slowly with the time of day: redraw at most every `SKY_EVERY` seconds, and only when it changed
    const now = performance.now() / 1000
    if (now - this.skyEnvAt < SceneLighting.SKY_EVERY && this.skyEnvKey !== '') return
    const key = `${skyKey(l)} ${wa.seaMirror}`
    if (key === this.skyEnvKey) return
    this.skyEnvKey = key
    this.skyEnvAt = now
    // the picture holds radiance without the ambient's intensity: the water's envMapIntensity scales it
    const m = this.mirror
    const { ground } = m
    for (let c = 0; c < 3; c++) ground[c] = l.horizon[c]! * wa.seaMirror
    Object.assign(m, l, { ground })
    const px = skyEquirect(m, SceneLighting.SKY_W, SceneLighting.SKY_H, this.skyPixels)
    const k = l.intensity
    for (let i = 0; i < px.length; i++) this.skyHalf[i] = DataUtils.toHalfFloat(i % 4 === 3 ? 1 : px[i]! * k)
    this.skyPicture.needsUpdate = true
    this.pmrem ??= new PMREMGenerator(this.renderer)
    const had = this.skyEnv
    this.skyEnv = this.pmrem.fromEquirectangular(this.skyPicture, this.skyEnv ?? undefined)
    if (wm.envMap !== this.skyEnv.texture) {
      wm.envMap = this.skyEnv.texture
      if (!had) wm.needsUpdate = true
    }
  }

  private placeSun(dir: [number, number, number], cull: CullView, target: Vector3): void {
    const { render, style } = this.cfg
    const half = shadowHalf(cull, render.shadowMargin, render.shadowRange, render.eyeShadowRange)
    const sc = this.sun.shadow.camera
    if (sc.right !== half) {
      sc.left = sc.bottom = -half
      sc.right = sc.top = half
      sc.updateProjectionMatrix()
    }
    this.square.half = half
    const texel = (2 * half) / render.shadowMapSize
    // PCSS: the radius carries texels of penumbra per unit of map depth; PCF: a fixed blur
    this.sun.shadow.radius =
      this.renderer.shadowMap.type === BasicShadowMap
        ? penumbraScale(render.sunSize, sc.near, sc.far, half, render.shadowMapSize)
        : Math.min(style.shadowSoftness * 4, style.shadowSoftness * (render.softnessTexel / texel))
    const d = this.sunDir.set(dir[0], dir[1], dir[2]).normalize()
    const right = this.sunRight.set(d.z, 0, -d.x)
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0)
    right.normalize()
    const up = this.sunUp.crossVectors(d, right)
    const at = this.sunAt.copy(target)
    const r = at.dot(right)
    const u = at.dot(up)
    at.addScaledVector(right, Math.round(r / texel) * texel - r).addScaledVector(up, Math.round(u / texel) * texel - u)
    this.sun.target.position.copy(at)
    this.sun.position.copy(at).addScaledVector(d, 150)
  }

  dispose(): void {
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.sun.removeFromParent()
    this.sun.target.removeFromParent()
    this.sun.dispose()
    this.ambient.removeFromParent()
    this.ambient.dispose()
    this.probe.removeFromParent()
    for (const b of this.bulbs) {
      b.shadow.map?.dispose()
      b.shadow.map = null
      b.removeFromParent()
      b.dispose()
    }
    this.bulbs.length = 0
    this.lamps.clear()
    this.reflections.dispose()
    this.lampCells.dispose()
    this.skyEnv?.dispose()
    this.skyEnv = null
    this.skyPicture.dispose()
    this.pmrem?.dispose()
    this.pmrem = null
  }
}

/** A coarse fingerprint of the sky's look: the reflection is redrawn only when it changes visibly. */
function skyKey(l: SkyLook): string {
  const q = (v: number) => Math.round(v * 64)
  let s = ''
  for (const a of [l.zenith, l.horizon, l.ground, l.sun]) s += `${q(a[0])},${q(a[1])},${q(a[2])};`
  return s + `${q(l.sunDir[0])},${q(l.sunDir[1])},${q(l.sunDir[2])};${q(l.intensity)};${q(l.glow)}`
}
