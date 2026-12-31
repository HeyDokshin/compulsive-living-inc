import type { SceneUniforms } from './SceneUniforms'
import type { Sight } from './Sight'
import {
  Color,
  HalfFloatType,
  Vector3,
  type PointLight,
  type DirectionalLight,
  type PerspectiveCamera,
  type Scene,
  type Material,
  type WebGLRenderer,
  type Texture,
  type Vector4,
} from 'three'
import {
  type BloomEffect,
  EffectPass,
  type LookupTexture,
  LUT3DEffect,
  RenderPass,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  type Effect,
} from 'postprocessing'
import { N8AOPostPass } from 'n8ao'
import { readShare } from './cornerShade'
import { upscaleSharpen } from './pixelBudget'
import { hdrBloom } from './bloom'
import { SharpenEffect } from './sharpen'
import { asShown, StretchPass } from './StretchPass'
import { smaa } from './smaa'
import type { EngineConfig } from '../engineConfig'
import { gradeKey, NEUTRAL_GRADE, type GradeSettings } from './gradeLut'
import { fillGradeTexture, gradeTexture } from './gradeTexture'
import { Adaptation, blendGrade } from './exposure'
import { LuminanceProbe } from './LuminanceProbe'
import { PictureComposer } from './PictureComposer'
import { WaterHistory } from './WaterHistory'
import { WaterOptics } from './WaterOptics'
import { HazeEffect } from './HazeEffect'
import { airInFront } from './volume'
import { DitherEffect, setFadeNoise } from './ditherNoise'

type FxConfig = EngineConfig['fx']

/** The span of log2 luminance the probe can tell apart: from deep night to the sun on snow. */
const LOG_LO = -12
const LOG_HI = 6
/** The grade's profiles are blended in steps of this (each step makes the table anew). */
const GRADE_STEPS = 20

const TONE: Record<FxConfig['toneMapping'], ToneMappingMode> = {
  agx: ToneMappingMode.AGX,
  neutral: ToneMappingMode.NEUTRAL,
  aces: ToneMappingMode.ACES_FILMIC,
}

const SMAA_PRESETS: Record<FxConfig['smaaPreset'], SMAAPreset> = {
  low: SMAAPreset.LOW,
  medium: SMAAPreset.MEDIUM,
  high: SMAAPreset.HIGH,
  ultra: SMAAPreset.ULTRA,
}

const rgb = (c: Color, hex: string): [number, number, number] => {
  c.set(hex)
  // the grade works on display values: the hex is what it looks like
  return [c.r, c.g, c.b].map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)) as [number, number, number]
}

/**
 * The HDR picture on `postprocessing`: scene (half-float) → ambient occlusion (n8ao) → one merged
 * effect pass: SMAA, the air, bloom, tone mapping, the grade's lookup table,
 * vignette; and, drawn with fewer pixels than the canvas has, the pass that stretches it (`StretchPass.ts`). The set of effects is rebuilt only when it changes (an effect turned on or off); their
 * settings are uniforms, cheap to change every frame.
 */
export class HdrFX {
  readonly composer: PictureComposer
  private ao: N8AOPostPass
  private effects: EffectPass | null = null
  private bloom: BloomEffect | null = null
  private tone: ToneMappingEffect | null = null
  private vignette: VignetteEffect | null = null
  private haze: HazeEffect | null = null
  private dither: DitherEffect | null = null
  /** The last pass when the browser is to stretch the picture: sharpened, then the grain (see sharpen.ts). */
  private finish: EffectPass | null = null
  private sharpen: SharpenEffect | null = null
  private sharp = false
  /** …and when the canvas has more pixels than the picture: stretched over it by us, then the grain. */
  private stretch: StretchPass | null = null
  private stretched = false
  /** The pixel ratio the scene is drawn at. */
  private ratio = 1
  private hazeOn = true
  private near = 0
  private far = 0
  private focusView = new Vector3()
  private lut: LookupTexture | null = null
  private lutKey = ''
  private strength = 1
  private structure = ''
  private tmp = new Color()
  /** The camera's focus point (set every frame): the haze is counted from it. */
  readonly focus = new Vector3()
  /** Y of the sea's face where there is one (outdoors): the air lies over it too. */
  sea: number | null = null
  private cfg: FxConfig | null = null
  /** The frame's brightness, now and then, for the eye. */
  private readonly probe = new LuminanceProbe(LOG_LO, LOG_HI)
  /** The eye getting used to the light: the exposure it adds, the grade's profiles (see exposure.ts). */
  readonly eye = new Adaptation()
  private inside = 0
  private shaded = 0
  private readonly graded: GradeSettings = { ...NEUTRAL_GRADE }

