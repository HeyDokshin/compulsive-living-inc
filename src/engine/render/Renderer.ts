import { WaterHeight } from './waterHeight'
import { LocalWaterWaves, waveMapUniforms } from './LocalWaterWaves'
import { advanceSwell, waterDaylight } from './waterLight'
import { microWidth } from './microBevel'
import { shapeBed, surfaceQuad, type SurfaceEdge } from './surfaceGrid'
import {
  Box3,
  ACESFilmicToneMapping,
  AgXToneMapping,
  AxesHelper,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  GridHelper,
  LinearFilter,
  MathUtils,
  Mesh,
  NeutralToneMapping,
  NoToneMapping,
  RedFormat,
  RGBAFormat,
  Scene,
  Vector3,
  WebGLRenderer,
  type DirectionalLight,
  type HemisphereLight,
  type LightProbe,
} from 'three'
import type { EngineConfig } from '../engineConfig'
import type { Entity, TickContext } from '../types'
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
import type { LightState } from './dayCycle'
import { glowUniforms } from './glow'
import { LitZones } from './litZones'
import type { WaterCharacter } from './waterCharacter'
import type { WaterContact } from './waterField'
import type { LampList } from './lamps'
import type { VoxelWorld } from '../world/VoxelWorld'
import { MesherPool } from '../world/mesher/MesherPool'
import { PostFX } from './PostFX'
import { CloudLayer } from './CloudLayer'
import { CLOUD_PERIOD } from './cloudField'
import { HdrFX } from './HdrFX'
import { GlassPass } from './GlassPass'
import type { GlassView } from './glassShapes'
import { collectGlass, glassLook, glassVars, liquidGlass } from '../ui/glass'
import { FrameGovernor } from './frameGovernor'
import { GpuStats } from './gpuStats'
import { inView, type CullView } from './ViewCull'
import { IrradianceVolume, type GiSettings } from './gi/IrradianceVolume'
import { giUniforms } from './gi/giShader'
import type { GiBox } from './gi/irradiance'
import { stylize, styleUniforms, type StyleOptions } from './style'
import { gustWave } from './wind'
import { LampHorizon } from './lampHorizon'
import { weatherUniforms } from './surfaceWeather'
import { castLand } from '../world/land/cast'
import { buildHillField, HILL_SLICE_PAD, sampleHill, type HillField, type HillPad } from '../world/land/hills'
import type { LandParams } from '../world/land/landMesher'
import { swellAt } from '../world/land/swell'
import { pickThing, type Box3D, type ThingHit } from '../world/pickThing'
import { castCurved, cellUnderSurface, nearestPick, pickCurved, type VoxelHit } from '../world/pick'
import { SceneLighting, type LightingUpdateContext } from './SceneLighting'

/** [x0, z0, x1, z1] or [x0, z0, x1, z1, cellSize] in world units. */
export type SurfaceRect = [number, number, number, number] | [number, number, number, number, number]

interface BlockSurface {
  mesh: Mesh
  blockId: string
  transparent: boolean
  bedY?: number
  cull?: { x: number; y: number; z: number; r: number }
}

