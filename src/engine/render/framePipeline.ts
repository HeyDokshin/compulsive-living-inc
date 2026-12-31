/**
 * How the frame is drawn: straight to the screen, the light chain (`PostFX`) or the HDR picture
 * (`HdrFX`), at what resolution, and the switch from one to another when the config changes.
 */
import { readyWingShadow } from './depthKinds'
import type { EntityRenderer } from './EntityRenderer'
import { Rehearsal, REHEARSED } from './Rehearsal'
import type { SceneLighting } from './SceneLighting'
import type { ModelLibrary } from '../models/ModelLibrary'
import type { SceneUniforms } from './SceneUniforms'
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  NeutralToneMapping,
  NoToneMapping,
  type DirectionalLight,
  type MeshStandardMaterial,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three'
import type { EngineConfig } from '../engineConfig'
import type { FrameGovernor, GovernorVerdict } from './frameGovernor'
import type { Sighting } from './Sighting'
import { canvasRatio, pixelRatio } from './pixelBudget'
import { SlowGpu } from './slowGpu'
import { keepPrograms } from './programs'
import { createLogger } from '../util/log'

export { canvasAntialias } from './pixelBudget'
import type { GpuStats } from './gpuStats'
import { hideShade } from './cornerShade'
import { HdrFX } from './HdrFX'
import type { IsoCamera } from './IsoCamera'
import { PostFX } from './PostFX'

export type Pipeline = 'none' | 'classic' | 'hdr'

const log = createLogger('render')

/** Who draws the frame (the renderer itself). */
export interface PipelineHost {
  uniforms: SceneUniforms
  pipeline: Pipeline
  postfx: PostFX | null
  hdr: HdrFX | null
  sighting: Pick<Sighting, 'sight'>
}

/** The pipeline the config asks for, as far as this device can draw it. */
export function pipelineFor(cfg: EngineConfig, renderer: WebGLRenderer): Pipeline {
  return !cfg.style.postfx ? 'none' : cfg.fx.pipeline === 'hdr' && HdrFX.supported(renderer) ? 'hdr' : 'classic'
}

/** The picture's pixel ratio on this device and in this container (see `pixelBudget.ts`). */
export function basePixelRatio(container: HTMLElement, render: EngineConfig['render']): number {
  return pixelRatio(window.devicePixelRatio, container.clientWidth, container.clientHeight, render)
}

/**
 * Make `host.pipeline` real: build what it draws with, drop what the other one used, set the tone
 * mapping. True when the canvas has to be sized again.
 */
export function applyPipeline(
  host: PipelineHost,
  renderer: WebGLRenderer,
  scene: Scene,
  camera: IsoCamera['camera'],
  sun: DirectionalLight,
  container: HTMLElement,
  cfg: EngineConfig,
  waterMaterial: MeshStandardMaterial,
): boolean {
  const { render, style, fx } = cfg
  const wa = render.water
  let resize = false
  const reflect = host.pipeline === 'hdr' && wa.reflections && wa.sceneReflections
  const water = waterMaterial
  const defines = (water.defines ??= {})
  if (!!defines.SCENE_WATER !== reflect) {
    if (reflect) defines.SCENE_WATER = 1
    else delete defines.SCENE_WATER
    water.needsUpdate = true
  }
  if (host.pipeline === 'hdr') {
    if (host.postfx) {
      host.postfx.dispose()
      host.postfx = null
    }
    if (!host.hdr) {
      host.hdr = new HdrFX(renderer, scene, camera, sun, water, host.uniforms.cloud, host.uniforms.waterOptics, host.uniforms.style, host.sighting.sight)
      resize = true
    }
    host.hdr.apply(fx, reflect, !!defines.WATER_REFRACTION)
    // the effect pass maps the tones: the scene itself stays linear
    renderer.toneMapping = NoToneMapping
    renderer.toneMappingExposure = fx.exposure
  } else if (host.pipeline === 'classic') {
    if (host.hdr) {
      host.hdr.dispose()
      host.hdr = null
    }
    if (!host.postfx) {
      host.postfx = new PostFX(renderer, scene, camera)
      const w = container.clientWidth
      const h = container.clientHeight
      if (w > 0 && h > 0) {
        host.postfx.setSize(w, h, renderer.getPixelRatio())
        host.postfx.apply(style)
      }
      resize = true
    }
    const dense = basePixelRatio(container, render) > 1.5
    host.postfx.setSamples(dense ? Math.min(render.msaa, render.msaaDense) : render.msaa)
    host.postfx.apply(style)
    renderer.toneMapping = { neutral: NeutralToneMapping, agx: AgXToneMapping, aces: ACESFilmicToneMapping, none: NoToneMapping }[style.toneMapping]
    renderer.toneMappingExposure = style.exposure
  } else {
    if (host.hdr) {
      host.hdr.dispose()
      host.hdr = null
    }
    if (host.postfx) {
      host.postfx.dispose()
      host.postfx = null
    }
    renderer.toneMapping = { neutral: NeutralToneMapping, agx: AgXToneMapping, aces: ACESFilmicToneMapping, none: NoToneMapping }[style.toneMapping]
    renderer.toneMappingExposure = style.exposure
  }
  hideShade(water, !!host.hdr?.readsShare, wa.hidesShade)
  return resize
}