  constructor(
    private renderer: WebGLRenderer,
    private scene: Scene,
    private camera: PerspectiveCamera,
    private sun?: DirectionalLight,
    private water?: Material,
    private cloud?: SceneUniforms['cloud'],
    private opticsUniforms?: SceneUniforms['waterOptics'],
    private roll?: SceneUniforms['style'],
    private sight?: Sight,
  ) {
    this.composer = new PictureComposer(renderer, { frameBufferType: HalfFloatType, stencilBuffer: true, depthBuffer: true })
    this.ao = new N8AOPostPass(scene, camera, 1, 1)
    // our buffers are linear: no gamma here, the output pass encodes
    this.ao.configuration.gammaCorrection = false
    // no second drawing of the see-through things: the water itself takes the shade of its bed away (`hideShade`)
    this.ao.autoDetectTransparency = false
    this.ao.configuration.transparencyAware = false
    this.composer.addPass(new RenderPass(scene, camera))
    this.composer.addPass(this.ao)
    this.composer.addPass(this.probe)
    this.probe.onRead = (mean) => {
      const a = this.cfg?.adapt
      if (a?.enabled) this.eye.measured(mean, a)
    }
  }

  /** Whether this device can draw the HDR picture (half-float colour targets). */
  static supported(renderer: WebGLRenderer): boolean {
    const ext = renderer.extensions
    return ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float')
  }

  /** Is what an opaque thing wrote in its alpha read as its share of the corners' shade (cornerShade.ts)? */
  get readsShare(): boolean {
    return this.ao.enabled
  }

  /** Is the exposure right for the place it is in (else the first measurement will set it, at once)? */
  get seen(): boolean {
    return !this.cfg?.adapt.enabled || this.eye.settled
  }

  /** Where the scene is drawn (materials are compiled for it). */
  get sceneTarget() {
    return this.composer.inputBuffer
  }

  /** The scene is drawn with so many pixels; `stretched`: the canvas has more, and the picture is stretched over it. */
  setSize(drawn: { width: number; height: number; ratio: number }, stretched: boolean): void {
    this.composer.draw(drawn.width, drawn.height)
    this.ratio = drawn.ratio
    if (stretched === this.stretched) return
    this.stretched = stretched
    if (this.cfg) this.apply(this.cfg)
  }

  private history?: WaterHistory
  private optics?: WaterOptics
  private island = true

  /** On the island or in a room's own world, `outdoors` (an open room) or not: each kind of place has its own eye. */
  setIsland(active: boolean, outdoors = true): void {
    if (this.eye.setPlace(active ? 'island' : outdoors ? 'open' : 'room', !outdoors)) this.probe.soon()
    this.island = active
    if (!active) this.optics?.reset()
    if (!this.history) return
    this.history.enabled = active
    if (!active) this.history.resetHistory()
  }

