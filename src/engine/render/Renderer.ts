import { meterPasses, type FrameCost, type FrameCostReport } from './FrameCost'
import type { SceneUniforms } from './SceneUniforms'
import { type Material, Color, Scene, Vector3, WebGLRenderer, type DirectionalLight, type Mesh, type Object3D } from 'three'
import type { EngineConfig } from '../engineConfig'
import { MistPools } from './MistPools'
import type { Entity, TickContext } from '../types'
import type { Entities } from '../ecs/Entities'
import type { ModelLibrary } from '../models/ModelLibrary'
import { EntityRenderer } from './EntityRenderer'
import { HEAD_GOES } from './ownHead'
import { IsoCamera } from './IsoCamera'
import type { AtlasDetail } from './AtlasDetail'
import { BlockAtlas } from './BlockAtlas'
import { BlockSurfaces, type SurfaceRect } from './BlockSurfaces'
import { ChunkRenderer } from './ChunkRenderer'
import type { LightState } from './dayCycle'
import { DebugHelpers } from './DebugHelpers'
import { DrawnGround } from './DrawnGround'
import { GroundCover } from './GroundCover'
import { IslandHills } from './IslandHills'
import { LIT_MARGIN, LitZones } from './litZones'
import { WaterMaps } from './WaterMaps'
import { advanceSwell } from './waterLight'
import { WeatherLight } from './WeatherLight'
import type { LampList } from './lamps'
import type { VoxelWorld } from '../world/VoxelWorld'
import { MesherPool } from '../world/mesher/MesherPool'
import type { PostFX } from './PostFX'
import { IslandSky } from './frameSky'
import type { HdrFX } from './HdrFX'
import { HudGlass } from './HudGlass'
import { FrameGovernor } from './frameGovernor'
import { applyPipeline, canvasAntialias, compileScene, pipelineFor, rehearsalOf, Resolution, type Pipeline } from './framePipeline'
import { GpuStats } from './gpuStats'
import { aimCull, inView, rollOf, type CullView } from './ViewCull'
import { blockerBoxes } from './gi/boxes'
import { IrradianceVolume, type GiSettings } from './gi/IrradianceVolume'
import { applyCharacterLook, applyGiConfig, applyTerrainLook, applyWaterLook, defaultGiSettings, islandMeshLook, roomLand } from './look'
import { Pictures } from './Pictures'
import { ScenePicker } from './ScenePicker'
import { drawsPicture } from './shownIn'
import { Sighting } from './Sighting'
import { placeMoss, showLeaves, stylize, type StyleOptions } from './style'
import type { SurfaceEdge } from './surfaceGrid'
import type { ThingHit } from '../world/pickThing'
import type { VoxelHit } from '../world/pick'
import { SceneLighting, type LightingUpdateContext } from './SceneLighting'

export type { SurfaceRect } from './BlockSurfaces'