/** With how many pixels the scene is drawn and the canvas made: the budget, dynamic resolution, and whether the GPU keeps up. */
export class Resolution {
  /** What the scene is drawn with: less than the canvas has where the picture is stretched onto it (`StretchPass`). */
  readonly drawn = { width: 1, height: 1, ratio: 1 }
  private readonly slow = new SlowGpu()
  private isSlow = false
  private lastFrameAt = 0
  private unwatchGpu?: () => void
  private readonly frameTiming = { cpuTime: 0, gpuTime: 0 }
  private ratio = 0
  /** The screen's own density when the ratio was last worked out. */
  private density = 0

  constructor(
    private renderer: WebGLRenderer,
    private container: HTMLElement,
    private cfg: EngineConfig,
    private governor: FrameGovernor,
    private gpu: GpuStats,
  ) {}

  /** The base pixel ratio times the dynamic render scale, and the canvas's. True when one changed (render targets are sized again). */
  update(pipeline: Pipeline): boolean {
    this.density = window.devicePixelRatio
    const { clientWidth: w, clientHeight: h } = this.container
    const { render } = this.cfg
    const ratio = basePixelRatio(this.container, render) * this.governor.scale
    // (stretched by us only where pixels are saved: drawn with all it may have, the picture gains less than the pass costs)
    const ours = pipeline === 'hdr' && (render.fewer || this.cfg.fx.dynamic.enabled)
    const canvas = ours ? canvasRatio(this.density, w, h, ratio, render.screen) : ratio
    // Resizing reallocates render targets: only when a pixel ratio really changed.
    if (ratio === this.drawn.ratio && canvas === this.ratio) return false
    if (ratio !== this.drawn.ratio) {
      this.slow.reset()
      this.isSlow = false
    }
    this.drawn.ratio = ratio
    if (canvas !== this.ratio) this.renderer.setPixelRatio((this.ratio = canvas))
    return true
  }

  /** Has the window come to a screen of another density since (its size says nothing of that)? */
  get stale(): boolean {
    return window.devicePixelRatio !== this.density
  }

  /**
   * Feed the frame time (with separate CPU & GPU measurements) to dynamic resolution BEFORE rendering; without it,
   * to what finds out that the GPU does not keep up ('slow', once).
   */
  govern(drawn: boolean, lastCpuTime: number): GovernorVerdict | 'slow' {
    const now = performance.now()
    const dt = this.lastFrameAt ? (now - this.lastFrameAt) / 1000 : 0
    this.lastFrameAt = now
    const d = this.cfg.fx.dynamic
    const on = d.enabled && drawn
    // the timer tells a slow GPU from frames the browser holds back (energy saving, a busy page)
    if (on) this.unwatchGpu ??= this.gpu.watch()
    else if (this.unwatchGpu) (this.unwatchGpu(), (this.unwatchGpu = undefined))
    const { slow } = this.cfg.render
    if (!on && !(slow.watch && drawn)) return 'none'
    // a hidden tab and a window behind another get frames rarely: that says nothing about the drawing
    if (document.hidden || !document.hasFocus()) return ((this.lastFrameAt = 0), 'none')
    if (!on) {
      if (this.isSlow) return ((this.isSlow = false), 'slow')
      if (this.slow.frame(dt, slow)) this.gpu.weigh(this.wait, this.weighed)
      return 'none'
    }
    this.frameTiming.cpuTime = lastCpuTime
    this.frameTiming.gpuTime = this.gpu.supported ? this.gpu.gpuMs / 1000 : 0
    if (this.gpu.supported && !this.frameTiming.gpuTime) return 'none' // not measured yet
    return this.governor.update(dt, d, this.frameTiming)
  }

  private readonly weighed = (gpuMs: number): void => {
    if (this.slow.weighed(gpuMs, this.cfg.render.slow)) this.isSlow = true
  }