  apply(fx: FxConfig, reflect = this.history !== undefined, refract = this.optics !== undefined): void {
    if (refract && this.water && this.opticsUniforms && this.roll && !this.optics)
      this.optics = new WaterOptics(this.opticsUniforms, this.scene, this.camera, this.water, this.roll, this.sight)
    else if (!refract && this.optics) {
      this.optics.dispose()
      this.optics = undefined
    }
    if (reflect && !this.history) {
      this.history = new WaterHistory(this.camera)
      this.composer.addPass(this.history, 2)
    } else if (!reflect && this.history) {
      this.composer.removePass(this.history)
      this.history.dispose()
      this.history = undefined
    }
    this.cfg = fx
    if (this.composer.multisampling !== fx.msaa) this.composer.multisampling = fx.msaa
    // AO: n8ao measures in world units (a block is 1)
    this.ao.enabled = fx.ao.enabled
    const ao = this.ao.configuration
    if (ao.halfRes !== fx.ao.halfRes) ao.halfRes = fx.ao.halfRes
    if (ao.distanceFalloff !== fx.ao.falloff) ao.distanceFalloff = fx.ao.falloff
    if (ao.intensity !== fx.ao.intensity) ao.intensity = fx.ao.intensity
    if (!ao.color.equals(this.tmp.set(fx.ao.color))) ao.color = this.tmp.clone()
    if (this.aoQuality !== fx.ao.quality) {
      this.aoQuality = fx.ao.quality
      this.ao.setQualityMode(fx.ao.quality)
    }

    const key = JSON.stringify([
      fx.smaa,
      fx.smaaPreset,
      fx.bloom.enabled,
      fx.vignette.darkness > 0,
      fx.haze.enabled,
      fx.haze.volume,
      fx.dither.enabled && fx.dither.size,
      this.stretched,
      this.sharp,
    ])
    if (key !== this.structure) {
      this.structure = key
      this.rebuild(fx)
    }
    if (this.bloom) {
      this.bloom.intensity = fx.bloom.intensity
      this.bloom.luminanceMaterial.threshold = fx.bloom.threshold
      this.bloom.luminanceMaterial.smoothing = fx.bloom.smoothing
      this.bloom.mipmapBlurPass.radius = fx.bloom.radius
    }
    if (this.tone) this.tone.mode = TONE[fx.toneMapping]
    if (this.dither) this.dither.amount = fx.dither.amount
    setFadeNoise(fx.dither.enabled && fx.dither.fade, fx.dither.size)
    this.haze?.setFront(fx.haze.clear, fx.haze.full)
    this.haze?.setVolume(fx.haze.volumeDensity, fx.haze.volumeRadius, fx.haze.volumePhase)
    this.haze?.set(this.hazeOn ? fx.haze.amount : 0, fx.haze.start, fx.haze.range)
    if (this.vignette) {
      this.vignette.darkness = fx.vignette.darkness
      this.vignette.offset = fx.vignette.offset
    }
    this.probe.every = fx.adapt.every
    this.probe.centre = fx.adapt.centre
    this.probe.enabled = fx.adapt.enabled
    if (!fx.adapt.enabled) this.eye.reset()
    this.updateLut(fx.grade)
  }

  private aoQuality = ''

  /** The air's colour (linear, the sky's horizon) and whether there is air at all (none indoors). */
  setAir(r: number, g: number, b: number, on: boolean): void {
    if (!this.haze) return
    this.haze.setColor(r, g, b)
    if (on !== this.hazeOn) {
      this.hazeOn = on
      if (this.cfg) this.haze.set(on ? this.cfg.haze.amount : 0, this.cfg.haze.start, this.cfg.haze.range)
    }
  }

  /** Soft directional sun shafts across the outdoor air (zero indoors or at night). */
  setSunShafts(r: number, g: number, b: number, dx: number, dy: number, strength: number, time: number): void {
    this.haze?.setSunShafts(r, g, b, dx, dy, this.hazeOn ? strength : 0, time)
  }

  setLamp(light?: PointLight): void {
    if (this.cfg?.haze.volume) this.haze?.setLamp(light, this.cfg.haze.lampScatter)
  }

  /** Is there a pass for the mist to lie in? */
  get drawsMist(): boolean {
    return this.haze !== null
  }

  private drift = 0

  /** Ground mist (0…1), carried by so much wind since the last frame; and mist pooling by `pools.map` (`pools.amount`, 0…1; see HazeEffect.setPools). None indoors. */
  setMist(amount: number, wind: number, pools: { map: Texture | null; amount: number; at: Vector4 }): void {
    const look = this.cfg?.mist
    if (!this.haze || !look) return
    this.drift += wind * look.drift
    this.haze.setMist(amount, look, this.hazeOn)
    this.haze.setPools(pools.map, pools.amount, pools.at, this.hazeOn)
    this.haze.setMistAir(look.mute, look.light, look.layers, look.scale, this.drift)
  }