/** How far a pick ray reaches (blocks). */
/** A house's own light reaches this far past its walls (blocks): the lamp by the door, the shutters. */
const LIT_MARGIN = 0.75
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
  private readonly waterHeight = new WaterHeight()
  private readonly lampHorizon = new LampHorizon()
  private readonly stopsLamps = (id: number) => id !== 0 && this.atlas.table.kind[id] !== 0 && this.atlas.table.liquid?.[id] !== 1
  readonly lighting: SceneLighting
  get sun(): DirectionalLight {
    return this.lighting.sun
  }
  get ambient(): HemisphereLight {
    return this.lighting.ambient
  }
  /** Light from the whole sky (the HDR picture; the hemisphere light stands in otherwise). */
  get probe(): LightProbe {
    return this.lighting.probe
  }
  get lamps(): LampList {
    return this.lighting.lamps
  }
  get adjustLight(): ((state: LightState, hour: number) => LightState) | undefined {
    return this.lighting.adjustLight
  }
  set adjustLight(fn: ((state: LightState, hour: number) => LightState) | undefined) {
    this.lighting.adjustLight = fn
  }
  get outdoors(): boolean {
    return this.lighting.outdoors
  }
  setOutdoors(on: boolean): void {
    this.lighting.outdoors = on
  }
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
  /** Classic post-processing chain, allocated lazily when active. */
  postfx: PostFX | null = null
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
  private surfaces = new Set<BlockSurface>()
  private palette: VoxelWorld['palette']
  readonly entityRenderer: EntityRenderer
  private unsubBlockers: Array<() => void> = []
  /** What may be pointed at (`pickThing`). */
  private readonly things: Iterable<Entity>
  /** Seed for lawn color patches (set from the world seed). */
  tintSeed = 1
  /** Returns true if a block id is a deck surface (bridges, docks, stages) that stays flat under hills. */
  isDeck: (blockId: string) => boolean = () => false
  private hillField: HillField | null = null
  private hillDirty = true
  private readonly blockerEntities: Iterable<Entity>

  constructor(
    private container: HTMLElement,
    private cfg: EngineConfig,
    entities: Entities,
    private world: VoxelWorld,
    private library: ModelLibrary,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' })
    this.gpu = new GpuStats(this.renderer.getContext() as WebGL2RenderingContext)
    // counted per frame (every pass: shadows, scene, effects), not per render call
    this.renderer.info.autoReset = false
    // asking the driver about errors waits for every shader: only while developing
    this.renderer.debug.checkShaderErrors = import.meta.env?.DEV === true
    container.appendChild(this.renderer.domElement)
    this.iso = new IsoCamera(cfg.camera)
    this.things = entities.world.with('model', 'transform')
    this.lighting = new SceneLighting(this.scene, this.renderer, cfg)

    this.atlas = new BlockAtlas()
    this.island = new ChunkRenderer(world, this.atlas, this.mesher)
    this.active = this.island
    this.scene.add(this.island.group)
    this.palette = world.palette

    // the island's bounced light: blocks and the things that stand in the way (houses, rocks)
    const blockers = entities.world.with('blocker', 'transform')
    this.blockerEntities = blockers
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
    const onBlocker = (e: Entity) => {
      this.gi.boxesChanged()
      const t = e.transform
      const b = e.blocker
      if (!t || !b || (b.w ?? 1) * (b.d ?? 1) <= 1) return
      const iw = this.island.world
      if (t.x >= 0 && t.z >= 0 && t.x < iw.sizeX && t.z < iw.sizeZ) this.hillDirty = true
    }
    this.unsubBlockers.push(
      blockers.onEntityAdded.subscribe(onBlocker),
      blockers.onEntityRemoved.subscribe(onBlocker),
      // (a house that is gone takes its own light with it)
      entities.world.onEntityRemoved.subscribe((e) => this.lit.set(e, null, 0)),
    )

    this.entityRenderer = new EntityRenderer(this.scene, entities, library, world)
    this.entityRenderer.inView = this.island.inView = this.inViewFn
    this.entityRenderer.lift = this.groundLift

    this.resizeObserver = new ResizeObserver(() => {
      this.needsResize = true
    })
    this.resizeObserver.observe(container)
    this.applyConfig()
    this.resize()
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
  useSpace(world: VoxelWorld | null, outdoors = !world): void {
    this.localWaves?.reset()
    if (this.active !== this.island) {
      this.active.dispose()
      this.active.group.removeFromParent()
    }
    this.lighting.outdoors = outdoors
    this.world = world ?? this.island.world
    this.entityRenderer.world = this.world
    this.island.group.visible = !world
    if (!world) {
      this.active = this.island
      return
    }
    const room = new ChunkRenderer(world, this.atlas, this.mesher, this.island)
    const m = this.cfg.interior.mesh
    room.round = roomLand(m)
    room.aoCurve = this.island.aoCurve
    room.inView = this.inViewFn
    this.scene.add(room.group)
    this.active = room
  }

  /** Re-apply config values that are not read every frame. */
  applyConfig(): void {
    const { render, debug } = this.cfg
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
    this.waterHeight.dispose()
    this.lampHorizon.invalidate()
    this.lighting.applyConfig()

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
    this.library.skinned.blending.lean = look.lean
    this.library.skinned.blending.glance = look.glance
    this.library.skinned.blending.sway = look.sway
    this.entityRenderer.turnTime = look.turn
    this.entityRenderer.lodTransition = render.lodTransition
    this.entityRenderer.lodDistance = render.lodDistance
    weatherUniforms.uWetSpecularAA.value = render.wetSpecularAA
    microWidth.value = render.models.microBevel
    this.library.microBevel = microWidth.value > 0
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
            shoreWarp: tr.shoreWarp,
            swell: tr.swell,
            swellScale: tr.swellScale,
            ao: tr.ao,
            edgeWarp: tr.edgeWarp,
            edgeScale: tr.edgeScale,
          }
        : null
    const meshKey = JSON.stringify([curve, tint, maxMerge, round, tr.hills, tr.hillScale, tr.hillCoverage])
    if (meshKey !== this.last.mesh) {
      const styleChanged = !!round !== !!this.island.round
      this.last.mesh = meshKey
      this.island.aoCurve = curve
      this.island.tint = tint
      this.island.maxMerge = maxMerge
      this.island.round = round
      this.hillDirty = true
      this.syncHills(false)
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
    if (snowUniforms.uSnowTrail.value !== tr.snowTrail) this.snowGoneCount++
    snowUniforms.uSnowTrail.value = this.snowLook.thin = tr.snowTrail
    if (snowUniforms.uSnowShelter.value !== tr.snowShelter) this.snowGoneCount++
    snowUniforms.uSnowShelter.value = this.snowLook.sheltered = tr.snowShelter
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
    const wm = this.island.roundWaterMaterial
    wm.roughness = wa.roughness
    wm.envMapIntensity = wa.reflectionStrength
    this.lighting.resetReflections() // redraw the reflected sky
    if (debug.showChunks !== this.last.borders) {
      this.last.borders = debug.showChunks
      this.island.setBorders(debug.showChunks)
    }

    const fx = this.cfg.fx
    const prevPipeline = this.pipeline
    this.pipeline = !style.postfx ? 'none' : fx.pipeline === 'hdr' && HdrFX.supported(this.renderer) ? 'hdr' : 'classic'
    if (this.pipeline === 'hdr' && fx.sky.enabled && fx.sky.cloudMode !== 'off') this.cloudLayer ??= new CloudLayer(this.scene)
    else if (this.cloudLayer) {
      this.cloudLayer.dispose()
      this.cloudLayer = undefined
    }
    const reflect = this.pipeline === 'hdr' && wa.reflections && wa.sceneReflections
    const refract = this.pipeline === 'hdr' && wa.sceneRefraction && this.island.round !== null
    const waves = this.pipeline === 'hdr' && wa.localWaves && this.island.round !== null
    if (waves) this.localWaves ??= new LocalWaterWaves()
    else if (this.localWaves) {
      this.localWaves.dispose()
      this.localWaves = undefined
    }
    const water = this.island.roundWaterMaterial
    const defines = (water.defines ??= {})
    if (!!defines.SCENE_WATER !== reflect) {
      if (reflect) defines.SCENE_WATER = 1
      else delete defines.SCENE_WATER
      water.needsUpdate = true
    }
    if (!!defines.WATER_REFRACTION !== refract) {
      if (refract) defines.WATER_REFRACTION = 1
      else delete defines.WATER_REFRACTION
      water.needsUpdate = true
    }
    if (!!defines.LOCAL_WATER_WAVES !== waves) {
      if (waves) defines.LOCAL_WATER_WAVES = 1
      else delete defines.LOCAL_WATER_WAVES
      water.needsUpdate = true
    }
    if (this.pipeline === 'hdr') {
      if (this.postfx) {
        this.postfx.dispose()
        this.postfx = null
      }
      if (!this.hdr) {
        this.hdr = new HdrFX(this.renderer, this.scene, this.iso.camera, this.sun, water)
        const w = this.container.clientWidth
        const h = this.container.clientHeight
        if (w > 0 && h > 0) this.hdr.setSize(w, h)
        this.needsResize = true
      }
      this.hdr.apply(fx, reflect, refract)
      // the effect pass maps the tones: the scene itself stays linear
      this.renderer.toneMapping = NoToneMapping
      this.renderer.toneMappingExposure = fx.exposure
    } else if (this.pipeline === 'classic') {
      if (this.hdr) {
        this.hdr.dispose()
        this.hdr = null
      }
      if (!this.postfx) {
        this.postfx = new PostFX(this.renderer, this.scene, this.iso.camera)
        const w = this.container.clientWidth
        const h = this.container.clientHeight
        if (w > 0 && h > 0) {
          this.postfx.setSize(w, h, this.renderer.getPixelRatio())
          this.postfx.apply(style)
        }
        this.needsResize = true
      }
      const dense = this.basePixelRatio() > 1.5
      this.postfx.setSamples(dense ? Math.min(render.msaa, render.msaaDense) : render.msaa)
      this.postfx.apply(style)
      this.renderer.toneMapping = { neutral: NeutralToneMapping, agx: AgXToneMapping, aces: ACESFilmicToneMapping, none: NoToneMapping }[style.toneMapping]
      this.renderer.toneMappingExposure = style.exposure
    } else {
      if (this.hdr) {
        this.hdr.dispose()
        this.hdr = null
      }
      if (this.postfx) {
        this.postfx.dispose()
        this.postfx = null
      }
      this.renderer.toneMapping = { neutral: NeutralToneMapping, agx: AgXToneMapping, aces: ACESFilmicToneMapping, none: NoToneMapping }[style.toneMapping]
      this.renderer.toneMappingExposure = style.exposure
    }
    if (this.pipeline !== prevPipeline) this.needsResize = true
    if (!fx.dynamic.enabled && this.governor.scale !== 1) this.governor.reset()
    styleUniforms.uWaterSpeed.value = style.waterSpeed

    if (debug.showGpu && !this.gpuPanel) this.gpuPanel = this.gpu.watch()
    if (!debug.showGpu && this.gpuPanel) (this.gpuPanel(), (this.gpuPanel = null))
    this.gpu.panel = debug.showGpu
    if (debug.showGrid && !this.grid) this.scene.add((this.grid = new GridHelper(256, 256, 0x335566, 0x557788)))
    if (!debug.showGrid && this.grid) (this.grid.removeFromParent(), this.grid.dispose(), (this.grid = undefined))
    if (debug.showAxes && !this.axes) this.scene.add((this.axes = new AxesHelper(4)))
    if (!debug.showAxes && this.axes) (this.axes.removeFromParent(), this.axes.dispose(), (this.axes = undefined))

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
  private lightingCtx?: LightingUpdateContext

  /** Engine system, start of each tick: remember transforms so rendering can interpolate. */
  snapshot(): void {
    this.entityRenderer.snapshot()
  }

  private detailSettings = { bias: 1, max: 16, fade: 0.4 }
  /** Screen (drawing buffer) pixels per block at the current zoom. */
  pixelsPerBlock = 32

  /** What the camera sees, refreshed every frame. */
  private cull: CullView = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 1, halfH: 1, pitch: 1, curvature: 0, margin: 0 }

  private readonly curveCenter = new Vector3()

  private updateCull(): void {
    const c = this.cull
    const f = this.iso.forwardXZ()
    const focus = this.iso.viewTarget
    c.x = focus.x
    c.y = focus.y
    c.z = focus.z
    c.curveOffset = (focus.x - this.curveCenter.x) * f.x + (focus.z - this.curveCenter.z) * f.z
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
  cloudCover = 0
  cloudGround = 8
  readonly cloudOffset = giUniforms.uCloudAt.value
  private cloudLayer?: CloudLayer
  /** How overcast the sky is (0…1): the colours are muted. */
  overcast = 0
  /** How misty it is (0…1): a layer over the ground, drawn by the haze pass. */
  mist = 0
  private mistDrift = 0
  /** Does this picture have a pass for the mist (else whoever wants mist draws it)? */
  get drawsMist(): boolean {
    return this.pipeline === 'hdr' && this.hdr !== null && this.hdr.drawsMist
  }

  render(ctx: TickContext): void {
    const renderStart = performance.now()
    // Dynamic resolution & pending canvas resizes MUST happen BEFORE drawing the frame:
    // calling renderer.setSize() after rendering wipes the WebGL drawing buffer to transparent
    // right before the browser composites it (causing blue background flashes in Safari/WebKit).
    this.govern()
    if (this.needsResize) this.resize()
    // counted from here to the picture's end: this frame's passes only, not icons or pictures drawn in between
    this.renderer.info.reset()
    this.iso.update(ctx.dt)
    // The follow camera can still be catching up after a room exit while a shot is already outdoors.
    this.curveCenter.copy(this.iso.target).lerp(this.iso.shot.target, this.iso.shotWeight)
    this.updateCull()
    if (this.hillDirty) this.syncHills(true)
    this.active.update(this.cull.x, this.cull.z)
    this.entityRenderer.ghosts = this.iso.shotWeight < 0.5
    this.entityRenderer.linearGhosts = this.pipeline === 'hdr'
    this.entityRenderer.focusX = this.curveCenter.x
    this.entityRenderer.focusZ = this.curveCenter.z
    this.entityRenderer.lamps = this.lamps
    const outdoors = this.lighting.outdoors
    const onIsland = this.active === this.island
    this.lit.update(ctx.dt, this.cfg.render.glow.switch)
    glowUniforms.uLitZone.value = this.lit.data
    this.entityRenderer.lit = this.lit
    glowUniforms.uLitZones.value = outdoors && onIsland ? this.lit.count : 0
    waterUniforms.uWaterMapOn.value = this.waterMapTexture && onIsland ? 1 : 0
    this.entityRenderer.lampGlow = outdoors ? glowUniforms.uGlow.value / Math.max(1e-3, this.cfg.render.glow.intensity) : 0

    const d = this.cfg.render.detail
    const ppb = this.renderer.domElement.height / Math.max(1e-3, this.iso.halfHeight * 2)
    this.pixelsPerBlock = ppb
    // characters are 12 voxels per block
    // Set the zoom ceiling first. Per-rig distance limits must survive cache pruning.
    this.library.updateFur(ppb / 12)
    this.entityRenderer.render(ctx)
    this.active.cull()
    // layers, not `visible`: the owner decides whether a surface is shown at all
    for (const s of this.surfaces) if (s.cull) s.mesh.layers.mask = inView(this.cull, s.cull.x, s.cull.y, s.cull.z, s.cull.r) ? 1 : 0
    if (this.detail && !this.active.round) {
      this.detailSettings.bias = d.bias
      this.detailSettings.max = d.enabled ? 2 ** Math.floor(Math.log2(d.max)) : 16
      this.detailSettings.fade = d.fade
      this.detail.update(ppb, this.detailSettings, ctx.dt)
    }
    const lc = (this.lightingCtx ??= {
      dt: ctx.dt,
      cull: this.cull,
      target: this.iso.target,
      cameraQuat: this.iso.camera.quaternion,
      pipeline: this.pipeline,
      hdr: this.hdr,
      waterMaterial: this.island.roundWaterMaterial,
    })
    lc.dt = ctx.dt
    lc.pipeline = this.pipeline
    lc.hdr = this.hdr
    lc.waterMaterial = this.island.roundWaterMaterial
    this.lighting.update(lc)
    terrainUniforms.uDaylight.value = this.cfg.light.dayCycle ? waterDaylight(this.cfg.light.time) : 1
    const liquid = this.atlas.table.liquid
    const litWater =
      onIsland &&
      outdoors &&
      liquid &&
      this.world.sizeX > 0 &&
      this.world.sizeZ > 0 &&
      this.cfg.render.weatherDetail >= 2 &&
      terrainUniforms.uCaustics.value > 0 &&
      terrainUniforms.uDaylight.value > 0
    weatherUniforms.uHasWaterHeight.value = litWater ? 1 : 0
    weatherUniforms.uWaterHeight.value = litWater ? this.waterHeight.update(this.world, liquid) : null
    const occlusion = onIsland && outdoors && this.cfg.render.shadows && this.cfg.render.weatherDetail > 0 ? this.cfg.render.lamps.occlusion : 0
    weatherUniforms.uLampOcclusion.value = occlusion
    if (occlusion > 0 && weatherUniforms.uLampCount.value > 0) {
      this.lampHorizon.update(this.world, this.blockerEntities, this.stopsLamps, weatherUniforms.uLampAt.value, weatherUniforms.uLampCount.value)
      weatherUniforms.uLampHorizon.value = this.lampHorizon.texture
    }
    this.active.cullShadows(this.sun)
    // bounced light on the island only (rooms, icons and other pictures keep theirs)
    if (onIsland) this.gi.update(ctx.dt, this.lighting.sunDir, this.giSettings)
    const at = giUniforms.uCloudAt.value
    const drift = ctx.dt * styleUniforms.uWind.value
    at.set(at.x + drift, at.y + drift * 0.35)
    if (this.cloudLayer) {
      at.x %= CLOUD_PERIOD
      at.y %= CLOUD_PERIOD
    }
    giUniforms.uClouds.value = outdoors && (onIsland || !this.cloudLayer) ? this.clouds : 0
    const strength = 1 - (outdoors ? this.overcast * this.cfg.style.overcastMute : 0)
    if (this.pipeline === 'hdr') this.hdr?.mute(strength)
    else if (this.pipeline === 'classic') this.postfx?.mute(strength, this.cfg.style)
    giUniforms.uGIOn.value = onIsland && this.giSettings.enabled && this.gi.ready ? 1 : 0
    weatherUniforms.uWeatherOn.value = outdoors ? 1 : 0
    this.gi.setSun(this.sun.color, this.sun.intensity, this.giSettings.bounce)
    if (this.grid) this.grid.position.set(Math.round(this.iso.target.x), Math.round(this.iso.target.y) + 0.01, Math.round(this.iso.target.z))

    styleUniforms.uFoliageLight.value = onIsland && this.pipeline === 'hdr' ? this.cfg.render.vegetation.foliageLight : 0
    advanceSwell(terrainUniforms.uSwellOffset.value, ctx.dt, styleUniforms.uWind.value)
    styleUniforms.uTime.value += ctx.dt
    styleUniforms.uCurve.value = this.cfg.style.curvature
    styleUniforms.uCurveCenter.value.copy(this.curveCenter)
    const f = this.iso.forwardXZ()
    styleUniforms.uCurveDir.value.set(f.x, f.z)
    this.gpu.begin()
    if (onIsland) this.localWaves?.update(this.renderer, ctx.dt, this.curveCenter.x, this.curveCenter.z)
    if (this.cloudLayer) {
      if (onIsland && outdoors && this.scene.background instanceof Color) {
        const sky = this.cfg.fx.sky
        this.cloudLayer.draw(
          this.renderer,
          this.iso,
          styleUniforms.uCurveDir.value,
          this.cfg.style.curvature,
          this.cloudGround + sky.cloudAltitude,
          this.cloudCover,
          this.lighting,
          this.scene.background,
          sky.cloudMode === 'layers',
        )
      } else this.cloudLayer.hide()
    }
    if (this.pipeline === 'hdr' && this.hdr) {
      this.hdr.setIsland(onIsland)
      this.hdr.focus.copy(this.iso.target)
      this.mistDrift += ctx.dt * styleUniforms.uWind.value * this.cfg.fx.mist.drift
      this.hdr.setMist(this.mist, this.mistDrift)
      this.hdr.render(ctx.dt)
    } else if (this.pipeline === 'classic' && this.postfx) {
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

  private warming: Promise<void> | null = null
  /** Compile every material of the scene now (in the background where the browser can) instead of on first sight. */
  warmUp(): Promise<void> {
    if (this.warming) return this.warming
    const target = this.renderer.getRenderTarget()
    if (this.pipeline === 'hdr' && this.hdr) this.renderer.setRenderTarget(this.hdr.sceneTarget)
    else if (this.pipeline === 'classic' && this.postfx) this.renderer.setRenderTarget(this.postfx.sceneTarget)
    const done = this.renderer.compileAsync(this.scene, this.iso.camera)
    this.renderer.setRenderTarget(target)
    const run = done.then(
      () => undefined,
      (e) => {
        throw e
      },
    )
    this.warming = run.finally(() => {
      if (this.warming === run) this.warming = null
    })
    return this.warming
  }

  private pickOrigin = new Vector3()
  private pickDir = new Vector3()

  /** The voxel under a screen point (client pixels), corrected for world curvature. */
  private snowLook: SnowLook = { snow: 0, depth: 0, edge: 0.05 }
  /** Island cells (x + z · sizeX) whose surface a plugin draws itself (`render.setFlat`). */
  private _flat: ReadonlySet<number> | null = null
  get flat(): ReadonlySet<number> | null {
    return this._flat
  }
  set flat(cells: ReadonlySet<number> | null) {
    if (this._flat === cells) return
    this._flat = cells
    this.hillDirty = true
  }
  private isFlat(x: number, z: number): boolean {
    return this._flat !== null && this._flat.has(Math.floor(x) + Math.floor(z) * this.island.world.sizeX)
  }
  /** Mark the smooth small-hill field for rebuilding (world regenerated, water edited, building moved). */
  hillsChanged(): void {
    this.hillDirty = true
  }
  /** Rebuild the smooth small-hill field from current world water, building pads, and flat cells. */
  syncHills(markChunks: boolean): void {
    this.hillDirty = false
    const tr = this.cfg.render.terrain
    const world = this.island.world
    if (!this.island.round || tr.hills <= 0 || world.sizeX <= 0 || world.sizeZ <= 0) {
      if (this.hillField !== null) {
        this.hillField = this.island.hills = null
        if (markChunks) this.island.remeshAll()
      }
      return
    }
    const { sizeX, sizeZ, height } = world
    const pads: HillPad[] = []
    for (const e of this.blockerEntities) {
      const b = e.blocker
      const t = e.transform
      if (!b || !t) continue
      const w = b.w ?? 1
      const d = b.d ?? 1
      if (w * d <= 1) continue
      const x0 = Math.floor(t.x - w / 2 + 0.001)
      const z0 = Math.floor(t.z - d / 2 + 0.001)
      const x1 = x0 + w
      const z1 = z0 + d
      if (x1 <= 0 || z1 <= 0 || x0 >= sizeX || z0 >= sizeZ) continue
      pads.push({ x0, z0, x1, z1 })
    }
    if (this._flat) {
      for (const idx of this._flat) {
        const cx = idx % sizeX
        const cz = (idx / sizeX) | 0
        pads.push({ x0: cx, z0: cz, x1: cx + 1, z1: cz + 1, margin: 1.0, apron: 2.2 })
      }
    }
    const liquid = this.atlas.table.liquid
    const deckCache = new Map<number, boolean>()
    const isDeckNum = (num: number): boolean => {
      let ok = deckCache.get(num)
      if (ok === undefined) {
        ok = this.isDeck(world.palette.id(num))
        deckCache.set(num, ok)
      }
      return ok
    }
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        if (this._flat?.has(x + z * sizeX)) continue
        for (let y = height - 1; y >= 0; y--) {
          const num = world.get(x, y, z)
          if (!num) continue
          if (liquid !== undefined && num < liquid.length && liquid[num] === 1) break
          if (isDeckNum(num)) pads.push({ x0: x, z0: z, x1: x + 1, z1: z + 1, margin: 1.0, apron: 2.2 })
          break
        }
      }
    }
    const isWater = (x: number, z: number): boolean => {
      for (let y = height - 1; y >= 0; y--) {
        const num = world.get(x, y, z)
        if (!num) continue
        return liquid !== undefined && num < liquid.length && liquid[num] === 1
      }
      return true
    }
    const prev = this.hillField
    const next = buildHillField({
      sizeX,
      sizeZ,
      isWater,
      pads,
      params: { height: tr.hills, scale: tr.hillScale, coverage: tr.hillCoverage, seed: this.tintSeed },
    })
    this.hillField = this.island.hills = next
    if (!markChunks) return
    if (!prev || prev.sizeX !== next.sizeX || prev.sizeZ !== next.sizeZ) {
      this.island.remeshAll()
      return
    }
    const FW = sizeX + 1
    for (let cz = 0; cz < world.chunksZ; cz++) {
      for (let cx = 0; cx < world.chunksX; cx++) {
        const minX = Math.max(0, cx * 16 - HILL_SLICE_PAD)
        const maxX = Math.min(sizeX, (cx + 1) * 16 + HILL_SLICE_PAD)
        const minZ = Math.max(0, cz * 16 - HILL_SLICE_PAD)
        const maxZ = Math.min(sizeZ, (cz + 1) * 16 + HILL_SLICE_PAD)
        let changed = false
        for (let vz = minZ; vz <= maxZ && !changed; vz++) {
          const row = vz * FW
          for (let vx = minX; vx <= maxX; vx++) {
            const i = row + vx
            if (Math.abs(prev.heights[i]! - next.heights[i]!) > 1e-4) {
              changed = true
              break
            }
          }
        }
        if (changed) world.dirty.add(world.chunkIndex(cx, cz))
      }
    }
  }
  /**
   * How far the drawn ground lies above the blocks' tops at world (x, z): its swells, smooth small hills,
   * and the snow's slabs on the island (0 in rooms, with flat blocks, and without snow).
   */
  readonly groundLift = (x: number, z: number): number => {
    if (this.world !== this.island.world || !this.island.round || this.isFlat(x, z)) return 0
    if (this.hillDirty) this.syncHills(true)
    const tr = this.cfg.render.terrain
    return this.snowDepthAt(x, z) + swellAt(x, z, tr.swell, tr.swellScale) + (this.hillField ? sampleHill(this.hillField, x, z) : 0)
  }
  /** How deep the snow lies at world (x, z) (blocks). */
  readonly snowDepthAt = (x: number, z: number): number => {
    if (this.world !== this.island.world || !this.island.round || this.isFlat(x, z)) return 0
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

  /** The ray under a screen point, into `pickOrigin` and `pickDir`. */
  private aim(clientX: number, clientY: number): void {
    const r = this.renderer.domElement.getBoundingClientRect()
    const nx = ((clientX - r.left) / r.width) * 2 - 1
    const ny = -((clientY - r.top) / r.height) * 2 + 1
    const cam = this.iso.camera
    this.pickOrigin.copy(cam.position)
    this.pickDir.set(nx, ny, 0.5).unproject(cam).sub(this.pickOrigin).normalize()
  }

  private pickCurve() {
    return { k: this.cfg.style.curvature, center: this.curveCenter, forward: this.iso.forwardXZ() }
  }

  private readonly viewBox = new Box3()
  /** How much room a thing takes: people a body's, what is in the way of walkers its footprint. */
  private readonly thingBox = (e: Entity, out: Box3D): boolean => {
    const t = e.transform!
    if (!this.entityRenderer.visibleAt(t.x, t.z)) return false
    const view = e.view
    const person = !!view && (!!view.userData.skinned || !!view.userData.rig)
    if (!person && !e.blocker) return false
    const body = this.cfg.render.pickBody
    const w = person ? body.radius : (e.blocker?.round ?? (e.blocker?.w ?? 1) / 2)
    const d = person ? body.radius : (e.blocker?.round ?? (e.blocker?.d ?? 1) / 2)
    out.x0 = t.x - w
    out.x1 = t.x + w
    out.z0 = t.z - d
    out.z1 = t.z + d
    out.y0 = t.y
    out.y1 = t.y + (person ? body.height : (e.blocker?.h ?? 3))
    return true
  }

  /** A mailbox is thinner and lower than its cell: no further than its model goes (what is drawn in batches has none here). */
  private readonly fitThing = (e: Entity, box: Box3D): void => {
    const view = e.view
    if (!view || view.userData.skinned || view.userData.rig) return
    const v = this.viewBox.setFromObject(view)
    if (v.isEmpty()) return
    box.x0 = Math.max(box.x0, v.min.x)
    box.x1 = Math.min(box.x1, v.max.x)
    box.y1 = Math.min(box.y1, v.max.y)
    box.z0 = Math.max(box.z0, v.min.z)
    box.z1 = Math.min(box.z1, v.max.z)
  }

  /** The thing or person under a screen point in front of the ground hit `within` away, of those `wants` says yes to. */
  pickThing(clientX: number, clientY: number, within: number, wants: (hit: ThingHit) => boolean): ThingHit | null {
    this.aim(clientX, clientY)
    return pickThing(this.things, this.pickOrigin, this.pickDir, { within, curve: this.pickCurve(), boxOf: this.thingBox, fit: this.fitThing, wants })
  }

  pick(clientX: number, clientY: number): VoxelHit | null {
    this.aim(clientX, clientY)
    const o = this.pickOrigin
    const d = this.pickDir
    const curve = this.pickCurve()
    const voxel = pickCurved(o, d, this.pickHit, PICK_REACH, curve)
    if (!this.cfg.render.terrain.smoothPick || !this.active.round) return voxel
    const ground = castCurved(
      o,
      d,
      (from) => {
        const top = this.world.height
        let h = castLand(from, d, this.landHit, top, PICK_REACH)
        // the ground swells, small hills rise, and snow lies on it: meet the raised surface (as the curve is met)
        for (let it = 0; it < 2 && h; it++) {
          const lift = this.groundLift(h.point.x, h.point.z)
          if (lift <= 0) break
          const next = castLand({ x: from.x, y: from.y - lift, z: from.z }, d, this.landHit, top, PICK_REACH)
          if (!next) break
          h = next
        }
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
  createBlockSurface(blockId: string, rects: SurfaceRect[], y: number, transparent: boolean, cull = false, depth = 0, edge?: SurfaceEdge): Mesh {
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    // Each rect is split into cells (5th value, default: one quad) so vertex effects such as
    // world curvature can bend it smoothly.
    for (const [x0, z0, x1, z1, cell] of rects) {
      const step = cell && cell > 0 ? cell : Math.max(x1 - x0, z1 - z0)
      // Index the samples so fractional cell sizes neither accumulate drift nor grow a sliver at the far edge.
      const nx = Math.ceil((x1 - x0) / step - 1e-9)
      const nz = Math.ceil((z1 - z0) / step - 1e-9)
      for (let cz = 0; cz < nz; cz++) {
        for (let cx = 0; cx < nx; cx++) {
          const ax = x0 + cx * step
          const az = z0 + cz * step
          const bx = cx + 1 === nx ? x1 : x0 + (cx + 1) * step
          const bz = cz + 1 === nz ? z1 : z0 + (cz + 1) * step
          surfaceQuad(pos, uv, idx, ax, az, bx, bz, y, edge)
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
    const entry: BlockSurface = { mesh, blockId, transparent }
    if (!transparent && depth > 0) entry.bedY = y
    this.updateSurfaceTiles(entry)
    if (cull) {
      geo.computeBoundingSphere()
      const b = geo.boundingSphere!
      entry.cull = { x: b.center.x, y: b.center.y, z: b.center.z, r: b.radius }
    }
    this.surfaces.add(entry)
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
      this.snowLook.trail = null
      this.snowGoneCount++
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
    this.snowLook.trail = { ...map, originX: this.island.world.originX, originZ: this.island.world.originZ }
    this.snowGoneCount++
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

  private shelterTexture: DataTexture | null = null
  /** Houses whose windows and lamps have a light of their own. */
  private readonly lit = new LitZones()

  /** Dim a house's windows and lamps to `k` of the hour's light (1: as usual; null: the house is gone). */
  setLit(e: Entity, k: number | null): void {
    const b = e.blocker
    this.lit.set(e, k, Math.max(b?.w ?? 1, b?.d ?? 1) / 2 + LIT_MARGIN)
  }

  /** Ground the crowns shelter (see the plugin API's `render.setShelter`). */
  setShelter(map: { sizeX: number; sizeZ: number; data: Uint8Array } | null): void {
    const u = terrainUniforms
    const t = this.shelterTexture
    if (!map) {
      t?.dispose()
      this.shelterTexture = null
      u.uShelterMap.value = null
      u.uShelterOn.value = 0
      this.snowLook.shelter = null
      this.snowGoneCount++
      return
    }
    if (!t || t.image.data !== map.data || t.image.width !== map.sizeX || t.image.height !== map.sizeZ) {
      t?.dispose()
      const tex = new DataTexture(map.data, map.sizeX, map.sizeZ, RedFormat)
      tex.magFilter = LinearFilter
      tex.minFilter = LinearFilter
      tex.unpackAlignment = 1
      tex.needsUpdate = true
      this.shelterTexture = tex
      u.uShelterMap.value = tex
    }
    // the island's, even while a room is shown
    u.uShelterOrigin.value = [this.island.world.originX, this.island.world.originZ]
    u.uShelterSize.value = [map.sizeX, map.sizeZ]
    u.uShelterOn.value = 1
    // (the snow lies thinner there: what stands in it is looked at again)
    this.snowLook.shelter = { ...map, originX: this.island.world.originX, originZ: this.island.world.originZ }
    this.snowGoneCount++
  }

  private waterMapTexture: DataTexture | null = null
  private shoreMapTexture: DataTexture | null = null
  private contactMapTexture: DataTexture | null = null
  private localWaves?: LocalWaterWaves

  waterImpulse(x: number, z: number, radius: number, strength: number, heading?: number): void {
    if (this.active === this.island) this.localWaves?.add(x, z, radius, strength, heading)
  }

  /** Upload the flow, shoreline and obstacle fields together. Reuse storage across terrain edits. */
  setWaterCharacter(map: WaterCharacter | null): void {
    const upload = (previous: DataTexture | null, data: Uint8Array | undefined, width: number, height: number, red = false, linear = true) => {
      if (!data || width <= 0 || height <= 0) {
        previous?.dispose()
        return null
      }
      if (previous?.image.width === width && previous.image.height === height) {
        previous.image.data = data
        previous.needsUpdate = true
        return previous
      }
      previous?.dispose()
      const tex = new DataTexture(data, width, height, red ? RedFormat : RGBAFormat)
      if (linear) tex.magFilter = tex.minFilter = LinearFilter
      tex.unpackAlignment = 1
      tex.needsUpdate = true
      return tex
    }
    const res = map?.resolution ?? 1,
      sx = map?.sizeX ?? 0,
      sz = map?.sizeZ ?? 0
    const u = waterUniforms
    u.uWaterMap.value = this.waterMapTexture = upload(this.waterMapTexture, map?.data, sx * res, sz * res)
    u.uShoreMap.value = this.shoreMapTexture = upload(this.shoreMapTexture, map?.shore, sx, sz, false, false)
    u.uContactMap.value = this.contactMapTexture = upload(this.contactMapTexture, map?.contact, sx * res, sz * res, true)
    u.uHasShore.value = this.shoreMapTexture ? 1 : 0
    waveMapUniforms.hasWaveMask.value = map?.waveMask ? 1 : 0
    waveMapUniforms.seaLevel.value = map?.seaLevel ?? 0
    u.uHasContact.value = this.contactMapTexture ? 1 : 0
    if (!map) {
      u.uWaterMapOn.value = 0
      this.setWaterContact(null)
      this.localWaves?.reset()
      return
    }
    u.uWaterMapOrigin.value = [this.island.world.originX, this.island.world.originZ]
    u.uWaterMapSize.value = [sx, sz]
    u.uContactTexel.value = [1 / (sx * res), 1 / (sz * res)]
  }

  setWaterContact(contact: WaterContact | null) {
    const u = waterUniforms
    if (!contact || !Number.isFinite(contact.x + contact.y + contact.z + contact.radius + contact.strength)) {
      u.uBobberContactStrength.value = 0
      return
    }
    const at = u.uBobberContact.value
    at[0] = contact.x
    at[1] = contact.y
    at[2] = contact.z
    at[3] = Math.max(0, contact.radius)
    u.uBobberContactStrength.value = MathUtils.clamp(contact.strength, 0, 1)
  }

  shelterChanged(): void {
    if (this.shelterTexture) this.shelterTexture.needsUpdate = true
    this.snowGoneCount++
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

  private updateSurfaceTiles(s: BlockSurface): void {
    const table = this.atlas.table
    const t = table.tiles
    const num = this.palette.peek(s.blockId)
    const base = num !== undefined && (num * 6 + 2) * 4 + 3 < t.length ? (num * 6 + 2) * 4 : 8
    const attr = s.mesh.geometry.getAttribute('tile') as BufferAttribute
    for (let i = 0; i < attr.count; i++) attr.setXYZW(i, t[base]!, t[base + 1]!, t[base + 2]!, t[base + 3]!)
    attr.needsUpdate = true
    // the rounded island: the block's own color and detail instead of the pixel tile (water is white: the shader colors it)
    const round = !!this.island.round
    const geo = s.mesh.geometry
    if (s.bedY !== undefined) {
      const pos = geo.getAttribute('position')
      const normal = geo.getAttribute('normal')
      const tr = this.cfg.render.terrain
      shapeBed(pos.array as Float32Array, normal.array as Float32Array, s.bedY, round ? tr.swell : 0, tr.swellScale)
      pos.needsUpdate = normal.needsUpdate = true
      if (s.cull) {
        geo.computeBoundingSphere()
        const b = geo.boundingSphere!
        s.cull = { x: b.center.x, y: b.center.y, z: b.center.z, r: b.radius }
      }
    }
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
    for (const u of this.unsubBlockers) u()
    this.unsubBlockers.length = 0
    this.postfx?.dispose()
    this.postfx = null
    this.hdr?.dispose()
    this.hdr = null
    this.glass.dispose()
    liquidGlass.value = false
    this.cloudLayer?.dispose()
    this.localWaves?.dispose()
    this.localWaves = undefined
    this.waterHeight.dispose()
    weatherUniforms.uWaterHeight.value = null
    this.lampHorizon.texture.dispose()
    weatherUniforms.uLampHorizon.value = null
    this.lighting.dispose()
    this.entityRenderer.dispose()
    this.detail?.dispose()
    this.wearTexture?.dispose()
    this.wearTexture = null
    this.shelterTexture?.dispose()
    this.setWaterCharacter(null)
    this.shelterTexture = null
    this.snowGoneTexture?.dispose()
    this.snowGoneTexture = null
    this.grid?.removeFromParent()
    this.grid?.dispose()
    this.grid = undefined
    this.axes?.removeFromParent()
    this.axes?.dispose()
    this.axes = undefined
    for (const s of this.surfaces) {
      s.mesh.removeFromParent()
      s.mesh.geometry.dispose()
    }
    this.surfaces.clear()
    if (this.active !== this.island) this.active.dispose()
    this.island.dispose()
    this.atlas.dispose()
    this.mesher.dispose()
    this.gi.dispose()
    this.resizeObserver.disconnect()
    this.renderer.dispose()
    this.renderer.domElement.remove()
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

/** A room's floor: crisp and level, its outline as straight as its walls. */
function roomLand(m: { subdiv: number; ao: number }): LandParams {
  return { subdiv: m.subdiv, lip: 0.02, lipWidth: 0.2, lean: 0, foot: 0, turf: 0, turfMax: 0, shoreDrop: 0, shoreLean: 0, ao: m.ao }
}