/** three.js scene, lights + day cycle, iso camera, voxel chunks, and the `model` → `view` sync for entities. */
export class Renderer {
  readonly scene = new Scene()
  readonly renderer: WebGLRenderer
  readonly iso: IsoCamera
  private readonly weather: WeatherLight
  readonly lighting: SceneLighting
  get sun(): DirectionalLight {
    return this.lighting.sun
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
  private readonly debug = new DebugHelpers()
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
  readonly gi: IrradianceVolume
  private readonly giSettings: GiSettings = defaultGiSettings()
  private active: ChunkRenderer
  readonly mesher = new MesherPool()
  /** Classic post-processing chain, allocated lazily when active. */
  postfx: PostFX | null = null
  /** The HDR picture, made the first time it is asked for (and only where the device can draw it). */
  hdr: HdrFX | null = null
  private readonly glass = new HudGlass()
  /** How the frame is drawn now: straight to the screen, the light chain, or the HDR picture. */
  pipeline: Pipeline = 'classic'
  /** Dynamic resolution: the render scale follows the frame time. */
  readonly governor = new FrameGovernor()
  /** The GPU's time per frame (`stats-gl`): the debug panel and the `profile` command. */
  readonly gpu: GpuStats
  /** The GPU does not keep up ('slow': fewer pixels would help), or not even at the smallest render scale ('drop': a lower quality would). */
  onTooSlow?: (verdict: 'slow' | 'drop') => void
  private readonly surfaces: BlockSurfaces
  readonly entityRenderer: EntityRenderer
  private unsubBlockers: Array<() => void> = []
  /** Seed for lawn color patches (set from the world seed). */
  tintSeed = 1
  /** Returns true if a block id is a deck surface (bridges, docks, stages) that stays flat under hills. */
  isDeck: (blockId: string) => boolean = () => false
  private readonly hills: IslandHills
  /** Worn paths, snow and puddles on the island's ground (the plugin API's `render.ground.mask`). */
  readonly cover: GroundCover
  readonly ground: DrawnGround
  /** The island water's flow, shore and contact maps. */
  readonly water: WaterMaps
  readonly picker: ScenePicker
  /** Makes a room ready to be drawn while one is outside. */
  readonly rehearsal: ReturnType<typeof rehearsalOf>
  readonly resolution: Resolution
  /** What of the island's thousands of small things is in the picture, and their drawing. */
  readonly sighting: Sighting

  constructor(
    /** What every material of this picture shares (the library's materials are made from the same set). */
    readonly uniforms: SceneUniforms,
    private container: HTMLElement,
    private cfg: EngineConfig,
    entities: Entities,
    private world: VoxelWorld,
    private library: ModelLibrary,
  ) {
    this.renderer = new WebGLRenderer({ antialias: canvasAntialias(cfg.style), stencil: true, powerPreference: 'high-performance' })
    this.gpu = new GpuStats(this.renderer.getContext() as WebGL2RenderingContext)
    // counted per frame (every pass: shadows, scene, effects), not per render call
    this.renderer.info.autoReset = false
    this.cost = meterPasses(this.renderer, this.scene, this.gpu.passes)
    // asking the driver about errors waits for every shader: only while developing
    this.renderer.debug.checkShaderErrors = import.meta.env?.DEV === true
    container.appendChild(this.renderer.domElement)
    this.iso = new IsoCamera(cfg.camera)
    drawsPicture(this.iso.camera)
    this.lighting = new SceneLighting(uniforms, this.scene, this.renderer, cfg)
    this.sky = new IslandSky(uniforms, this.scene)

    this.atlas = new BlockAtlas()
    this.island = new ChunkRenderer(uniforms, world, this.atlas, this.mesher)
    this.active = this.island
    this.scene.add(this.island.group)

    // the island's bounced light: blocks and the things that stand in the way (houses, rocks)
    const blockers = entities.world.with('blocker', 'transform')
    this.weather = new WeatherLight(uniforms, this.atlas, cfg, blockers)
    this.hills = new IslandHills(this.island, this.atlas, blockers)
    this.cover = new GroundCover(uniforms, this.island, this.atlas, world.palette)
    this.ground = new DrawnGround({
      island: this.island,
      hills: this.hills,
      syncHills: () => this.syncHills(true),
      cover: this.cover,
      isDeck: (id) => this.isDeck(id),
    })
    this.water = new WaterMaps(uniforms, this.island)
    this.sighting = new Sighting(this.scene, this.atlas, (id) => this.isDeck(id))
    this.surfaces = new BlockSurfaces(this.island, this.atlas, world.palette, cfg)
    this.resolution = new Resolution(this.renderer, container, cfg, this.governor, this.gpu)
    this.gi = new IrradianceVolume(
      uniforms,
      world,
      () => this.atlas.table,
      () => blockerBoxes(blockers),
    )
    this.lighting.bounce = this.gi.lamps
    const onBlocker = (e: Entity) => {
      this.gi.boxesChanged()
      this.hills.blockerChanged(e)
    }
    this.unsubBlockers.push(
      blockers.onEntityAdded.subscribe(onBlocker),
      blockers.onEntityRemoved.subscribe(onBlocker),
      // (a house that is gone takes its own light with it)
      entities.world.onEntityRemoved.subscribe((e) => this.lit.set(e, null, 0)),
    )

    this.entityRenderer = new EntityRenderer(uniforms, this.scene, entities, library, world)
    this.entityRenderer.inView = this.island.inView = this.inView
    this.entityRenderer.lift = this.groundLift
    this.entityRenderer.stand = this.ground.stand
    this.entityRenderer.landed = this.ground.tread
    this.picker = new ScenePicker(
      {
        dom: this.renderer.domElement,
        iso: this.iso,
        cfg,
        atlas: this.atlas,
        entities: this.entityRenderer,
        things: entities.world.with('model', 'transform'),
        curveCenter: this.curveCenter,
        curvature: () => this.cull.curvature,
        round: () => !!this.active.round,
        groundLift: this.groundLift,
      },
      world,
    )

    this.rehearsal = rehearsalOf(this, this.renderer, this.scene, () => this.iso.camera, this.lighting, library)
    this.resizeObserver = new ResizeObserver(() => void (this.needsResize = true))
    this.resizeObserver.observe(container)
    this.applyConfig()
    this.resize()
  }

  readonly inView = (x: number, y: number, z: number, r: number) => inView(this.cull, x, y, z, r)

  /** The same, exactly, for the picture and the shadow maps apart (`Shown`); null in a room: its mirrors look past the picture. */
  get shownIn(): Sighting['shownIn'] | null {
    return this.active === this.island ? this.sighting.shownIn : null
  }

  /** The chunks being drawn: a room's while inside one, else the island's. */
  get chunks(): ChunkRenderer {
    return this.active
  }

  /**
   * Draw a room's own world instead of the island (null: back to the island). The island's meshes
   * stay, hidden; a room's are made fresh each time and thrown away when you leave.
   */
  useSpace(world: VoxelWorld | null, outdoors = !world): void {
    this.water.reset()
    if (this.active !== this.island) {
      this.active.dispose()
      this.active.group.removeFromParent()
    }
    this.lighting.outdoors = outdoors
    this.ground.show(world, outdoors)
    this.world = world ?? this.island.world
    this.entityRenderer.world = this.world
    this.picker.world = this.world
    this.island.group.visible = !world
    if (!world) {
      this.active = this.island
      return
    }
    const room = new ChunkRenderer(this.uniforms, world, this.atlas, this.mesher, this.island)
    const m = this.cfg.interior.mesh
    room.round = roomLand(m)
    room.aoCurve = this.island.aoCurve
    room.inView = this.inView
    this.scene.add(room.group)
    this.active = room
  }

  /** Re-apply config values that are not read every frame. */
  applyConfig(): void {
    const { render, debug, style, fx } = this.cfg
    this.uniforms.glow.uGlowColor.value.set(render.glow.color)
    this.uniforms.glow.uGlowWarm.value = render.glow.warm
    applyGiConfig(this.giSettings, fx.gi, this.tmpColor, this.cfg.render.lamps.decay, this.uniforms.gi.uGILampsFloor)
    this.glass.apply(fx.glass)
    this.weather.reset()
    this.lighting.applyConfig()

    // Character look: rebuild every view when it changes.
    const lookKey = applyCharacterLook(this.uniforms, this.library, this.entityRenderer, render)
    if (this.last.look && lookKey !== this.last.look) this.entityRenderer.rebuildAll(true)
    this.last.look = lookKey

    // Mesh-affecting settings: remesh only when they actually change.
    const mesh = islandMeshLook(render, style.curvature, this.tintSeed, this.tmpColor)
    if (mesh.key !== this.last.mesh) {
      const styleChanged = !!mesh.round !== !!this.island.round
      this.last.mesh = mesh.key
      this.island.aoCurve = mesh.curve
      this.island.tint = mesh.tint
      this.island.maxMerge = mesh.maxMerge
      this.island.round = mesh.round
      this.hills.dirty = true
      this.syncHills(false)
      // another style: the old meshes have other attributes, start over
      if (styleChanged) this.island.reset()
      else this.island.remeshAll()
      this.refreshSurfaces()
    }
    applyTerrainLook(this.uniforms, render, this.tmpColor)
    this.cover.prints.configure(render.terrain.prints)
    this.island.waterOpacity = render.waterOpacity
    applyWaterLook(this.uniforms, render.water, this.island.roundWaterMaterial, this.tmpColor)
    this.lighting.resetReflections() // redraw the reflected sky
    if (debug.showChunks !== this.last.borders) {
      this.last.borders = debug.showChunks
      this.island.setBorders(debug.showChunks)
    }

    const prevPipeline = this.pipeline
    this.pipeline = pipelineFor(this.cfg, this.renderer)
    this.water.configure(render.water, this.pipeline === 'hdr')
    this.sky.configure(fx.sky, this.pipeline === 'hdr')
    if (applyPipeline(this, this.renderer, this.scene, this.iso.camera, this.sun, this.container, this.cfg, this.island.roundWaterMaterial))
      this.needsResize = true
    if (this.pipeline !== prevPipeline) this.needsResize = true
    if (!fx.dynamic.enabled && this.governor.scale !== 1) this.governor.reset()
    this.uniforms.style.uWaterSpeed.value = style.waterSpeed

    this.debug.apply(debug, this.scene, this.gpu)

    this.updatePixelRatio()
  }

  /** The base pixel ratio times the dynamic render scale. */
  private updatePixelRatio(): void {
    if (this.resolution.update(this.pipeline)) this.needsResize = true
  }

  private needsResize = false
  private lastCpuTime = 0

  /** Feed the frame time to dynamic resolution BEFORE rendering. */
  private govern(): void {
    const verdict = this.resolution.govern(this.pipeline !== 'none', this.lastCpuTime)
    if (verdict !== 'none' || this.resolution.stale) this.updatePixelRatio()
    if (verdict === 'drop' || verdict === 'slow') this.onTooSlow?.(verdict)
  }

  /** Values from the previous applyConfig, to skip expensive work when nothing changed. */
  private last = { mesh: '', borders: false, look: '' }
  private tmpColor = new Color()
  private lightingCtx?: LightingUpdateContext

  /** Start of a frame: people are put where they are drawn in it. */
  pose(ctx: TickContext): void {
    this.entityRenderer.pose(ctx)
  }

  /** End of a tick. */
  ticked(): void {
    this.entityRenderer.ticked()
  }

  snapshot(): void {
    this.entityRenderer.snapshot()
  }

  private detailSettings = { bias: 1, max: 16, fade: 0.4 }
  /** Pixels per block at the current zoom, of those the scene is drawn with. */
  pixelsPerBlock = 32

  /** What the camera sees, refreshed every frame. */
  private cull: CullView = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 1, halfH: 1, pitch: 1, curvature: 0, margin: 0 }
  private readonly curveCenter = new Vector3()
  sea: (() => number) | null = null // Y of the island's sea surface, from the game: the horizon hides what is behind it (ViewCull)

