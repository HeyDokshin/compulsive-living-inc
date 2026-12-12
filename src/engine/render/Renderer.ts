import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  AxesHelper,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DataUtils,
  DirectionalLight,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  GridHelper,
  HemisphereLight,
  LightProbe,
  MathUtils,
  Mesh,
  NeutralToneMapping,
  NoToneMapping,
  PCFShadowMap,
  BasicShadowMap,
  ShaderChunk,
  PMREMGenerator,
  PointLight,
  RGBAFormat,
  RedFormat,
  Scene,
  Vector3,
  WebGLRenderer,
  type WebGLCubeRenderTarget,
} from 'three'
import type { EngineConfig } from '../engineConfig'
import type { TickContext } from '../types'
import type { Entities } from '../ecs/Entities'
import type { ModelLibrary } from '../models/ModelLibrary'
import { EntityRenderer } from './EntityRenderer'
import { IsoCamera } from './IsoCamera'
import type { AtlasDetail } from './AtlasDetail'
import { puddleAt } from './puddles'
import { snowBuries, snowLift, snowUniforms, type SnowLook } from './snowCover'
import { terrainUniforms, waterUniforms } from './terrainMaterial'
import { BlockAtlas } from './BlockAtlas'
import { ChunkRenderer } from './ChunkRenderer'
import { createLightState, sampleLight, type LightState } from './dayCycle'
import { glowUniforms, gloomLights, lightsOn } from './glow'
import { LAMP_STRIDE, LampList } from './lamps'
import type { VoxelWorld } from '../world/VoxelWorld'
import { MesherPool } from '../world/mesher/MesherPool'
import { PostFX } from './PostFX'
import { HdrFX } from './HdrFX'
import { GlassPass } from './GlassPass'
import type { GlassView } from './glassShapes'
import { collectGlass, glassLook, glassVars, liquidGlass } from '../ui/glass'
import { FrameGovernor } from './frameGovernor'
import { GpuStats } from './gpuStats'
import { skyEquirect, skySH, type SkyLook } from './skyLight'
import { inView, shadowHalf, type CullView } from './ViewCull'
import { penumbraScale, withPcss } from './pcss'
import { IrradianceVolume, type GiSettings } from './gi/IrradianceVolume'
import { giUniforms } from './gi/giShader'
import type { GiBox } from './gi/irradiance'
import { stylize, styleUniforms, type StyleOptions } from './style'
import { MAX_LAMPS, weatherUniforms } from './surfaceWeather'
import { castLand } from '../world/land/cast'
import type { LandParams } from '../world/land/landMesher'
import { swellAt } from '../world/land/swell'
import { castCurved, cellUnderSurface, nearestPick, pickCurved, type VoxelHit } from '../world/pick'

/** [x0, z0, x1, z1] or [x0, z0, x1, z1, cellSize] in world units. */
export type SurfaceRect = [number, number, number, number] | [number, number, number, number, number]

/** Soft shadows (PCSS) live in the plain shadow branch: patched in once, before any shader compiles. */
const PCSS_CHUNK = withPcss(ShaderChunk.shadowmap_pars_fragment)
if (PCSS_CHUNK) ShaderChunk.shadowmap_pars_fragment = PCSS_CHUNK

/** How far a pick ray reaches (blocks). */
const PICK_REACH = 1200
/**
 * The drawn ground may lie this far (blocks along the ray) behind the first block the ray enters: past
 * a rounded kerb down to the next level, seen at the camera's angle (one block down is about 1.7).
 */
const PICK_BEHIND = 2

/** three.js scene, lights + day cycle, iso camera, voxel chunks, and the `model` → `view` sync for entities. */
export class Renderer {
  readonly scene = new Scene()
  readonly renderer: WebGLRenderer
  readonly iso: IsoCamera
  readonly sun = new DirectionalLight()
  readonly ambient = new HemisphereLight()
  /** Light from the whole sky (the HDR picture; the hemisphere light stands in otherwise). */
  readonly probe = new LightProbe()
  private grid?: GridHelper
  private axes?: AxesHelper
  private resizeObserver: ResizeObserver
  readonly atlas: BlockAtlas
  /** Finer block textures for close cameras (set up by the game once materials exist). */
  detail: AtlasDetail | null = null