  /** How strong the colours are (a share of the grade's saturation): an overcast sky mutes them. */
  mute(strength: number): void {
    // (in steps: each makes the table anew)
    const v = Math.round(strength * 40) / 40
    if (v === this.strength) return
    this.strength = v
    if (this.cfg) this.updateLut(this.cfg.grade)
  }

  private updateLut(g: FxConfig['grade']): void {
    const s: GradeSettings = {
      saturation: g.saturation * this.strength,
      contrast: g.contrast,
      warmth: g.warmth,
      lift: g.lift,
      liftColor: rgb(this.tmp, g.liftColor),
      shadowTint: rgb(this.tmp, g.shadowTint),
      shadowAmount: g.shadowAmount,
      highlightTint: rgb(this.tmp, g.highlightTint),
      highlightAmount: g.highlightAmount,
    }
    const a = this.cfg?.adapt
    if (a) blendGrade(s, a.indoor, this.inside, a.shade, this.shaded, this.graded)
    const key = `${g.lutSize}:${gradeKey(a ? this.graded : s)}`
    if (key === this.lutKey || !this.lut) return
    this.lutKey = key
    const size = this.lut.image.width
    if (size !== g.lutSize) {
      // another size: a new texture, a new effect set
      this.lut.dispose()
      this.lut = null
      this.structure = ''
      this.lutKey = ''
      if (this.cfg) this.apply(this.cfg)
      return
    }
    fillGradeTexture(this.lut, a ? this.graded : s)
  }

  private rebuild(fx: FxConfig): void {
    if (this.effects) {
      this.composer.removePass(this.effects)
      this.effects.dispose()
    }
    if (this.stretch) {
      this.composer.removePass(this.stretch)
      this.stretch.dispose()
    }
    if (this.finish) {
      this.composer.removePass(this.finish)
      this.finish.dispose()
    }
    this.stretch = this.finish = null
    this.bloom = this.vignette = this.haze = this.dither = this.sharpen = null
    const list: Effect[] = []
    // SMAA first: it reads the scene itself
    if (fx.smaa) list.push(smaa(SMAA_PRESETS[fx.smaaPreset]))
    if (fx.haze.enabled) {
      list.push((this.haze = new HazeEffect(fx.haze.volume ? this.sun : undefined, this.cloud)))
      this.haze.set(this.hazeOn ? fx.haze.amount : 0, fx.haze.start, fx.haze.range)
    }
    if (fx.bloom.enabled) list.push((this.bloom = hdrBloom(fx.bloom.threshold, fx.bloom.intensity)))
    list.push((this.tone = new ToneMappingEffect({ mode: TONE[fx.toneMapping] })))
    if (!this.lut || this.lut.image.width !== fx.grade.lutSize) {
      this.lut?.dispose()
      this.lut = gradeTexture(fx.grade.lutSize)
      this.lutKey = ''
    }
    // the table is in display values (sRGB in, sRGB out)
    list.push(new LUT3DEffect(this.lut))
    if (fx.vignette.darkness > 0) list.push((this.vignette = new VignetteEffect({ darkness: fx.vignette.darkness, offset: fx.vignette.offset })))
    // last: the grain goes over the finished picture, in display values
    const grain = fx.dither.enabled && !this.stretched ? (this.dither = new DitherEffect(fx.dither.size, fx.dither.amount)) : null
    // a picture is sharpened in a pass of its own (it reads its neighbours, as SMAA does: one such a pass)
    if (this.stretched) list.push(asShown())
    else if (grain && !this.sharp) list.push(grain)
    this.effects = new EffectPass(this.camera, ...list)
    this.near = this.far = 0
    this.composer.addPass(this.effects)
    if (this.stretched) this.composer.addPass((this.stretch = new StretchPass(fx.dither.size)))
    else if (this.sharp) {
      this.sharpen = new SharpenEffect(0)
      this.finish = new EffectPass(this.camera, ...(grain ? [this.sharpen, grain] : [this.sharpen]))
      this.composer.addPass(this.finish)
    }
  }