  /** What the last frame cost: draw calls and triangles over all its passes, and of each pass. */
  frameStats(): FrameCostReport {
    return this.cost.read()
  }

  /** Synchronous CPU time (ms) of the last `render()` call. */
  get lastCpuMs(): number {
    return this.lastCpuTime * 1000
  }

  readonly cost: FrameCost
  /** How dark the shadows of passing clouds on the island are (0…1). */
  clouds = 0
  cloudCover = 0
  cloudGround = 8
  readonly sky: IslandSky
  /** How overcast the sky is (0…1): the colours are muted. */
  overcast = 0
  /** How misty it is (0…1): a layer over the ground, drawn by the haze pass. */
  mist = 0
  /** Where mist pools and how much of it lies (`render.weather.mistPools`, `set({ pools })`). */
  readonly mistPools = new MistPools(() => this.island.world)
  /** Does this picture have a pass for the mist (else whoever wants mist draws it)? */
  get drawsMist(): boolean {
    return this.pipeline === 'hdr' && this.hdr !== null && this.hdr.drawsMist
  }

  /** A closed veil hides the picture: all is placed and lit, but nothing drawn — the first draw would link each shader in turn (see `RoomTransit`). */
  held = false

  render(ctx: TickContext): void {
    const renderStart = performance.now()
    // Dynamic resolution and a new canvas size come BEFORE the drawing: sized after it, the canvas is wiped before it shows (blue flashes in Safari).
    this.govern()
    if (this.needsResize) this.resize()
    // counted from here to the picture's end: this frame's passes only, not icons or pictures drawn in between
    this.cover.flush()
    this.renderer.info.reset()
    this.cost.begin()
    this.iso.update(ctx.dt)
    // The follow camera can still be catching up after a room exit while a shot is already outdoors.
    this.curveCenter.copy(this.iso.target).lerp(this.iso.shot.target, this.iso.shotWeight)
    const roll = rollOf(this.cfg, this.lighting.outdoors)
    const sea = this.active === this.island ? this.sea?.() : undefined
    aimCull(this.cull, this.iso, this.curveCenter, roll, this.cfg.render, sea)
    const hides = this.active === this.island && this.cfg.render.hillsHide
    this.sighting.aim(this.iso, this.curveCenter, this.cull.curvature, hides ? this.island.world : null, this.cfg.render.hillsSunk)
    if (this.hills.dirty) this.syncHills(true)
    this.active.update(this.cull.x, this.cull.z)
    this.entityRenderer.headless = this.iso.eyeShown > HEAD_GOES ? this.iso.seenBy : null
    this.entityRenderer.ghosts.aim(this.iso.shotWeight < 0.5 && this.iso.eyeShown < 0.5, this.pipeline === 'hdr', this.cfg.style.ghostCover)
    this.entityRenderer.focusX = this.curveCenter.x
    this.entityRenderer.focusZ = this.curveCenter.z
    this.entityRenderer.lamps = this.lamps
    const outdoors = this.lighting.outdoors
    const onIsland = this.active === this.island
    this.lit.update(ctx.dt, this.cfg.render.glow.switch)
    this.uniforms.glow.uLitZone.value = this.lit.data
    this.entityRenderer.lit = this.lit
    this.uniforms.glow.uLitZones.value = outdoors && onIsland ? this.lit.count : 0
    this.uniforms.water.uWaterMapOn.value = this.water.on && onIsland ? 1 : 0
    this.entityRenderer.lampGlow = outdoors ? this.uniforms.glow.uGlow.value / Math.max(1e-3, this.cfg.render.glow.intensity) : 0
    this.entityRenderer.worn.under(outdoors, this.cover.prints.snowfall, this.uniforms.waterLight.uRain.value)
    this.entityRenderer.feet.sun = this.lighting.sunlit

    const d = this.cfg.render.detail
    const ppb = this.resolution.drawn.height / Math.max(1e-3, this.iso.halfHeight * 2)
    this.pixelsPerBlock = ppb
    this.entityRenderer.pointsPerBlock = ppb / this.resolution.drawn.ratio
    // (12 voxels per block) Set the zoom ceiling first. Per-rig distance limits must survive cache pruning.
    this.library.updateFur(ppb / 12, ctx.dt, outdoors)
    this.entityRenderer.shownIn = this.active.shownIn = this.shownIn
    this.entityRenderer.sight.watch(this.iso, this.cfg.camera, ctx.dt)
    this.entityRenderer.leafReach = showLeaves(this.uniforms.style, this.cfg.render.vegetation.leaves, this.iso.shownZoom, ctx.dt)
    this.entityRenderer.render(ctx)
    this.sighting.show(this.resolution.drawn.height, this.sun.castShadow, this.lighting.square)
    this.active.cull()
    this.surfaces.cull(this.cull)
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
    this.lighting.update(lc, this.held)
    this.weather.update(this.world, onIsland && outdoors)
    this.active.ready(this)
    // bounced light on the island only (rooms, icons and other pictures keep theirs)
    this.gi.frame(ctx.dt, this.lighting.sunDir, this.giSettings, this.world, onIsland, outdoors ? this.entityRenderer.lampGlow : 1)
    this.sky.drift(ctx.dt, outdoors ? this.clouds : 0)
    const strength = 1 - (outdoors ? this.overcast * this.cfg.style.overcastMute : 0)
    if (this.pipeline === 'hdr') this.hdr?.mute(strength)
    else if (this.pipeline === 'classic') this.postfx?.mute(strength, this.cfg.style)
    this.uniforms.weather.uWeatherOn.value = outdoors ? 1 : 0
    this.gi.setSun(this.sun.color, this.sun.intensity, this.giSettings.bounce)
    this.debug.follow(this.iso.target)

    this.uniforms.style.uFoliageLight.value = onIsland && this.pipeline === 'hdr' ? this.cfg.render.vegetation.foliageLight : 0
    placeMoss(this.uniforms.style, this.cfg.render.vegetation.trunkMoss, this.cfg.light.sunAzimuth)
    advanceSwell(this.uniforms.terrain.uSwellOffset.value, ctx.dt, this.uniforms.style.uWind.value)
    this.uniforms.style.uTime.value += ctx.dt
    this.uniforms.style.uCurve.value = this.cull.curvature // (as aimed this frame: gentler from the eyes)
    this.uniforms.style.uCurveCenter.value.copy(this.curveCenter)
    const f = this.iso.forwardXZ()
    this.uniforms.style.uCurveDir.value.set(f.x, f.z)
    if (!this.held) {
      this.gpu.begin()
      if (outdoors) this.cover.prints.update(this.renderer, ctx.dt, this.curveCenter.x + f.x, this.curveCenter.z + f.z, this.iso.groundReach)
      if (onIsland) this.water.update(this.renderer, ctx.dt, this.curveCenter.x, this.curveCenter.z)
      this.sky.draw(outdoors, this, this.cfg)
      if (this.pipeline === 'hdr' && this.hdr) {
        this.hdr.setIsland(onIsland, outdoors)
        this.hdr.focus.copy(this.iso.target)
        this.hdr.sea = outdoors ? (this.sea?.() ?? null) : null
        this.hdr.setMist(this.mist, ctx.dt * this.uniforms.style.uWind.value, this.mistPools)
        this.hdr.render(ctx.dt)
      } else if (this.pipeline === 'classic' && this.postfx) {
        this.postfx.render(ctx.dt)
      } else this.renderer.render(this.scene, this.iso.camera)
      // a picture asked for is of the island alone
      if (this.cfg.fx.glass.enabled && !this.pictures.wanted) {
        this.cost.only = 'glass'
        this.glass.draw(this.renderer)
        this.cost.only = null
      }
      this.gpu.end()
    }
    this.cost.end()
    this.gi.rest()
    this.sky.rest()
    this.uniforms.gi.uClouds.value = 0
    this.uniforms.weather.uWeatherOn.value = 0
    if (!this.held) this.pictures.give(this.renderer.domElement)
    this.lastCpuTime = (performance.now() - renderStart) / 1000
  }