  /** The most anisotropic filtering the GPU offers (capped: more costs and adds little). */
  get maxAnisotropy(): number {
    return Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
  }
  /** The island's chunks (kept, hidden, while a room is shown). */
  readonly island: ChunkRenderer
  private readonly gi: IrradianceVolume
  private readonly giSettings: GiSettings = {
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
  private active: ChunkRenderer
  readonly mesher = new MesherPool()
  readonly postfx: PostFX
  /** The HDR picture, made the first time it is asked for (and only where the device can draw it). */
  hdr: HdrFX | null = null
  /** Liquid glass under the HUD (`ui.useGlass`), drawn over the finished picture. */
  private readonly glass = new GlassPass()
  private readonly glassView: GlassView = { left: 0, top: 0, scaleX: 1, scaleY: 1, width: 1, height: 1 }
  /** How the frame is drawn now: straight to the screen, the light chain, or the HDR picture. */
  pipeline: 'none' | 'classic' | 'hdr' = 'classic'
  /** Dynamic resolution: the render scale follows the frame time. */
  readonly governor = new FrameGovernor()
  /** The GPU's time per frame (`stats-gl`): the debug panel and the `profile` command. */
  readonly gpu: GpuStats
  private gpuPanel: (() => void) | null = null
  /** Even the smallest render scale can't keep the frame rate: a lower quality would (auto quality listens). */
  onTooSlow?: () => void
  private surfaces = new Set<{ mesh: Mesh; blockId: string; transparent: boolean; cull?: { x: number; y: number; z: number; r: number } }>()
  private palette: VoxelWorld['palette']
  readonly entityRenderer: EntityRenderer
  /** Seed for lawn color patches (set from the world seed). */
  tintSeed = 1

  constructor(
    private container: HTMLElement,
    private cfg: EngineConfig,
    entities: Entities,
    private world: VoxelWorld,
    private library: ModelLibrary,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' })
    this.gpu = new GpuStats(this.renderer.getContext() as WebGL2RenderingContext)
    this.renderer.shadowMap.type = PCFShadowMap
    // counted per frame (every pass: shadows, scene, effects), not per render call
    this.renderer.info.autoReset = false
    // asking the driver about errors waits for every shader: only while developing
    this.renderer.debug.checkShaderErrors = import.meta.env?.DEV === true
    container.appendChild(this.renderer.domElement)
    this.iso = new IsoCamera(cfg.camera)

    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const s = this.sun.shadow.camera
    s.near = 1
    s.far = 400
    this.sun.shadow.bias = -0.00035
    this.sun.shadow.normalBias = 0.035
    this.scene.add(this.sun, this.sun.target, this.ambient, this.probe)

    this.atlas = new BlockAtlas()
    this.island = new ChunkRenderer(world, this.atlas, this.mesher)
    this.active = this.island
    this.scene.add(this.island.group)
    this.palette = world.palette
    this.postfx = new PostFX(this.renderer, this.scene, this.iso.camera)

    // the island's bounced light: blocks and the things that stand in the way (houses, rocks)
    const blockers = entities.world.with('blocker', 'transform')
    this.gi = new IrradianceVolume(
      world,
      () => this.atlas.table,
      () => {
        const out: GiBox[] = []
        for (const e of blockers) {
          const t = e.transform
          const w = e.blocker.w ?? 1
          const d = e.blocker.d ?? 1
          const y = Math.round(t.y)
          out.push({
            x0: Math.floor(t.x - w / 2 + 0.001),
            z0: Math.floor(t.z - d / 2 + 0.001),
            x1: Math.floor(t.x - w / 2 + 0.001) + w,
            z1: Math.floor(t.z - d / 2 + 0.001) + d,
            y0: y,
            y1: y + (e.blocker.h ?? 3),
          })
        }
        return out
      },
    )
    blockers.onEntityAdded.subscribe(() => this.gi.boxesChanged())
    blockers.onEntityRemoved.subscribe(() => this.gi.boxesChanged())

    this.entityRenderer = new EntityRenderer(this.scene, entities, library, world)
    this.entityRenderer.inView = this.island.inView = this.inViewFn
    this.entityRenderer.lift = this.groundLift

    this.resizeObserver = new ResizeObserver(() => {
      this.needsResize = true
    })
    this.resizeObserver.observe(container)
    this.resize()
    this.applyConfig()
  }

  private inViewFn = (x: number, y: number, z: number, r: number) => inView(this.cull, x, y, z, r)

  /** The chunks being drawn: a room's while inside one, else the island's. */
  get chunks(): ChunkRenderer {
    return this.active
  }

  /**
   * Draw a room's own world instead of the island (null: back to the island). The island's meshes
   * stay, hidden; a room's are made fresh each time and thrown away when you leave.
   */
  useSpace(world: VoxelWorld | null): void {
    if (this.active !== this.island) {
      this.active.dispose()
      this.active.group.removeFromParent()
    }
    this.world = world ?? this.island.world
    this.entityRenderer.world = this.world
    this.island.group.visible = !world
    if (!world) {
      this.active = this.island
      return
    }
    const room = new ChunkRenderer(world, this.atlas, this.mesher)
    const m = this.cfg.interior.mesh
    room.round = roomLand(m)
    room.aoCurve = this.island.aoCurve
    room.inView = this.inViewFn
    this.scene.add(room.group)
    this.active = room
  }

  /** Re-apply config values that are not read every frame. */
  applyConfig(): void {
    const { render, light, debug } = this.cfg
    glowUniforms.uGlowColor.value.set(render.glow.color)
    const gi = this.cfg.fx.gi
    const gs = this.giSettings
    gs.enabled = gi.enabled
    this.glass.apply(this.cfg.fx.glass)
    liquidGlass.value = this.cfg.fx.glass.enabled
    glassLook.value = glassVars(this.cfg.fx.glass)
    gs.sky = gi.sky
    gs.bounce = gi.bounce
    gs.bias = gi.bias
    gs.sunStep = gi.sunStep
    gs.fade = gi.fade
    gs.cell = gi.cell
    gs.rays = gi.rays
    gs.reach = gi.reach
    gs.above = gi.above
    this.tmpColor.set(gi.boxColor)
    gs.boxColor = [this.tmpColor.r, this.tmpColor.g, this.tmpColor.b]
    glowUniforms.uGlowWarm.value = render.glow.warm
    this.renderer.shadowMap.enabled = render.shadows
    this.sun.castShadow = render.shadows
    // PCSS reads the shadow map as depth: the plain map type; otherwise hardware-filtered PCF
    const type = render.softShadows && PCSS_CHUNK ? BasicShadowMap : PCFShadowMap
    if (this.renderer.shadowMap.type !== type) {
      this.renderer.shadowMap.type = type
      this.scene.traverse((o) => {
        const m = (o as Mesh).material
        if (Array.isArray(m)) for (const x of m) x.needsUpdate = true
        else if (m) m.needsUpdate = true
      })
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
    }

    // Character look: rebuild every view when it changes.
    const look = render.characters
    const lookKey = JSON.stringify([look.round, look.fur, look.faces, look.fabric, look.maxShells, look.light, render.models])
    Object.assign(this.library.look, look)
    this.library.skinned.light = look.light
    this.library.skinned.blending.blend = look.blend
    this.library.skinned.blending.gait = look.gait
    this.library.skinned.blending.idleRate = look.idleRate
    this.library.skinned.blending.breath = look.breath
    this.library.skinned.blending.breathEvery = look.breathEvery
    this.entityRenderer.turnTime = look.turn
    this.entityRenderer.lodDistance = render.lodDistance
    Object.assign(this.library.build, render.models)
    if (this.last.look && lookKey !== this.last.look) this.entityRenderer.rebuildAll()
    this.last.look = lookKey

    // Mesh-affecting settings: remesh only when they actually change.
    const ao = render.ao
    const curve: [number, number, number, number] = [1 - ao * 0.75, 1 - ao * 0.5, 1 - ao * 0.25, 1]
    const style = this.cfg.style
    const t = render.tint
    const toMul = (hex: string): [number, number, number] => {
      const c = this.tmpColor.set(hex).convertLinearToSRGB()
      return [c.r, c.g, c.b]
    }
    const tint = { seed: this.tintSeed, scale: t.scale, strength: t.strength, a: toMul(t.sunny), b: toMul(t.shady) }
    const maxMerge = style.curvature > 0 ? 1 : Infinity
    const tr = render.terrain
    const round =
      tr.style === 'round'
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
            swell: tr.swell,
            swellScale: tr.swellScale,
            ao: tr.ao,
            edgeWarp: tr.edgeWarp,
            edgeScale: tr.edgeScale,
          }
        : null
    const meshKey = JSON.stringify([curve, tint, maxMerge, round])
    if (meshKey !== this.last.mesh) {
      const styleChanged = !!round !== !!this.island.round
      this.last.mesh = meshKey
      this.island.aoCurve = curve
      this.island.tint = tint
      this.island.maxMerge = maxMerge
      this.island.round = round
      // another style: the old meshes have other attributes, start over
      if (styleChanged) this.island.reset()
      else this.island.remeshAll()
      this.refreshSurfaces()
    }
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
    terrainUniforms.uFrostWhite.value = tr.frost
    terrainUniforms.uVarietyScale.value = tr.varietyScale
    terrainUniforms.uVarietyTint.value = tr.varietyTint
    this.island.waterOpacity = render.waterOpacity
    const wa = render.water
    const lin = (hex: string, out: [number, number, number]) => {
      const c = this.tmpColor.set(hex)
      out[0] = c.r
      out[1] = c.g
      out[2] = c.b
    }
    lin(wa.shallow, terrainUniforms.uWaterShallow.value)
    lin(wa.deep, terrainUniforms.uWaterDeep.value)
    lin(wa.foamColor, waterUniforms.uFoamColor.value)
    waterUniforms.uClarity.value = wa.clarity
    waterUniforms.uShallowAlpha.value = wa.shallowAlpha
    waterUniforms.uDeepAlpha.value = wa.deepAlpha
    waterUniforms.uFoam.value = wa.foam
    waterUniforms.uFoamWidth.value = wa.foamWidth
    waterUniforms.uWaveScale.value = wa.waveScale
    waterUniforms.uWaveStrength.value = wa.waveStrength
    terrainUniforms.uCaustics.value = wa.caustics
    terrainUniforms.uCausticScale.value = wa.causticScale
    terrainUniforms.uCausticFade.value = wa.causticFade
    terrainUniforms.uWetDark.value = wa.wetDark
    terrainUniforms.uBedTint.value = wa.bedTint
    const wm = this.island.roundWaterMaterial
    wm.roughness = wa.roughness
    wm.envMapIntensity = wa.reflectionStrength
    this.skyEnvKey = '' // redraw the reflected sky
    if (debug.showChunks !== this.last.borders) {
      this.last.borders = debug.showChunks
      this.island.setBorders(debug.showChunks)
    }

    const fx = this.cfg.fx
    const prevPipeline = this.pipeline
    this.pipeline = !style.postfx ? 'none' : fx.pipeline === 'hdr' && HdrFX.supported(this.renderer) ? 'hdr' : 'classic'
    if (this.pipeline === 'hdr') {
      if (!this.hdr) {
        this.hdr = new HdrFX(this.renderer, this.scene, this.iso.camera)
        const w = this.container.clientWidth
        const h = this.container.clientHeight
        if (w > 0 && h > 0) this.hdr.setSize(w, h)
        this.needsResize = true
      }
      this.hdr.apply(fx)
      // the effect pass maps the tones: the scene itself stays linear
      this.renderer.toneMapping = NoToneMapping
      this.renderer.toneMappingExposure = fx.exposure
    } else {
      if (this.pipeline !== prevPipeline) this.needsResize = true
      this.renderer.toneMapping = { neutral: NeutralToneMapping, agx: AgXToneMapping, aces: ACESFilmicToneMapping, none: NoToneMapping }[style.toneMapping]
      this.renderer.toneMappingExposure = style.exposure
    }
    if (!fx.dynamic.enabled && this.governor.scale !== 1) this.governor.reset()
    this.sun.shadow.intensity = style.shadowStrength
    styleUniforms.uWaterSpeed.value = style.waterSpeed
    const dense = this.basePixelRatio() > 1.5
    this.postfx.setSamples(dense ? Math.min(render.msaa, render.msaaDense) : render.msaa)
    this.postfx.apply(style)

    if (debug.showGpu && !this.gpuPanel) this.gpuPanel = this.gpu.watch()
    if (!debug.showGpu && this.gpuPanel) (this.gpuPanel(), (this.gpuPanel = null))
    this.gpu.panel = debug.showGpu
    if (debug.showGrid && !this.grid) this.scene.add((this.grid = new GridHelper(256, 256, 0x335566, 0x557788)))
    if (!debug.showGrid && this.grid) (this.grid.removeFromParent(), (this.grid = undefined))
    if (debug.showAxes && !this.axes) this.scene.add((this.axes = new AxesHelper(4)))
    if (!debug.showAxes && this.axes) (this.axes.removeFromParent(), (this.axes = undefined))

    this.updatePixelRatio()
  }