  render(dt: number): void {
    this.probe.collect()
    this.adapt(dt)
    this.draw(dt)
  }

  private draw(dt: number): void {
    if (this.cfg) {
      const { dither, sharpen, stretchSharpen } = this.cfg
      const sharp = this.stretched ? 0 : upscaleSharpen(window.devicePixelRatio, this.ratio, sharpen)
      if (sharp > 0 !== this.sharp) {
        this.sharp = sharp > 0
        this.apply(this.cfg)
      }
      if (this.sharpen) this.sharpen.amount = sharp
      this.stretch?.set(stretchSharpen, dither.enabled ? dither.amount : 0)
    }
    // the pass keeps a copy of the camera's near and far, and the zoom moves them: a stale copy makes every depth wrong
    const { near, far } = this.camera
    if (this.effects && (near !== this.near || far !== this.far)) {
      this.near = near
      this.far = far
      this.effects.mainCamera = this.camera
    }
    const away = -this.focusView.copy(this.focus).applyMatrix4(this.camera.matrixWorldInverse).z
    this.haze?.setFocus(away, this.focus.y, this.camera)
    this.haze?.setSea(this.sea, this.roll)
    if (this.cfg) {
      const { ao, haze } = this.cfg
      this.ao.configuration.aoRadius = ao.closeRadius + (ao.radius - ao.closeRadius) * airInFront(away, haze.clear, haze.full)
    }
    readShare(this.ao)
    if (!this.island || !this.optics) {
      this.composer.render(dt)
      return
    }
    const shadow = this.renderer.shadowMap
    const autoShadow = shadow.autoUpdate
    try {
      if (this.optics.capture(this.renderer, this.composer.inputBuffer.width, this.composer.inputBuffer.height)) {
        // The capture has drawn this frame's shadow maps; reuse them in the main pass.
        shadow.autoUpdate = false
      }
      this.composer.render(dt)
    } finally {
      shadow.autoUpdate = autoShadow
      this.optics.reset()
    }
  }

  /** The eye goes toward what it saw: the exposure follows, and the grade's profiles in steps. */
  private adapt(dt: number): void {
    const fx = this.cfg
    if (!fx) return
    const a = fx.adapt
    if (a.enabled) this.eye.step(dt, a, a.gradeSpeed)
    this.renderer.toneMappingExposure = fx.exposure * 2 ** this.eye.ev
    const inside = Math.round(this.eye.inside * GRADE_STEPS) / GRADE_STEPS
    const shaded = Math.round(this.eye.shaded(a) * GRADE_STEPS) / GRADE_STEPS
    if (inside === this.inside && shaded === this.shaded) return
    this.inside = inside
    this.shaded = shaded
    this.updateLut(fx.grade)
  }

  dispose(): void {
    setFadeNoise(false)
    this.probe.dispose()
    this.optics?.dispose()
    this.effects?.dispose()
    this.stretch?.dispose()
    this.finish?.dispose()
    this.lut?.dispose()
    disposeN8AO(this.ao)
    this.composer.dispose()
  }
}

const N8AO_DISPOSABLES = [
  'depthMipAtlas',
  'copyQuad',
  'writeTargetInternal',
  'readTargetInternal',
  'outputTargetInternal',
  'accumulationRenderTarget',
  'accumulationQuad',
  'bluenoise',
  'depthDownsampleTarget',
  'depthDownsampleQuad',
  'transparencyRenderTargetDWFalse',
  'transparencyRenderTargetDWTrue',
  'depthCopyPass',
  'effectShaderQuad',
  'poissonBlurQuad',
  'effectCompositerQuad',
  'standardDenoiseMaterial',
  'neuralDenoiseMaterial',
  'standardCompositerMaterial',
  'neuralCompositerMaterial',
] as const

function disposeN8AO(ao: N8AOPostPass): void {
  const bag = ao as unknown as Record<string, { dispose?: () => void } | null | undefined>
  for (const key of N8AO_DISPOSABLES) {
    bag[key]?.dispose?.()
  }
}