  private readonly pictures = new Pictures()
  /** The next frame as a PNG (the 3D picture only). */
  readonly picture = (): Promise<Blob | null> => this.pictures.ask()

  /** Compile what is in the scene and has not been yet, in the background where the browser can. Done when all can be drawn without a wait, or after `maxWait` seconds. `only`: of one thing in it. */
  warmUp(maxWait: number, only?: Object3D): Promise<void> {
    return compileScene(this, this.renderer, this.scene, this.iso.camera, !only && this.active === this.island ? this.entityRenderer : null, maxWait, only)
  }

  /** Island cells whose surface a plugin draws itself (see `IslandHills.flatten`). */
  flatten(id: string, cells: ReadonlySet<number> | null, over: number): void {
    this.hills.flatten(id, cells, over)
  }
  /** Mark the smooth small-hill field for rebuilding (world regenerated, water edited); `moved`: what stands in the way did, the ground is levelled where it stands now. */
  hillsChanged(moved?: Entity): void {
    if (moved) this.hills.blockerChanged(moved)
    else this.hills.dirty = true
  }
  /** Rebuild the smooth small-hill field from current world water, building pads, and flat cells. */
  syncHills(markChunks: boolean): void {
    this.hills.sync(markChunks, this.cfg.render.terrain, this.tintSeed, this.isDeck)
  }
  /** How far the drawn ground lies above the blocks' tops at world (x, z) (see `DrawnGround`; 0 in rooms). */
  readonly groundLift = (x: number, z: number, y?: number): number => this.ground.lift(x, z, y)
  /** How deep the snow lies at world (x, z) (blocks). */
  readonly snowDepthAt = (x: number, z: number): number => this.ground.snowDepth(x, z)