  /** The device's pixel ratio, capped by the quality's ratio and by its budget of pixels (a big Retina screen costs 4× a plain one). */
  private basePixelRatio(): number {
    const render = this.cfg.render
    const ratio = Math.min(window.devicePixelRatio, render.maxPixelRatio)
    const area = this.container.clientWidth * this.container.clientHeight
    return area > 0 ? Math.min(ratio, Math.sqrt((render.maxPixels * 1e6) / area)) : ratio
  }

  /** The base pixel ratio times the dynamic render scale. */
  private updatePixelRatio(): void {
    const ratio = this.basePixelRatio() * this.governor.scale
    // Resizing reallocates render targets: only when the pixel ratio really changed.
    if (ratio === this.last.ratio) return
    this.last.ratio = ratio
    this.renderer.setPixelRatio(ratio)
    this.needsResize = true
  }

  private needsResize = false
  private lastFrameAt = 0
  private lastCpuTime = 0
  private unwatchGpu?: () => void
  private readonly frameTiming = { cpuTime: 0, gpuTime: 0 }

  /** Feed the frame time (with separate CPU & GPU measurements) to dynamic resolution BEFORE rendering. */
  private govern(): void {
    const now = performance.now()
    const dt = this.lastFrameAt ? (now - this.lastFrameAt) / 1000 : 0
    this.lastFrameAt = now
    const d = this.cfg.fx.dynamic
    const on = d.enabled && this.pipeline !== 'none'
    // the timer tells a slow GPU from frames the browser holds back (energy saving, a busy page)
    if (on) this.unwatchGpu ??= this.gpu.watch()
    else if (this.unwatchGpu) (this.unwatchGpu(), (this.unwatchGpu = undefined))
    if (!on) return
    // a hidden tab and a window behind another get frames rarely: that says nothing about the drawing
    if (document.hidden || !document.hasFocus()) return void (this.lastFrameAt = 0)
    this.frameTiming.cpuTime = this.lastCpuTime
    this.frameTiming.gpuTime = this.gpu.supported ? this.gpu.gpuMs / 1000 : 0
    if (this.gpu.supported && !this.frameTiming.gpuTime) return // not measured yet
    const verdict = this.governor.update(dt, d, this.frameTiming)
    if (verdict !== 'none') this.updatePixelRatio()
    if (verdict === 'drop') this.onTooSlow?.()
  }

  /** Values from the previous applyConfig, to skip expensive work when nothing changed. */
  private last = { mesh: '', borders: false, ratio: 0, look: '', w: 0, h: 0, resizeRatio: 0, resizePipe: '' }
  private tmpColor = new Color()
  private lightState = createLightState()
  /** Per-frame light adjustment (the engine routes it through the `light:adjust` hook — weather). */
  adjustLight?: (state: LightState, hour: number) => LightState

  /** Engine system, start of each tick: remember transforms so rendering can interpolate. */
  snapshot(): void {
    this.entityRenderer.snapshot()
  }

  private detailSettings = { bias: 1, max: 16, fade: 0.4 }
  /** Screen (drawing buffer) pixels per block at the current zoom. */
  pixelsPerBlock = 32