  private readonly pixel = new Uint8Array(4)
  /** Wait until the GPU has drawn all it was given (a pixel of the canvas is asked for). */
  private readonly wait = (): void => {
    const gl = this.renderer.getContext()
    const target = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(null)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixel)
    this.renderer.setRenderTarget(target)
  }

  private readonly sized = { w: 0, h: 0, ratio: 0, canvas: 0, pipe: '', hdr: null as HdrFX | null }

  /** Size the canvas and what the pipeline in use draws into to the container. False when nothing changed. */
  resize(host: PipelineHost, style: EngineConfig['style']): boolean {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    if (w <= 0 || h <= 0) return false
    this.update(host.pipeline) // the pixel budget depends on the window's size
    const { drawn, ratio: canvas } = this
    const { ratio } = drawn
    const s = this.sized
    if (w === s.w && h === s.h && ratio === s.ratio && canvas === s.canvas && host.pipeline === s.pipe && host.hdr === s.hdr) return false
    s.w = w
    s.h = h
    s.ratio = ratio
    s.canvas = canvas
    drawn.width = Math.max(1, Math.floor(w * ratio))
    drawn.height = Math.max(1, Math.floor(h * ratio))
    s.pipe = host.pipeline
    s.hdr = host.hdr
    this.renderer.setSize(w, h, false)
    // Only resize the active post-processing pipeline so unused MSAA half-float FBOs don't waste VRAM
    if (host.pipeline === 'hdr') host.hdr?.setSize(drawn, canvas > ratio)
    else if (host.pipeline === 'classic') {
      host.postfx?.setSize(w, h, ratio)
      host.postfx?.apply(style)
    }
    return true
  }

  dispose(): void {
    this.unwatchGpu?.()
  }
}

/** Runs `draw` with the target set that the pipeline draws the scene into. */
export function intoPicture(host: PipelineHost, renderer: WebGLRenderer, draw: () => void): void {
  const target = renderer.getRenderTarget()
  if (host.pipeline === 'hdr' && host.hdr) renderer.setRenderTarget(host.hdr.sceneTarget)
  else if (host.pipeline === 'classic' && host.postfx) renderer.setRenderTarget(host.postfx.sceneTarget)
  try {
    draw()
  } finally {
    renderer.setRenderTarget(target)
  }
}

/**
 * Compile the scene's materials now (in the background where the browser can), for the target the pipeline draws the
 * scene into: on the `island` of all there is in it, once the models of what stands there have loaded, what is hidden
 * too; or only of what is shown (in a room, whose lamps make every program another one, the hidden island would double
 * the work); or `only` of one thing. Resolves when they are ready, or after `maxWait` seconds. The programs stay (see programs.ts).
 */
export async function compileScene(
  host: PipelineHost,
  renderer: WebGLRenderer,
  scene: Scene,
  camera: IsoCamera['camera'],
  island: { prepare(): Promise<void> } | null,
  maxWait: number,
  only?: Object3D,
): Promise<void> {
  const late = new Promise<void>((done) => setTimeout(done, maxWait * 1000))
  if (island) await Promise.race([island.prepare(), late]).catch((e: unknown) => log.warn('models of the island:', e))
  try {
    let ready: Promise<unknown> = Promise.resolve()
    // (three goes over all of what it is given, shown or not; the lights are the scene's)
    const shown = { traverse: (fn: (o: Object3D) => void) => scene.traverseVisible(fn), traverseVisible: () => {} }
    intoPicture(host, renderer, () => {
      if (island) readyWingShadow(renderer, scene, camera)
      ready = island ? renderer.compileAsync(scene, camera) : renderer.compileAsync(only ?? (shown as unknown as Object3D), camera, scene)
    })
    keepPrograms(renderer)
    await Promise.race([ready, late])
  } catch (e) {
    log.warn('shader warm-up:', e) // (they are compiled when first drawn then)
  }
}

/** Rehearsals of rooms (see `Rehearsal`), for the picture as it is drawn now. */
export function rehearsalOf(
  host: PipelineHost & { readonly chunks: object; readonly island: object; readonly held: boolean; readonly entityRenderer: Pick<EntityRenderer, 'batches'> },
  renderer: WebGLRenderer,
  scene: Scene,
  camera: () => IsoCamera['camera'],
  lighting: Pick<SceneLighting, 'asIndoors'>,
  library: Pick<ModelLibrary, 'settled'>,
): Rehearsal {
  return new Rehearsal({
    renderer,
    scene,
    camera,
    indoors: (draw) => lighting.asIndoors(() => intoPicture(host, renderer, draw)),
    idle: () => host.chunks === host.island && !host.held && !document.hidden,
    draw: (things) => {
      const eye = camera()
      const [mask, auto] = [eye.layers.mask, renderer.shadowMap.autoUpdate]
      // (the lamps are seen on that layer too: see `asIndoors`)
      eye.layers.set(REHEARSED)
      renderer.shadowMap.autoUpdate = false
      for (const o of things) o.layers.set(REHEARSED)
      scene.add(...things)
      try {
        renderer.render(scene, eye)
      } finally {
        scene.remove(...things)
        eye.layers.mask = mask
        renderer.shadowMap.autoUpdate = auto
      }
    },
    batched: (spec) => host.entityRenderer.batches.meshesOf(spec),
    loaded: () => library.settled(),
  })
}