  /** Let picking pass through the blocks `skip` says yes to (until the returned function is called). */
  pickThrough(skip: (x: number, y: number, z: number) => boolean): () => void {
    return this.picker.through(skip)
  }
  /** The thing or person under a screen point in front of the ground hit `within` away, of those `wants` says yes to. */
  pickThing(clientX: number, clientY: number, within: number, wants: (hit: ThingHit) => boolean): ThingHit | null {
    return this.picker.pickThing(clientX, clientY, within, wants)
  }
  /** The voxel under a screen point (client pixels), corrected for world curvature. */
  pick(clientX: number, clientY: number): VoxelHit | null {
    return this.picker.pick(clientX, clientY)
  }

  /** Apply the game's look (curvature, sway…) to a custom material. */
  stylize<T extends Material>(material: T, opts?: StyleOptions): T {
    return stylize(this.uniforms, material, opts)
  }

  /**
   * Flat surfaces textured like a block's top face (e.g. the endless sea around the island).
   * Rects are [x0, z0, x1, z1] in world units. Kept in sync with atlas rebuilds.
   */
  createBlockSurface(blockId: string, rects: SurfaceRect[], y: number, transparent: boolean, cull = false, depth = 0, edge?: SurfaceEdge): Mesh {
    return this.surfaces.create(blockId, rects, y, transparent, cull, depth, edge)
  }