  /** What the camera sees, refreshed every frame. */
  private cull: CullView = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 1, halfH: 1, pitch: 1, curvature: 0, margin: 0 }

  private updateCull(): void {
    const c = this.cull
    const f = this.iso.forwardXZ()
    c.x = this.iso.target.x
    c.y = this.iso.target.y
    c.z = this.iso.target.z
    c.fx = f.x
    c.fz = f.z
    c.halfW = this.iso.halfWidth
    c.halfH = this.iso.halfHeight
    c.pitch = MathUtils.degToRad(this.iso.viewPitch)
    c.dist = this.iso.viewDistance
    c.curvature = this.cfg.style.curvature
    c.margin = this.cfg.render.cullMargin
  }

  /** What the last frame cost: draw calls and triangles over all its passes. */
  frameStats(): { calls: number; triangles: number } {
    return { calls: this.lastFrame.calls, triangles: this.lastFrame.triangles }
  }

  /** Synchronous CPU time (ms) of the last `render()` call. */
  get lastCpuMs(): number {
    return this.lastCpuTime * 1000
  }

  /** Live WebGL memory counters from Three.js. */
  memoryStats(): { geometries: number; textures: number; programs: number } {
    const info = this.renderer.info
    return { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0 }
  }

  /** Current CSS viewport, backing buffer size, effective pixel ratio, and dynamic render scale. */
  canvasSize(): { cssWidth: number; cssHeight: number; bufferWidth: number; bufferHeight: number; pixelRatio: number; renderScale: number } {
    const el = this.renderer.domElement
    return {
      cssWidth: el.clientWidth,
      cssHeight: el.clientHeight,
      bufferWidth: el.width,
      bufferHeight: el.height,
      pixelRatio: this.renderer.getPixelRatio(),
      renderScale: this.governor.scale,
    }
  }

  /** Unmasked WebGL renderer string when exposed by the browser, else RENDERER. */
  gpuRendererInfo(): string {
    try {
      const gl = this.renderer.getContext()
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    } catch {
      return 'unknown'
    }
  }
  private lastFrame = { calls: 0, triangles: 0 }
  /** How dark the shadows of passing clouds on the island are (0…1). */
  clouds = 0
  /** How overcast the sky is (0…1): the colours are muted. */
  overcast = 0

  render(ctx: TickContext): void {
    const renderStart = performance.now()
    // Dynamic resolution & pending canvas resizes MUST happen BEFORE drawing the frame:
    // calling renderer.setSize() after rendering wipes the WebGL drawing buffer to transparent
    // right before the browser composites it (causing blue background flashes in Safari/WebKit).
    this.govern()
    if (this.needsResize) this.resize()
    // counted from here to the picture's end: this frame's passes only, not icons or pictures drawn in between
    this.renderer.info.reset()
    this.updateCull()
    this.entityRenderer.ghosts = this.iso.shotWeight < 0.5
    this.entityRenderer.focusX = this.iso.target.x
    this.entityRenderer.focusZ = this.iso.target.z
    this.entityRenderer.lamps = this.lamps
    this.entityRenderer.lampGlow = this.active === this.island ? glowUniforms.uGlow.value / Math.max(1e-3, this.cfg.render.glow.intensity) : 0
    this.entityRenderer.render(ctx)
    this.active.cull()
    // layers, not `visible`: the owner decides whether a surface is shown at all
    for (const s of this.surfaces) if (s.cull) s.mesh.layers.mask = inView(this.cull, s.cull.x, s.cull.y, s.cull.z, s.cull.r) ? 1 : 0

    this.iso.update(ctx.dt)
    const d = this.cfg.render.detail
    const ppb = this.renderer.domElement.height / Math.max(1e-3, this.iso.halfHeight * 2)
    this.pixelsPerBlock = ppb
    // characters are 12 voxels per block
    this.library.updateFur(ppb / 12)
    if (this.detail && !this.active.round) {
      this.detailSettings.bias = d.bias
      this.detailSettings.max = d.enabled ? 2 ** Math.floor(Math.log2(d.max)) : 16
      this.detailSettings.fade = d.fade
      this.detail.update(ppb, this.detailSettings, ctx.dt)
    }
    this.active.update(this.iso.target.x, this.iso.target.z)
    this.updateLight(ctx.dt)
    this.updateLamps()
    // bounced light on the island only (rooms, icons and other pictures keep theirs)
    const onIsland = this.active === this.island
    if (onIsland) this.gi.update(ctx.dt, this.sunDir, this.giSettings)
    const at = giUniforms.uCloudAt.value
    const drift = ctx.dt * styleUniforms.uWind.value
    at.set(at.x + drift, at.y + drift * 0.35)
    giUniforms.uClouds.value = onIsland ? this.clouds : 0
    const strength = 1 - (onIsland ? this.overcast * this.cfg.style.overcastMute : 0)
    if (this.pipeline === 'hdr') this.hdr?.mute(strength)
    else this.postfx.mute(strength, this.cfg.style)
    giUniforms.uGIOn.value = onIsland && this.giSettings.enabled && this.gi.ready ? 1 : 0
    weatherUniforms.uWeatherOn.value = onIsland ? 1 : 0
    this.gi.setSun(this.sun.color, this.sun.intensity, this.giSettings.bounce)
    if (this.grid) this.grid.position.set(Math.round(this.iso.target.x), Math.round(this.iso.target.y) + 0.01, Math.round(this.iso.target.z))

    styleUniforms.uTime.value += ctx.dt
    styleUniforms.uCurve.value = this.cfg.style.curvature
    styleUniforms.uCurveCenter.value.copy(this.iso.target)
    const f = this.iso.forwardXZ()
    styleUniforms.uCurveDir.value.set(f.x, f.z)
    this.gpu.begin()
    if (this.pipeline === 'hdr' && this.hdr) {
      this.hdr.focus.copy(this.iso.target)
      this.hdr.render(ctx.dt)
    } else if (this.pipeline === 'classic') {
      this.postfx.render(ctx.dt)
    } else this.renderer.render(this.scene, this.iso.camera)
    // a picture asked for is of the island alone
    if (this.cfg.fx.glass.enabled && !this.pictures.length) this.drawGlass()
    this.gpu.end()
    const info = this.renderer.info.render
    this.lastFrame.calls = info.calls
    this.lastFrame.triangles = info.triangles
    giUniforms.uGIOn.value = 0
    giUniforms.uClouds.value = 0
    weatherUniforms.uWeatherOn.value = 0
    // read the picture now, before the browser clears the drawing buffer
    if (this.pictures.length) {
      const wanted = this.pictures.splice(0)
      this.renderer.domElement.toBlob((b) => wanted.forEach((fn) => fn(b)), 'image/png')
    }
    this.lastCpuTime = (performance.now() - renderStart) / 1000
  }

  private drawGlass(): void {
    const canvas = this.renderer.domElement
    const v = this.glassView
    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return
    v.width = canvas.width
    v.height = canvas.height
    v.scaleX = canvas.width / canvas.clientWidth
    v.scaleY = canvas.height / canvas.clientHeight
    this.glass.render(this.renderer, collectGlass(this.glass.shapes, v), v.scaleX)
  }

  private readonly pictures: Array<(b: Blob | null) => void> = []
  /** The next frame as a PNG (the 3D picture only). */
  picture(): Promise<Blob | null> {
    return new Promise((resolve) => this.pictures.push(resolve))
  }

  /** Compile every material of the scene now (in the background where the browser can) instead of on first sight. */
  async warmUp(): Promise<void> {
    const target = this.renderer.getRenderTarget()
    if (this.pipeline === 'hdr' && this.hdr) this.renderer.setRenderTarget(this.hdr.sceneTarget)
    else if (this.pipeline === 'classic') this.renderer.setRenderTarget(this.postfx.sceneTarget)
    const done = this.renderer.compileAsync(this.scene, this.iso.camera)
    this.renderer.setRenderTarget(target)
    await done
  }

  private pickOrigin = new Vector3()
  private pickDir = new Vector3()

  /** The voxel under a screen point (client pixels), corrected for world curvature. */
  private snowLook: SnowLook = { snow: 0, depth: 0, edge: 0.05 }
  /**
   * How far the drawn ground lies above the blocks' tops at world (x, z): its swells and the snow's slabs on the
   * island (0 in rooms, with flat blocks, and without snow). Things stand on it, the marker lies on it.
   */
  readonly groundLift = (x: number, z: number): number => {
    if (this.world !== this.island.world || !this.island.round) return 0
    const tr = this.cfg.render.terrain
    return this.snowDepthAt(x, z) + swellAt(x, z, tr.swell, tr.swellScale)
  }
  /** How deep the snow lies at world (x, z) (blocks). */
  readonly snowDepthAt = (x: number, z: number): number => {
    if (this.world !== this.island.world || !this.island.round) return 0
    const s = this.snowLook
    s.snow = terrainUniforms.uSnow.value
    s.depth = terrainUniforms.uSnowDepth.value
    s.edge = terrainUniforms.uSnowEdge.value
    return snowLift(x, z, s)
  }
  /** Is a plant at world (x, z) wholly under the snow (see `snowBuries`)? */
  readonly snowBuriesAt = (x: number, z: number): boolean => {
    const s = this.snowLook
    s.snow = terrainUniforms.uSnow.value
    s.edge = terrainUniforms.uSnowEdge.value
    return snowBuries(x, z, s)
  }
  private snowGoneCount = 0
  private snowSeen = { snow: -1, edge: -1, gone: -1 }
  private snowCount = 0
  /** Goes up when the snow lies differently than it did (more of it, less, or shovelled). */
  get snowVersion(): number {
    const seen = this.snowSeen
    const snow = terrainUniforms.uSnow.value
    const edge = terrainUniforms.uSnowEdge.value
    if (seen.snow !== snow || seen.edge !== edge || seen.gone !== this.snowGoneCount) {
      seen.snow = snow
      seen.edge = edge
      seen.gone = this.snowGoneCount
      this.snowCount++
    }
    return this.snowCount
  }

  /** How much rain water stands on flat ground at world (x, z) (0…1), as the ground's shader draws it. */
  readonly puddleAt = (x: number, z: number): number =>
    this.snowDepthAt(x, z) > 0 ? 0 : puddleAt(x, z, terrainUniforms.uWetness.value, terrainUniforms.uPuddles.value, this.soaksAt(x, z))
  /** How much of the rain the block on top at (x, z) drinks up. */
  private soaksAt(x: number, z: number): number {
    const w = this.island.world
    const bx = Math.floor(x)
    const bz = Math.floor(z)
    return this.atlas.table.soaks?.[w.get(bx, w.surfaceY(bx, bz) - 1, bz)] ?? 0
  }

  /** Blocks picking goes through (e.g. a room's walls drawn low for the camera): see `pickThrough`. */
  private readonly pickSkips: Array<(x: number, y: number, z: number) => boolean> = []
  private readonly pickHit = (x: number, y: number, z: number): boolean => {
    if (this.world.get(x, y, z) === 0) return false
    for (const skip of this.pickSkips) if (skip(x, y, z)) return false
    return true
  }

  /** The blocks drawn as land (`landMesher`). */
  private readonly landHit = (x: number, y: number, z: number): boolean => {
    const b = this.world.get(x, y, z)
    if (b === 0 || this.atlas.table.kind[b] === 0 || this.atlas.table.liquid?.[b] === 1) return false
    for (const skip of this.pickSkips) if (skip(x, y, z)) return false
    return true
  }

  /** Let picking pass through the blocks `skip` says yes to (until the returned function is called). */
  pickThrough(skip: (x: number, y: number, z: number) => boolean): () => void {
    this.pickSkips.push(skip)
    return () => {
      const i = this.pickSkips.indexOf(skip)
      if (i >= 0) this.pickSkips.splice(i, 1)
    }
  }

  pick(clientX: number, clientY: number): VoxelHit | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    const nx = ((clientX - r.left) / r.width) * 2 - 1
    const ny = -((clientY - r.top) / r.height) * 2 + 1
    const cam = this.iso.camera
    const o = this.pickOrigin.copy(cam.position)
    const d = this.pickDir.set(nx, ny, 0.5).unproject(cam).sub(o).normalize()
    const curve = { k: this.cfg.style.curvature, center: this.iso.target, forward: this.iso.forwardXZ() }
    const voxel = pickCurved(o, d, this.pickHit, PICK_REACH, curve)
    if (!this.cfg.render.terrain.smoothPick || !this.active.round) return voxel
    const ground = castCurved(
      o,
      d,
      (from) => {
        const top = this.world.height
        let h = castLand(from, d, this.landHit, top, PICK_REACH)
        // the ground swells, and snow lies on it: meet the raised surface (as the curve is met)
        const lift = h ? this.groundLift(h.point.x, h.point.z) : 0
        if (lift > 0) h = castLand({ x: from.x, y: from.y - lift, z: from.z }, d, this.landHit, top, PICK_REACH) ?? h
        return h && cellUnderSurface(h, d, this.landHit)
      },
      curve,
    )
    // water is not drawn as ground: the bed under it is never what the cursor means
    const liquid = voxel ? this.atlas.table.liquid?.[this.world.get(voxel.x, voxel.y, voxel.z)] === 1 : false
    return nearestPick(voxel, ground, liquid ? 0 : PICK_BEHIND)
  }

  /** Apply the game's look (curvature, sway…) to a custom material. */
  stylize<T extends Parameters<typeof stylize>[0]>(material: T, opts?: StyleOptions): T {
    return stylize(material, opts)
  }

  /**
   * Flat surfaces textured like a block's top face (e.g. the endless sea around the island).
   * Rects are [x0, z0, x1, z1] in world units. Kept in sync with atlas rebuilds.
   */
  createBlockSurface(blockId: string, rects: SurfaceRect[], y: number, transparent: boolean, cull = false, depth = 0): Mesh {
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    // Each rect is split into cells (5th value, default: one quad) so vertex effects such as
    // world curvature can bend it smoothly.
    for (const [x0, z0, x1, z1, cell] of rects) {
      const step = cell && cell > 0 ? cell : Math.max(x1 - x0, z1 - z0)
      for (let cz = z0; cz < z1; cz += step) {
        for (let cx = x0; cx < x1; cx += step) {
          const ax = cx
          const az = cz
          const bx = Math.min(x1, cx + step)
          const bz = Math.min(z1, cz + step)
          const s = pos.length / 3
          pos.push(ax, y, az, bx, y, az, bx, y, bz, ax, y, bz)
          uv.push(ax, az, bx, az, bx, bz, ax, bz)
          idx.push(s, s + 2, s + 1, s, s + 3, s + 2)
        }
      }
    }
    const n = pos.length / 3
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    geo.setAttribute(
      'normal',
      new BufferAttribute(
        new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    )
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    geo.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(1), 3))
    geo.setAttribute('tile', new BufferAttribute(new Float32Array(n * 4), 4))
    geo.setAttribute('detail', new BufferAttribute(new Float32Array(n).fill(-1), 1))
    // how deep the water is (over the bed, or of the surface): its colour goes by it
    geo.setAttribute(
      'wetness',
      new BufferAttribute(
        new Float32Array(n * 2).map((_, i) => (i % 2 ? 0 : depth)),
        2,
      ),
    )
    geo.setIndex(idx)
    const mesh = new Mesh(geo, transparent ? this.island.water : this.island.ground)
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    const entry: { mesh: Mesh; blockId: string; transparent: boolean; cull?: { x: number; y: number; z: number; r: number } } = { mesh, blockId, transparent }
    if (cull) {
      geo.computeBoundingSphere()
      const b = geo.boundingSphere!
      entry.cull = { x: b.center.x, y: b.center.y, z: b.center.z, r: b.radius }
    }
    this.surfaces.add(entry)
    this.updateSurfaceTiles(entry)
    mesh.addEventListener('removed', () => this.surfaces.delete(entry))
    return mesh
  }

  /** Call after the atlas changed. */
  refreshSurfaces(): void {
    for (const s of this.surfaces) this.updateSurfaceTiles(s)
    this.updateWearLook()
  }

  private wearTexture: DataTexture | null = null
  private wearLook: { block: string; on: string[]; color?: string } = { block: 'core:dirt', on: [] }

  /** Worn ground on the island (see the plugin API's `render.setWear`); `on` are block ids. */
  setWear(map: { sizeX: number; sizeZ: number; data: Uint8Array } | null, look?: { block: string; on: string[]; color?: string }): void {
    const u = terrainUniforms
    if (look) this.wearLook = look
    if (!map) {
      this.wearTexture?.dispose()
      this.wearTexture = null
      u.uWear.value = null
      u.uWearOn.value = 0
      return
    }
    const t = this.wearTexture
    if (!t || t.image.data !== map.data || t.image.width !== map.sizeX || t.image.height !== map.sizeZ) {
      t?.dispose()
      const tex = new DataTexture(map.data, map.sizeX, map.sizeZ, RedFormat)
      tex.magFilter = LinearFilter
      tex.minFilter = LinearFilter
      tex.unpackAlignment = 1
      tex.needsUpdate = true
      this.wearTexture = tex
      u.uWear.value = tex
    }
    // the island's, even while a room is shown
    u.uWearOrigin.value = [this.island.world.originX, this.island.world.originZ]
    u.uWearSize.value = [map.sizeX, map.sizeZ]
    u.uWearOn.value = 1
    this.updateWearLook()
  }

  private snowGoneTexture: DataTexture | null = null

  /** Snow shovelled off the island (see the plugin API's `render.setSnowGone`). */
  setSnowGone(map: { sizeX: number; sizeZ: number; data: Uint8Array } | null): void {
    const u = snowUniforms
    this.snowGoneCount++
    this.snowGoneTexture?.dispose()
    this.snowGoneTexture = null
    u.uSnowGoneOn.value = map ? 1 : 0
    this.snowLook.gone = null
    u.uSnowGone.value = null
    if (!map) return
    const tex = new DataTexture(map.data, map.sizeX, map.sizeZ, RedFormat)
    tex.magFilter = tex.minFilter = LinearFilter
    tex.unpackAlignment = 1
    tex.needsUpdate = true
    this.snowGoneTexture = tex
    u.uSnowGone.value = tex
    const { originX, originZ } = this.island.world
    u.uSnowGoneOrigin.value = [originX, originZ]
    u.uSnowGoneSize.value = [map.sizeX, map.sizeZ]
    this.snowLook.gone = { ...map, originX, originZ }
  }

  snowGoneChanged(): void {
    this.snowGoneCount++
    if (this.snowGoneTexture) this.snowGoneTexture.needsUpdate = true
  }

  wearChanged(): void {
    if (this.wearTexture) this.wearTexture.needsUpdate = true
  }

  /** What worn ground looks like and where it can show: from the atlas (detail slots, block colours). */
  private updateWearLook(): void {
    const u = terrainUniforms
    const table = this.atlas.table
    const plan = this.atlas.detail
    const mask = u.uWearMask.value
    mask.fill(0)
    const num = this.palette.peek(this.wearLook.block)
    if (num !== undefined && table.topColor && num * 3 + 2 < table.topColor.length) {
      u.uWearColor.value = [table.topColor[num * 3]!, table.topColor[num * 3 + 1]!, table.topColor[num * 3 + 2]!]
      u.uWearSlot.value = table.detailTop?.[num] ?? -1
      if (this.wearLook.color) u.uWearColor.value = new Color(this.wearLook.color).toArray() as [number, number, number]
    }
    for (const id of this.wearLook.on) {
      const b = this.palette.peek(id)
      const slot = b !== undefined && table.detailTop && b < table.detailTop.length ? table.detailTop[b]! : -1
      if (slot < 0 || slot >= mask.length) continue
      mask[slot] = 1
      // the material's patches (clover, dry grass…) wear too
      const first = plan.variants[slot * 2] ?? 0
      const count = plan.variants[slot * 2 + 1] ?? 0
      for (let k = 0; k < count; k++) if (first + k < mask.length) mask[first + k] = 1
    }
    // fallen leaves/petals gather on grass and soil, never as confetti across sand beaches or stone
    const litterMask = u.uLitterMask.value
    litterMask.fill(0)
    const soilIds = new Set([...this.wearLook.on, 'core:grass', 'core:dirt'])
    for (const id of soilIds) {
      const b = this.palette.peek(id)
      const slot = b !== undefined && table.detailTop && b < table.detailTop.length ? table.detailTop[b]! : -1
      if (slot < 0 || slot >= litterMask.length) continue
      litterMask[slot] = 1
      const first = plan.variants[slot * 2] ?? 0
      const count = plan.variants[slot * 2 + 1] ?? 0
      for (let k = 0; k < count; k++) if (first + k < litterMask.length) litterMask[first + k] = 1
    }
  }

  private updateSurfaceTiles(s: { mesh: Mesh; blockId: string; transparent: boolean }): void {
    const table = this.atlas.table
    const t = table.tiles
    const num = this.palette.peek(s.blockId)
    const base = num !== undefined && (num * 6 + 2) * 4 + 3 < t.length ? (num * 6 + 2) * 4 : 8
    const attr = s.mesh.geometry.getAttribute('tile') as BufferAttribute
    for (let i = 0; i < attr.count; i++) attr.setXYZW(i, t[base]!, t[base + 1]!, t[base + 2]!, t[base + 3]!)
    attr.needsUpdate = true
    // the rounded island: the block's own color and detail instead of the pixel tile (water is white: the shader colors it)
    const round = !!this.island.round
    s.mesh.material = s.transparent ? this.island.water : this.island.ground
    const col = s.mesh.geometry.getAttribute('color') as BufferAttribute
    const det = s.mesh.geometry.getAttribute('detail') as BufferAttribute
    const ok = round && !s.transparent && num !== undefined && table.topColor && num * 3 + 2 < table.topColor.length
    for (let i = 0; i < col.count; i++) {
      if (ok) col.setXYZ(i, table.topColor![num * 3]!, table.topColor![num * 3 + 1]!, table.topColor![num * 3 + 2]!)
      else col.setXYZ(i, 1, 1, 1)
      det.setX(i, ok && table.detailTop ? table.detailTop[num]! : -1)
    }
    col.needsUpdate = true
    det.needsUpdate = true
  }

  dispose(): void {
    this.gpuPanel?.()
    this.unwatchGpu?.()
    this.postfx.dispose()
    this.hdr?.dispose()
    this.glass.dispose()
    liquidGlass.value = false
    this.skyEnv?.dispose()
    this.skyPicture.dispose()
    this.pmrem?.dispose()
    if (this.active !== this.island) this.active.dispose()
    this.island.dispose()
    this.mesher.dispose()
    this.gi.dispose()
    this.resizeObserver.disconnect()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  /** Sun/moon direction and colors: from the day-cycle curve, or the static light settings. */
  private updateLight(dt: number): void {
    const light = this.cfg.light
    let dir: [number, number, number]
    let gloom = 0
    if (light.dayCycle) {
      if (light.timeSpeed > 0) light.time = (light.time + light.timeSpeed * dt) % 24
      let st = sampleLight(light.keys, light.time, light.sunAzimuth, light.maxElevation, this.lightState, light.minElevation)
      if (this.adjustLight) st = this.adjustLight(st, light.time)
      gloom = st.gloom
      this.sun.color.copy(st.sun)
      this.sun.intensity = st.sunIntensity
      this.ambient.color.copy(st.sky)
      this.ambient.groundColor.copy(st.ground)
      this.ambient.intensity = st.ambient
      if (this.scene.background instanceof Color) this.scene.background.copy(st.background)
      else this.scene.background = st.background.clone()
      dir = st.dir
      const sky = terrainUniforms.uPuddleSky.value
      // (greyer than the sky: at night its blue is too deep for a mirror)
      const grey = (st.background.r + st.background.g + st.background.b) / 3
      sky[0] = (st.background.r + grey) / 2
      sky[1] = (st.background.g + grey) / 2
      sky[2] = (st.background.b + grey) / 2
      this.skyLight(st)
    } else {
      const az = MathUtils.degToRad(light.sunAzimuth)
      const el = MathUtils.degToRad(light.sunElevation)
      dir = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)]
      this.probe.intensity = 0
    }
    this.placeSun(dir)
    // windows and lamps: lit in the evening outside, always in a room
    const g = this.cfg.render.glow
    glowUniforms.uGlow.value =
      (this.active !== this.island
        ? g.indoor
        : Math.max(lightsOn(light.time, g.on, g.off, g.fade, g.late), gloomLights(gloom, g.gloomFrom, g.gloomFull) * g.gloomy)) * g.intensity
  }

  /** Lamps that shine this frame: plugins add theirs every frame (`api.render.lamp`), the frame forgets them. */
  readonly lamps = new LampList()
  private readonly bulbs: PointLight[] = []
  private readonly lampPick = new Int32Array(8)
  private readonly lampScore = new Float32Array(8)

  /** Real lights for the lamps that matter most where the camera looks (in rooms, as many as the quality level has). */
  private updateLamps(): void {
    const c = this.cfg.render.lamps
    // how many lights there are is part of every lit material's shader: while inside, the count stays
    // the same (unused ones are dark), and on the island there are none
    const want = this.active !== this.island ? Math.min(c.lights, this.lampPick.length) : 0
    while (this.bulbs.length < want) {
      const b = new PointLight(0xffffff, 0, 1, 2)
      b.shadow.bias = -0.003
      b.shadow.normalBias = 0.02
      b.shadow.radius = 3
      // a lamp's light sits inside its own shade: what is that close casts no shadow
      b.shadow.camera.near = 0.5
      b.visible = false
      this.scene.add(b)
      this.bulbs.push(b)
    }
    const t = this.iso.target
    const outdoors = this.active === this.island
    const n = this.lamps.choose(t.x, t.y, t.z, outdoors ? Math.min(c.lights, MAX_LAMPS) : want, this.lampPick, this.lampScore)
    const d = this.lamps.data
    // outdoors they are not lights of the scene but a few numbers the island's materials read (any count, no recompiling)
    const lit = outdoors ? n : 0
    weatherUniforms.uLampCount.value = lit
    for (let i = 0; i < lit; i++) {
      const o = this.lampPick[i]! * LAMP_STRIDE
      const at = weatherUniforms.uLampAt.value
      const color = weatherUniforms.uLampColor.value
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
      b.visible = i < want
      const shadow = i < c.shadows && this.cfg.render.shadows
      if (b.castShadow !== shadow) b.castShadow = shadow
      if (shadow && b.shadow.mapSize.x !== c.shadowSize) {
        b.shadow.mapSize.set(c.shadowSize, c.shadowSize)
        b.shadow.map?.dispose()
        b.shadow.map = null
      }
      if (i >= n) {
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
    this.lamps.clear()
  }

  private sh = new Float32Array(27)
  private skyLook: SkyLook = {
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

  /** The HDR picture's ambient: the whole sky as a light probe instead of the hemisphere light. */
  private skyLight(st: LightState): void {
    const sky = this.cfg.fx.sky
    const on = this.pipeline === 'hdr' && sky.enabled
    // both lights stay in the scene (another light count would recompile every material)
    this.probe.intensity = on ? 1 : 0
    // inside a room the sky outside doesn't show: no horizon colour, no glow, no air
    const outside = this.active === this.island
    if (!on) {
      this.hdr?.setAir(st.background.r, st.background.g, st.background.b, outside)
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
    skySH(l, this.sh)
    const co = this.probe.sh.coefficients
    for (let j = 0; j < 9; j++) co[j]!.set(this.sh[j * 3]!, this.sh[j * 3 + 1]!, this.sh[j * 3 + 2]!)
    if (outside) this.skyReflection(l)
    const air = l.intensity
    this.hdr?.setAir(l.horizon[0] * air, l.horizon[1] * air, l.horizon[2] * air, outside)
    // Soft atmospheric sun shafts: strongest during warm low-elevation golden hour / morning sun outdoors
    const sunElev = st.dir[1]
    const lowSun = Math.max(0, 1 - Math.abs(sunElev - 0.34) / 0.38)
    const shaftStrength = outside && st.sunIntensity > 0.25 ? 0.14 * lowSun * Math.min(1, st.sunIntensity) : 0
    // Project sun direction onto camera right/up for screen-space ray orientation
    const camRight = this.tmpVec.set(1, 0, 0).applyQuaternion(this.iso.camera.quaternion)
    const camUp = this.tmpVec2.set(0, 1, 0).applyQuaternion(this.iso.camera.quaternion)
    const sdx = st.dir[0] * camRight.x + st.dir[1] * camRight.y + st.dir[2] * camRight.z
    const sdy = st.dir[0] * camUp.x + st.dir[1] * camUp.y + st.dir[2] * camUp.z
    this.hdr?.setSunShafts(st.sun.r, st.sun.g, st.sun.b, sdx || 0.7, sdy || 0.7, shaftStrength, styleUniforms.uTime.value)
  }

  /** The sky the water mirrors: a small picture of the same sky, prefiltered (PMREM) for rough reflections. */
  private static readonly SKY_W = 64
  private static readonly SKY_H = 32
  private skyPixels = new Float32Array(Renderer.SKY_W * Renderer.SKY_H * 4)
  private skyHalf = new Uint16Array(Renderer.SKY_W * Renderer.SKY_H * 4)
  private skyPicture = (() => {
    const t = new DataTexture(this.skyHalf, Renderer.SKY_W, Renderer.SKY_H, RGBAFormat, HalfFloatType)
    t.mapping = EquirectangularReflectionMapping
    t.magFilter = LinearFilter
    t.minFilter = LinearFilter
    return t
  })()
  private pmrem: PMREMGenerator | null = null
  private skyEnv: WebGLCubeRenderTarget | null = null
  private skyEnvKey = ''
  private skyEnvAt = -Infinity

  private skyReflection(l: SkyLook): void {
    const wa = this.cfg.render.water
    const wm = this.island.roundWaterMaterial
    if (!wa.reflections) {
      if (wm.envMap) {
        wm.envMap = null
        wm.needsUpdate = true
      }
      return
    }
    // the sky drifts slowly with the time of day: redraw at most every `SKY_EVERY` seconds, and only when it changed
    const now = performance.now() / 1000
    if (now - this.skyEnvAt < Renderer.SKY_EVERY && this.skyEnvKey !== '') return
    const key = skyKey(l)
    if (key === this.skyEnvKey) return
    this.skyEnvKey = key
    this.skyEnvAt = now
    // the picture holds radiance without the ambient's intensity: the water's envMapIntensity scales it
    const px = skyEquirect(l, Renderer.SKY_W, Renderer.SKY_H, this.skyPixels)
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
  private static readonly SKY_EVERY = 0.5

  private tmpVec = new Vector3()
  private tmpVec2 = new Vector3()
  private sunRight = new Vector3()
  private sunUp = new Vector3()
  private sunDir = new Vector3()
  private sunAt = new Vector3()

  /**
   * Point the sun at the picture. The shadow map covers only what is on screen (sharper, and far fewer
   * things to draw into it) and moves in whole texels, so shadows don't crawl while walking.
   */
  private placeSun(dir: [number, number, number]): void {
    const { render, style } = this.cfg
    const half = shadowHalf(this.cull, render.shadowMargin, render.shadowRange)
    const sc = this.sun.shadow.camera
    if (sc.right !== half) {
      sc.left = sc.bottom = -half
      sc.right = sc.top = half
      sc.updateProjectionMatrix()
    }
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
    const at = this.sunAt.copy(this.iso.target)
    const r = at.dot(right)
    const u = at.dot(up)
    at.addScaledVector(right, Math.round(r / texel) * texel - r).addScaledVector(up, Math.round(u / texel) * texel - u)
    this.sun.target.position.copy(at)
    this.sun.position.copy(at).addScaledVector(d, 150)
  }

  private resize(): void {
    this.needsResize = false
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    if (w <= 0 || h <= 0) return
    this.updatePixelRatio() // the pixel budget depends on the window's size
    this.needsResize = false
    const ratio = this.renderer.getPixelRatio()
    if (w === this.last.w && h === this.last.h && ratio === this.last.resizeRatio && this.pipeline === this.last.resizePipe) return
    this.last.w = w
    this.last.h = h
    this.last.resizeRatio = ratio
    this.last.resizePipe = this.pipeline
    this.renderer.setSize(w, h, false)
    const at = this.renderer.domElement.getBoundingClientRect()
    this.glassView.left = at.left
    this.glassView.top = at.top
    // Only resize the active post-processing pipeline so unused MSAA half-float FBOs don't waste VRAM
    if (this.pipeline === 'hdr') this.hdr?.setSize(w, h)
    else if (this.pipeline === 'classic') {
      this.postfx?.setSize(w, h, ratio)
      this.postfx?.apply(this.cfg.style)
    }
    this.iso.resize(w, h)
  }
}

/** A coarse fingerprint of the sky's look: the reflection is redrawn only when it changes visibly. */
/** A room's floor: crisp and level, its outline as straight as its walls. */
function roomLand(m: { subdiv: number; ao: number }): LandParams {
  return { subdiv: m.subdiv, lip: 0.02, lipWidth: 0.2, lean: 0, foot: 0, turf: 0, turfMax: 0, shoreDrop: 0, shoreLean: 0, ao: m.ao }
}

function skyKey(l: SkyLook): string {
  const q = (v: number) => Math.round(v * 64)
  let s = ''
  for (const a of [l.zenith, l.horizon, l.ground, l.sun]) s += `${q(a[0])},${q(a[1])},${q(a[2])};`
  return s + `${q(l.sunDir[0])},${q(l.sunDir[1])},${q(l.sunDir[2])};${q(l.intensity)};${q(l.glow)}`
}