  /** Call after the atlas changed. */
  refreshSurfaces(): void {
    this.surfaces.refresh()
    this.cover.refreshWearLook()
  }

  /** Houses whose windows and lamps have a light of their own. */
  private readonly lit = new LitZones()

  /** Dim a house's windows and lamps to `k` of the hour's light (1: as usual; null: the house is gone). */
  setLit(e: Entity, k: number | null): void {
    const b = e.blocker
    this.lit.set(e, k, Math.max(b?.w ?? 1, b?.d ?? 1) / 2 + LIT_MARGIN)
  }

  dispose(): void {
    this.debug.dispose()
    this.resolution.dispose()
    for (const u of this.unsubBlockers) u()
    this.unsubBlockers.length = 0
    this.postfx?.dispose()
    this.postfx = null
    this.hdr?.dispose()
    this.hdr = null
    this.glass.dispose()
    this.sky.dispose()
    this.weather.dispose()
    this.lighting.dispose()
    this.entityRenderer.dispose()
    this.detail?.dispose()
    this.cover.dispose()
    this.water.dispose()
    this.surfaces.dispose()
    this.sighting.dispose()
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
    const sized = this.resolution.resize(this, this.cfg.style)
    this.needsResize = false
    if (!sized) return
    this.glass.place(this.renderer.domElement)
    this.iso.resize(this.container.clientWidth, this.container.clientHeight)
  }
}
