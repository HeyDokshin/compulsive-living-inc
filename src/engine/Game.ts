import { waitForTerrain } from './render/ChunkRenderer'
import JSON5 from 'json5'
import { NOTICES_VERSION } from './ui/notices'
import type { ZodType } from 'zod'
import { h } from 'preact'
import { effect } from '@preact/signals'
import { EventBus } from './events/EventBus'
import { Hooks } from './events/Hooks'
import { RegistryHub } from './registry/RegistryHub'
import type { Registry } from './registry/Registry'
import { Entities } from './ecs/Entities'
import { Scheduler } from './loop/Scheduler'
import { GameLoop } from './loop/GameLoop'
import { ConfigService } from './config/ConfigService'
import { ContentLoader } from './content/ContentLoader'
import { Input } from './input/Input'
import { Renderer } from './render/Renderer'
import { CameraController } from './render/CameraController'
import { DebugPanel } from './debug/DebugPanel'
import { DevConsole } from './debug/Console'
import { builtinCommands } from './debug/builtinCommands'
import { runProfile, type ProfileReport } from './debug/profiler'
import { PluginManager, type PluginDefinition } from './plugins/PluginManager'
import type { PluginApi } from './plugins/PluginApi'
import { createPluginScope } from './plugins/createPluginApi'
import { ServiceRegistry } from './plugins/ServiceRegistry'
import { EngineConfigSchema, WorldConfigSchema, type EngineConfig, type WorldConfig } from './engineConfig'
import { TextureSchema, type TextureDef } from './render/textures'
import { MaterialSchema, type MaterialDef } from './materials/schema'
import { MaterialService } from './materials/MaterialService'
import { AtlasDetail } from './render/AtlasDetail'
import { FabricTextures } from './render/fabric'
import { TerrainDetail, type DetailLook } from './render/terrainDetail'
import { MaterialTextures } from './render/materialTextures'
import { IconRenderer } from './render/IconRenderer'
import { WorldService } from './world/WorldService'
import type { WorldGenStep } from './world/WorldGen'
import { ModelDefSchema, RigDefSchema, type ModelDef, type RigDef } from './models/defs'
import { ModelLibrary } from './models/ModelLibrary'
import { ItemDefSchema, type ItemDef } from './items/defs'
import { Interactions, type InteractionDef } from './interact/Interactions'
import { UiHost } from './ui/UiHost'
import { IconService } from './ui/IconService'
import { FpsMeter } from './ui/FpsMeter'
import { ModManager } from './mods/ModManager'
import { Options, type OptionDef } from './session/options'
import { Title } from './session/Title'
import { SessionManager } from './session/SessionManager'
import { GameMenu } from './session/GameMenu'
import { applyUserSettings, autoFloor, deviceInfo, loadUserSettings, lowerQuality, resolveQuality, updateUserSettings } from './session/settings'
import { Audio } from './audio/Audio'
import { SoundDefSchema, type SoundDef } from './audio/defs'
import { Particles } from './fx/Particles'
import { ParticleDefSchema, type ParticleDef } from './fx/defs'
import { BlockSchema, PrefabSchema, type BlockDef, type CommandDef, type Entity, type GameEvents, type GameHooks, type PrefabDef } from './types'
import { createLogger } from './util/log'
import { TimeService, migrateSavedTime, type SavedTime } from './time/TimeService'
import { ClockPill, DateCard } from './time/Clock'
import { Placement } from './world/Placement'
import { Blockers } from './world/Blockers'
import { WalkService } from './world/WalkService'
import { fromCorner, Interiors, legacyCorners, type Place, type SavedInteriorsV1 } from './world/Interiors'
import { VoxelWorld } from './world/VoxelWorld'
import { isPlainObject, type PlainObject } from './util/objects'

export type GamePlugin = PluginDefinition<PluginApi>

export interface BootOptions {
  plugins: GamePlugin[]
  /** `{ '/content/<pack>/<registry>.json5': rawText }` */
  contentFiles: Record<string, string>
  /** `{ '/config/<id>.json5': rawText }` */
  configFiles: Record<string, string>
  /** `{ '/content/<pack>/textures/<name>.png': url }` and `.vox` models */
  assetFiles: Record<string, string>
  /** `{ '/mods/<id>/<file>': rawText }` and binary files as URLs */
  modFiles: Record<string, string>
  modAssets: Record<string, string>
  /** Everything `@sdk` exports — mods import it. */
  sdk: object
}

const log = createLogger('engine')

/**
 * Composition root: creates the engine services, wires them together and hands each plugin a
 * scoped API. Feature logic lives in the services (sessions, camera, renderer…), not here.
 */
export class Game {
  readonly events = new EventBus<GameEvents>()
  readonly hooks = new Hooks<GameHooks>()
  readonly registries = new RegistryHub()
  readonly config = new ConfigService()
  readonly scheduler = new Scheduler()
  readonly input = new Input()
  readonly ui = new UiHost()
  readonly services = new ServiceRegistry()
  /** Settings plugins added, as the player chose them. */
  readonly options = new Options()

  // registries
  readonly blocks: Registry<BlockDef>
  readonly prefabs: Registry<PrefabDef>
  readonly commands: Registry<CommandDef>
  readonly optionDefs: Registry<OptionDef>
  readonly textures: Registry<TextureDef>
  readonly materialDefs: Registry<MaterialDef>
  /** Procedural materials rendered at any size (off the main thread). */
  readonly materials: MaterialService
  /** Procedural materials as textures for plugins (`api.render.material`). */
  readonly materialTextures: MaterialTextures
  /** Close-up detail of the rounded island (from materials). */
  private terrainDetail!: TerrainDetail
  private iconRenderer!: IconRenderer
  private readonly disposers: Array<() => void> = []
  readonly worldgen: Registry<WorldGenStep>
  readonly models: Registry<ModelDef>
  readonly rigs: Registry<RigDef>
  readonly items: Registry<ItemDef>
  readonly interactionDefs: Registry<InteractionDef>
  readonly sounds: Registry<SoundDef>
  readonly particleDefs: Registry<ParticleDef>

  // services
  readonly engineConfig: EngineConfig
  /** Started for automated tests (`?test` in the address): plugins skip what only gets in a test's way. */
  readonly testing: boolean
  readonly worldConfig: WorldConfig
  readonly entities: Entities
  readonly content: ContentLoader
  readonly world: WorldService
  readonly loop: GameLoop
  readonly modelLibrary: ModelLibrary
  readonly renderer: Renderer
  readonly camera: CameraController
  readonly interactions: Interactions
  readonly icons: IconService
  readonly audio: Audio
  readonly particles: Particles
  readonly sessions: SessionManager
  readonly title: Title
  readonly time: TimeService
  readonly blockers: Blockers
  readonly walk: WalkService
  readonly placement: Placement
  readonly interiors: Interiors
  readonly plugins: PluginManager<PluginApi>
  readonly mods: ModManager
  readonly panel: DebugPanel
  readonly devConsole: DevConsole

  /** Ids mods can't take. */
  private builtIn = new Set<string>(['engine', 'world', 'core', 'mods'])
  /** What `@sdk` is for mods (handed over at boot: the SDK sits above the engine). */
  private sdk: Record<string, unknown> = {}
  private files: Pick<BootOptions, 'contentFiles' | 'configFiles' | 'assetFiles'> = { contentFiles: {}, configFiles: {}, assetFiles: {} }
  /** Plugins that came from mods. */
  private modPlugins: string[] = []

  constructor(container: HTMLElement, opts: { testing?: boolean } = {}) {
    this.testing = !!opts.testing
    const reg = <T extends { id: string }>(name: string, schema?: ZodType<T>) => this.registries.create<T>(name, schema, 'engine')
    this.blocks = reg('blocks', BlockSchema as ZodType<BlockDef>)
    this.prefabs = reg('prefabs', PrefabSchema as ZodType<PrefabDef>)
    this.commands = reg<CommandDef>('commands')
    this.optionDefs = reg<OptionDef>('options')
    this.textures = reg('textures', TextureSchema as ZodType<TextureDef>)
    this.materialDefs = reg('materials', MaterialSchema as ZodType<MaterialDef>)
    this.materials = new MaterialService(this.materialDefs)
    this.worldgen = reg<WorldGenStep>('worldgen')
    this.models = reg('models', ModelDefSchema as ZodType<ModelDef>)
    this.rigs = reg('rigs', RigDefSchema as ZodType<RigDef>)
    this.items = reg('items', ItemDefSchema as ZodType<ItemDef>)
    this.interactionDefs = reg<InteractionDef>('interactions')
    this.sounds = reg('sounds', SoundDefSchema as ZodType<SoundDef>)
    this.particleDefs = reg('particles', ParticleDefSchema as ZodType<ParticleDef>)

    this.engineConfig = this.config.define('engine', EngineConfigSchema, 'engine')
    this.worldConfig = this.config.define('world', WorldConfigSchema, 'engine')
    this.entities = new Entities(this.prefabs, this.events, this.hooks)
    this.content = new ContentLoader(this.registries)
    this.world = new WorldService(this.worldConfig, this.blocks, this.worldgen, this.events, this.hooks)
    this.loop = new GameLoop(this.scheduler, { tickRate: this.engineConfig.loop.tickRate, onTickEnd: () => this.input.endTick() })
    this.modelLibrary = new ModelLibrary(this.models, this.rigs)
    this.renderer = new Renderer(container, this.engineConfig, this.entities, this.world.island, this.modelLibrary)
    this.renderer.isDeck = (id) => this.blocks.isTagged(id, '#core:deck')
    this.input.attach(this.renderer.renderer.domElement)
    this.modelLibrary.fabrics = new FabricTextures(this.materials)
    this.terrainDetail = new TerrainDetail(this.materials)
    this.materialTextures = new MaterialTextures(this.materials, () => this.renderer.maxAnisotropy)
    this.renderer.detail = new AtlasDetail(this.renderer.atlas, this.materials, (id) => this.textures.get(id))
    this.camera = new CameraController(this.renderer.iso, this.engineConfig.camera, this.input, this.entities, this.world)
    this.interactions = new Interactions(this.interactionDefs, this.items, this.blocks, this.hooks, this.events)
    this.icons = new IconService(this.items, this.blocks, this.modelLibrary, this.renderer.atlas)
    // icons drawn from the things as the game shows them
    this.iconRenderer = new IconRenderer(this.renderer.renderer, this.modelLibrary)
    this.icons.render = (id, palette, style) => this.iconRenderer.draw(id, palette, style)
    this.audio = new Audio(this.sounds, this.engineConfig.audio)
    this.particles = new Particles(this.renderer.scene, this.particleDefs)
    this.mods = new ModManager({
      isBuiltIn: (id) => this.builtIn.has(id),
      sdk: this.sdk,
      maxBytes: () => this.engineConfig.mods.maxMegabytes * 1024 * 1024,
    })
    this.content.onError = (pack, message) => this.mods.report(pack, message)
    this.sessions = new SessionManager(this)
    this.title = new Title(this)
    this.time = new TimeService(this.engineConfig.time, this.events)
    this.blockers = new Blockers(this.entities)
    this.placement = new Placement(
      this.world.island,
      this.blocks,
      this.entities,
      this.hooks,
      () => this.engineConfig.placement,
      () => this.interiors.back,
    )
    // Engine-level answer: entities with a `blocker` footprint are walked around, and so is furniture
    // (the space on a table is for things, not for feet).
    this.hooks.tap('movement:blocked', (b, { x, y, z }) => b || this.blockers.isBlocked(x, y, z) || this.world.isFurniture(x, y - 1, z), { priority: -100 })
    this.hooks.tap('movement:round', (r, { x, y, z }) => r || this.blockers.roundAt(x, y, z), { priority: -100 })
    this.walk = new WalkService(this.world, this.hooks, this.blockers)
    // The clock is part of every save; days missed while away are replayed after the session starts.
    this.sessions.saves.register(
      'engine:time',
      { version: 2, save: () => this.time.save(), load: (d) => this.time.load(d as SavedTime), migrate: (d) => migrateSavedTime(d) },
      'engine',
    )
    // the phone's notifications go with the island
    this.sessions.saves.register(
      'engine:notices',
      { version: NOTICES_VERSION, save: () => this.ui.saveNotices(), load: (d) => this.ui.loadNotices(d) },
      'engine',
    )
    this.renderer.adjustLight = (state, hour) => this.hooks.run('light:adjust', state, { hour })
    this.interiors = this.createInteriors()
    this.camera.insideRoom = () => !this.outdoors
    this.panel = new DebugPanel(this.config)
    this.devConsole = new DevConsole(this.commands)
    this.plugins = new PluginManager((def) => createPluginScope(this, def))

    this.ui.mount(document.body)
    this.ui.onSound = (id) => this.sounds.has(id) && this.audio.play(id)
    this.ui.keysOf = (action) => this.input.keysOf(action)
    this.input.capture = (code) => {
      if (!this.ui.keyCapture.value) return this.ui.navigate(code)
      this.ui.onPadCapture?.(code)
      return true
    }
    this.input.onPadLost = () => {
      this.ui.toast('Контроллер отключился')
      if (!this.ui.modalOpen.value && !this.ui.cinema.value) this.ui.open('engine:menu')
    }
    // a window is open: the right stick scrolls it, the camera stays as it is
    this.camera.still = () => this.ui.modalOpen.value
    // fingers on the screen: bigger buttons and windows
    this.disposers.push(
      effect(() => {
        this.ui.device.value = this.input.device.value
        this.ui.touch.value = this.input.device.value === 'touch'
      }),
    )
    this.ui.onWindow = (id, open) => this.events.emit(open ? 'ui:opened' : 'ui:closed', { id })
    this.camera.onZoom = () => this.panel.refresh()
    for (const c of builtinCommands(this)) this.commands.register({ ...c, id: `debug:${c.name}` }, 'engine')
    this.wireEvents()
    this.installEngineSystems()
    this.applyEngineConfig()
  }

  /** Rooms: light inside, outdoor systems paused, and the saved state (who is in which room). */
  private createInteriors(): Interiors {
    const interiors = new Interiors()
    this.scheduler.indoors = () => interiors.current !== null
    // inside a room only its things are drawn; outside, nothing of any room
    this.renderer.entityRenderer.visibleAt = (x, z) => interiors.roomAt(x, z) === interiors.current
    this.hooks.tap(
      'light:adjust',
      (st) => {
        if (this.outdoors) return st
        const c = this.engineConfig.interior
        st.background.set(c.background)
        st.ambient = Math.max(st.ambient, c.minAmbient)
        st.sunIntensity *= c.sun
        return st
      },
      { priority: 1000 }, // after weather and other tweaks: inside, the sky doesn't matter
    )
    this.sessions.saves.register(
      'engine:interiors',
      {
        version: 2,
        save: () => interiors.save(),
        load: (d) => {
          const data = d as SavedInteriorsV1
          interiors.load(data)
          if (data.slots) this.leaveCorners(data)
        },
        // v1 → v2: the corner rooms move into worlds of their own when the data is loaded (above)
        migrate: (d) => d as SavedInteriorsV1,
      },
      'engine',
    )
    return interiors
  }

  /** Names and icons of rooms (for the loading veil). */
  readonly rooms = new Map<string, { name: string; icon: string; echo?: number; open?: boolean }>()

  /** Under the sky: on the island, or in an open-air place. */
  get outdoors(): boolean {
    const id = this.interiors.current
    return !id || !!this.rooms.get(id)?.open
  }
  private moving = false
  private outdoorZoom: number | null = null

  /** Is the player on the way into or out of a room (the veil is up)? */
  get changingPlace(): boolean {
    return this.moving
  }

  /**
   * Go into a room (id) or back out to the island (null): the veil closes, the room's own world is
   * made (its owner builds it on `interior:changed`) or thrown away, the actor moves, and the veil
   * opens once the new place is meshed.
   */
  async changePlace(actor: Entity, id: string | null, at?: Place): Promise<void> {
    if (this.moving || !actor.transform || id === this.interiors.current) return
    this.moving = true
    const c = this.engineConfig.interior
    let veiled = false
    try {
      const room = id ? this.rooms.get(id) : null
      veiled = true
      await this.ui.veil(id ? (room?.name ?? 'Помещение') : this.sessions.session.name || 'Остров', id ? (room?.icon ?? '🚪') : '🏝️', c.veilIn * 1000)
      if (id) {
        const t = actor.transform
        if (this.outdoorZoom === null) this.outdoorZoom = this.engineConfig.camera.zoom
        this.interiors.enter(id, { x: t.x, y: t.y, z: t.z, rotY: t.rotY })
        this.openSpace(id)
        if (at) this.moveActor(actor, at)
        if (this.engineConfig.camera.zoom < c.minZoom) {
          this.engineConfig.camera.zoom = c.minZoom
          if (c.zoomGlide > 0) this.renderer.iso.glide(c.zoomGlide)
        }
      } else {
        const back = this.interiors.exit()
        this.openSpace(null)
        // out of the door, facing away from it
        if (back) this.moveActor(actor, { ...back, rotY: back.rotY + Math.PI })
        if (this.outdoorZoom !== null) {
          this.engineConfig.camera.zoom = this.outdoorZoom
          this.outdoorZoom = null
          if (c.zoomGlide > 0) this.renderer.iso.glide(c.zoomGlide)
        }
      }
      this.events.emit('interior:changed', { id })
      if (!(await waitForTerrain(this.renderer.chunks, c.maxWait))) {
        this.title.show('main', 'Не удалось подготовить поверхность. Нажмите «Продолжить», чтобы повторить попытку.')
      }
    } finally {
      if (veiled) this.ui.unveil(c.veilOut * 1000)
      this.moving = false
    }
  }

  /** Play in a room's own fresh world (id) or on the island again (null). */
  openSpace(id: string | null): void {
    const room = id ? this.rooms.get(id) : null
    if (id) {
      const v = new VoxelWorld(this.world.island.palette)
      const n = this.interiors.chunks(id)
      v.reset(n, n, this.world.island.height)
      const o = this.interiors.origin(id)
      v.setOrigin(o.x, o.z)
      this.world.use(v)
    } else this.world.use(null)
    this.renderer.useSpace(id ? this.world.voxels : null, !id || !!room?.open)
    this.audio.setEcho(id ? (room?.echo ?? this.engineConfig.interior.echo) : 0)
  }

  /**
   * Version 1 rooms lived in corner chunks of the island: their furniture moves into the rooms' own
   * worlds and the corners become sea again.
   */
  private leaveCorners(data: SavedInteriorsV1): void {
    for (const { id, box } of legacyCorners(data, this.worldConfig.chunksX, this.worldConfig.chunksZ)) {
      for (const e of this.entities.world.with('transform')) {
        const t = e.transform
        if (t.x < box.x || t.z < box.z || t.x >= box.x + box.w || t.z >= box.z + box.d) continue
        const p = fromCorner(box, this.interiors.area(id), t.x, t.z)
        t.x = p.x
        t.z = p.z
        this.blockers.update(e)
      }
      this.restoreSea(box)
    }
  }

  /** Give a corner of the island back to the sea: every column becomes a copy of the column just outside it. */
  private restoreSea(box: { x: number; z: number; w: number; d: number }): void {
    const v = this.world.island
    const refX = box.x + box.w < v.sizeX ? box.x + box.w : box.x - 1
    for (let z = box.z; z < box.z + box.d; z++)
      for (let x = box.x; x < box.x + box.w; x++)
        for (let y = 0; y < v.height; y++) {
          const n = v.get(refX, y, z)
          if (v.get(x, y, z) !== n) v.set(x, y, z, n)
        }
  }

  /** Move an actor (teleport, snap the camera, no interpolation sweep). */
  moveActor(actor: { transform?: Place }, to: Place): void {
    if (!actor.transform) return
    Object.assign(actor.transform, to)
    this.renderer.entityRenderer.snapshot()
    this.camera.snap()
  }

  async boot(opts: BootOptions): Promise<void> {
    this.files = { contentFiles: opts.contentFiles, configFiles: opts.configFiles, assetFiles: opts.assetFiles }
    Object.assign(this.sdk, opts.sdk)
    for (const p of opts.plugins) this.builtIn.add(p.id)
    for (const path of Object.keys(opts.contentFiles)) {
      const pack = /content\/([a-z0-9_-]+)\//.exec(path)?.[1]
      if (pack) this.builtIn.add(pack)
    }
    for (const p of opts.plugins) this.plugins.register(p)
    await this.mods.init(opts.modFiles, opts.modAssets)
    this.mods.guard(true)
    await this.loadMods()
    this.setConfigFiles()
    applyUserSettings(this) // per-device preferences (quality, volume) over the config files
    // 'auto' quality: frames late even at the smallest render scale — a level lower, remembered on this device
    this.renderer.onTooSlow = () => {
      const s = loadUserSettings()
      if (s.quality !== 'auto') return
      const device = deviceInfo(this)
      const now = resolveQuality(s, device)
      const lower = lowerQuality(now)
      if (!lower || now === autoFloor(device)) return
      log.info(`frames run late: quality down to ${lower}`)
      updateUserSettings(this, { autoQuality: lower })
    }
    // Registered after the initial file load so it only reacts to later edits.
    this.config.onChange('world', () => this.world.regenerateSoon())
    this.prepared()
    const latest = await this.sessions.latest()
    const title = this.engineConfig.title.enabled
    if (title) this.title.show() // before the island: plugins shouldn't open windows over it
    await this.sessions.start(latest, { demo: title })
    this.sessions.installSaveOnHide()
    this.installMenu()
    this.loop.start()
    this.reportModPlugins()
    this.mods.guard(false)
    this.events.emit('engine:started', {})
    log.info(`ready: ${this.plugins.loadedIds().length} plugins, ${this.entities.world.entities.length} entities`)
  }

  /** Session switches and hot reloads run one at a time (two quick file saves must not interleave). */
  /**
   * Called by boot once the files of the game and of its mods are in. The queue waits for it: an island
   * asked for earlier (a script, a test on a slow machine) would be built out of no content at all.
   */
  private prepared: () => void = () => undefined
  private queue: Promise<unknown> = new Promise<void>((done) => (this.prepared = done))
  serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn)
    this.queue = next.catch(() => undefined)
    return next
  }

  /**
   * Reload plugins and everything that depends on them, keeping their state. Hot reload of code also
   * regenerates the island when generation steps changed; `keepWorld` never touches it.
   */
  reloadPlugins(defs: GamePlugin[], opts: { keepWorld?: boolean } = {}): Promise<string[]> {
    return this.serial(async () => {
      const state = this.sessions.saves.snapshot()
      this.sessions.switching = true // a save now would miss the plugins that are away
      let ids: string[]
      try {
        ids = await this.plugins.reload(defs, async () => {
          this.reloadContent()
          if (opts.keepWorld) this.world.acceptSteps()
          else await this.world.regenerateIfStepsChanged()
        })
        this.sessions.saves.restore(state, ids)
      } finally {
        this.sessions.switching = false
      }
      for (const id of this.config.ids()) {
        if (id !== 'engine' && id !== 'world' && !this.plugins.isLoaded(id)) this.config.undefine(id)
      }
      for (const id of ids) {
        this.panel.rebuild(id)
        if (this.plugins.isLoaded(id)) this.events.emit('plugin:loaded', { id })
      }
      this.panel.sync()
      return ids
    })
  }

  /** Hot reload: content or config files changed. */
  reloadData(contentFiles: Record<string, string>, configFiles: Record<string, string>, assetFiles: Record<string, string>): void {
    this.files = { contentFiles, configFiles, assetFiles }
    this.setContentFiles()
    this.reloadContent()
    this.setConfigFiles()
  }

  /** Content of the game and of the active mods. */
  private setContentFiles(): void {
    this.content.setFiles({ ...this.files.contentFiles, ...this.mods.contentFiles() }, { ...this.files.assetFiles, ...this.mods.assetFiles() })
  }

  /** (Re)load the code of the enabled mods and take their files into the content. */
  private async loadMods(): Promise<void> {
    this.plugins.unload(this.modPlugins)
    for (const id of this.modPlugins) this.plugins.unregister(id)
    const defs = await this.mods.activate()
    for (const def of defs) this.plugins.register(def)
    this.modPlugins = defs.map((d) => d.id)
    this.setContentFiles()
  }

  /** Tell the mods which of their plugins did not start. */
  private reportModPlugins(): void {
    for (const id of this.modPlugins) {
      const s = this.plugins.states.get(id)
      if (s && s.state !== 'loaded') this.mods.reportPlugin(id, s.reason ?? s.state)
    }
  }

  /** Mods were switched, added or removed: start the latest island again with them (title screen only). */
  async applyMods(): Promise<void> {
    this.mods.safeMode = false
    this.mods.guard(true)
    const touched = this.mods.configIds()
    await this.serial(async () => {
      this.plugins.unloadAll()
      await this.loadMods()
    })
    this.setConfigFiles([...new Set([...touched, ...this.mods.configIds()])])
    this.world.cancelSoon() // the island is about to be loaded: a mod's world settings are for new ones
    applyUserSettings(this)
    await this.sessions.start(await this.sessions.latest(), { demo: true })
    this.reportModPlugins()
    this.mods.guard(false)
  }

  /** Hot reload: files of mods/ changed. */
  async reloadModFolder(text: Record<string, string>, assets: Record<string, string>): Promise<void> {
    this.mods.setFolder(text, assets)
    const defs = await this.mods.activate()
    const gone = this.modPlugins.filter((id) => !defs.some((d) => d.id === id))
    this.plugins.unload(gone)
    for (const id of gone) this.plugins.unregister(id)
    this.modPlugins = defs.map((d) => d.id)
    this.setContentFiles()
    await this.reloadPlugins(defs) // keeps what the old code saved
    this.reportModPlugins()
  }

  /**
   * A file of an installed mod was edited in the game: take it over now. Registries of plugins need
   * their plugin restarted (it makes items out of its entries); engine ones just reload the pack.
   */
  async editMod(id: string, path: string, text: string | null): Promise<void> {
    await this.mods.write(id, path, text)
    this.setContentFiles()
    const registry = /^content\/([a-z0-9_]+)\.([a-z0-9_]+)\.json5$/.exec(path)
    const owner =
      registry && this.registries.has(`${registry[1]}:${registry[2]}`)
        ? this.plugins.get(this.registries.get(`${registry[1]}:${registry[2]}`).owner)
        : undefined
    if (owner) return void (await this.reloadPlugins([owner], { keepWorld: true }))
    this.content.reloadPack(id)
    this.events.emit('content:loaded', { packs: [id] })
  }

  reloadContent(opts?: { reuseEngine?: boolean }): string[] {
    const packs = opts?.reuseEngine ? this.content.reloadPluginRegistries() : this.content.reloadAll()
    this.events.emit('content:loaded', { packs })
    return packs
  }

  private atlasScheduled = false
  /** Coalesce many registry changes (e.g. a content reload) into one atlas rebuild. */
  scheduleAtlas(): void {
    if (this.atlasScheduled) return
    this.atlasScheduled = true
    setTimeout(async () => {
      this.atlasScheduled = false
      const ok = await this.renderer.atlas.rebuild(this.blocks.all(), (id) => this.textures.get(id), this.world.voxels.palette)
      if (!ok) return
      this.renderer.detail?.invalidate()
      void this.terrainDetail.build(this.renderer.atlas.detail, this.detailLook())
      this.icons.clear()
      this.renderer.refreshSurfaces()
      this.renderer.chunks.remeshAll()
      this.renderer.chunks.update()
    })
  }

  private modelsScheduled = false
  /** Models or rigs changed (e.g. content hot reload): rebuild every entity view once. */
  private scheduleModels(): void {
    if (this.modelsScheduled) return
    this.modelsScheduled = true
    setTimeout(() => {
      this.modelsScheduled = false
      this.modelLibrary.clear()
      this.icons.clear()
      this.renderer.entityRenderer.rebuildAll()
    })
  }

  /** `config/<id>.json5` of the game with the active mods' values over them (all, or just some ids). */
  private setConfigFiles(only?: string[]): void {
    const base = new Map<string, PlainObject>()
    for (const [path, raw] of Object.entries(this.files.configFiles)) {
      const id = /config\/([a-z0-9_-]+)\.json5$/.exec(path)?.[1]
      if (!id) continue
      try {
        const data: unknown = JSON5.parse(raw)
        base.set(id, isPlainObject(data) ? data : {})
      } catch (e) {
        log.error(`${path}:`, e)
      }
    }
    for (const id of only ?? new Set([...base.keys(), ...this.mods.configIds()])) this.config.setFileData(id, this.mods.mergeConfig(id, base.get(id) ?? {}))
  }

  private detailLook(): DetailLook {
    const { detailSize, detailNormals } = this.engineConfig.render.terrain
    return { size: detailSize, anisotropy: this.renderer.maxAnisotropy, normals: detailNormals }
  }

  private applyEngineConfig(): void {
    const c = this.engineConfig
    this.loop.opts.tickRate = c.loop.tickRate
    this.loop.timeScale = c.loop.timeScale
    this.renderer.applyConfig()
    this.terrainDetail?.restyle(this.detailLook())
    this.audio.applySettings()
    Object.assign(this.input.repeat, c.pad.repeat)
    this.input.deadzone = c.pad.deadzone
    this.panel.visible = c.debug.showPanel
  }

  private wireEvents(): void {
    this.config.onChange('engine', () => this.applyEngineConfig())
    this.blocks.onChange(() => this.scheduleAtlas())
    this.textures.onChange(() => this.scheduleAtlas())
    this.materialDefs.onChange(() => {
      this.scheduleAtlas()
      this.modelLibrary.fabrics?.invalidate()
    })
    this.models.onChange(() => this.scheduleModels())
    this.rigs.onChange(() => this.scheduleModels())
    this.items.onChange(() => this.icons.clear())

    // Interaction effects declared in data: sound + particles at the target.
    this.events.on('interaction:performed', ({ id, ctx }) => {
      const def = this.interactionDefs.get(id)
      if (!def) return
      const at = { x: ctx.x + 0.5, y: ctx.y + 1, z: ctx.z + 0.5 }
      if (def.sound) this.audio.play(def.sound, { at })
      if (def.particles) {
        const color = def.particleColor === 'block' ? this.blocks.get(ctx.block)?.color : undefined
        this.particles.burst(def.particles, at, { color })
      }
    })

    let chunkCount = -1
    this.events.on('world:generated', ({ seed }) => {
      this.renderer.cloudGround = this.world.ground
      if (this.renderer.tintSeed !== seed) {
        this.renderer.tintSeed = seed
        this.renderer.applyConfig()
      }
      this.renderer.hillsChanged()
      // A new session can have the same dimensions but entirely different terrain.
      // Discard the old island and invalidate outstanding worker results.
      if (this.sessions.switching || this.world.island.chunks.length !== chunkCount) this.renderer.island.reset()
      chunkCount = this.world.island.chunks.length
      if (!this.camera.placed) this.camera.center()
      if (!this.sessions.switching) {
        this.renderer.syncHills(false)
        this.renderer.island.update(this.renderer.iso.target.x, this.renderer.iso.target.z)
      }
    })
    this.events.on('world:blockChanged', ({ from, to }) => {
      if (!this.world.onIsland) return
      if (
        this.blocks.isTagged(from, '#core:liquid') ||
        this.blocks.isTagged(to, '#core:liquid') ||
        this.blocks.isTagged(from, '#core:deck') ||
        this.blocks.isTagged(to, '#core:deck')
      ) {
        this.renderer.hillsChanged()
      }
    })
  }

  private installEngineSystems(): void {
    this.input.define('debug:console', ['Backquote'], 'engine')
    this.input.define('debug:panel', ['F2'], 'engine')
    this.input.on('debug:console', () => this.devConsole.toggle())
    this.input.on('debug:panel', () => this.config.set('engine', 'debug.showPanel', !this.engineConfig.debug.showPanel))

    const add = (id: string, phase: 'input' | 'render', priority: number, run: Parameters<Scheduler['add']>[0]['run']) =>
      this.scheduler.add({ id, phase, priority, run }, 'engine')

    add('engine:snapshot', 'input', -1000, () => this.renderer.snapshot())
    add('engine:gamepad', 'input', -999, (ctx) => {
      this.input.pollGamepad()
      this.ui.padScroll(this.input.look.y, ctx.dt, this.engineConfig.pad.scrollSpeed)
    })
    add('engine:camera', 'render', 900, (ctx) => !this.devConsole.open && this.camera.update(ctx))
    let panelRefresh = 0
    add('engine:render', 'render', 1000, (ctx) => {
      this.particles.update(ctx.dt)
      this.audio.listener.x = this.renderer.iso.target.x
      this.audio.listener.z = this.renderer.iso.target.z
      this.time.tick(ctx.dt, this.loop.paused)
      // the clock lights the island; the title has its own hour (sunset)
      this.title.tick(ctx.dt)
      const titleHour = this.title.visible.value ? this.engineConfig.title.hour : -1
      if (this.engineConfig.time.drivesLight) this.engineConfig.light.time = titleHour >= 0 ? titleHour : this.time.now().hour
      this.renderer.render(ctx)
      this.sessions.tick(ctx.dt, this.loop.paused)
      if (!this.engineConfig.debug.showPanel) return
      // Values that change by themselves (time of day) — keep the panel in sync twice a second.
      if (this.engineConfig.light.timeSpeed > 0 && (panelRefresh += ctx.dt) > 0.5) {
        panelRefresh = 0
        this.panel.refresh()
      }
      this.panel.frame()
      this.panel.stats.tick = this.loop.tick
      this.panel.stats.entities = this.entities.world.entities.length
      this.panel.stats.systems = this.scheduler.list().length
    })
  }

  /** Esc menu (saves, settings) and the optional FPS counter. */
  private installMenu(): void {
    const toggleMenu = () => {
      if (!this.devConsole.open) this.ui.toggle('engine:menu')
    }
    this.ui.onIdleEscape = toggleMenu
    this.input.define('engine:menu', ['Pad9'], 'engine', 'Меню')
    this.input.on('engine:menu', toggleMenu)
    this.ui.window({ id: 'engine:menu', title: 'Меню', component: () => h(GameMenu, { game: this }) }, 'engine')
    this.ui.slot('hud.top', () => h(ClockPill, { game: this, place: 'top' }), 'engine', 0)
    this.ui.slot('hud.time', () => h(ClockPill, { game: this, place: 'corner' }), 'engine', 0)
    this.ui.slot('hud.topRight', () => h(DateCard, { game: this }), 'engine', -10)
    this.ui.slot('hud.topRight', () => h(FpsMeter, { game: this }), 'engine', 100)
  }

  /** Run structured frame, scheduler, GPU, and memory profiling over `opts.seconds`. */
  profileRun(opts?: { seconds?: number; top?: number }): Promise<ProfileReport> {
    return runProfile(this, opts)
  }

  /** Stop simulation and dispose all engine subsystems, plugins, workers, UI, and GPU resources. */
  dispose(): void {
    this.loop.stop()
    this.plugins.unloadAll()
    for (const d of this.disposers.splice(0)) d()
    this.disposers.length = 0
    this.input.dispose()
    this.ui.dispose()
    this.panel.dispose()
    this.audio.dispose()
    this.particles.dispose()
    this.materials.dispose()
    this.terrainDetail.dispose()
    this.materialTextures.dispose()
    this.iconRenderer.dispose()
    this.modelLibrary.fabrics?.dispose()
    this.modelLibrary.dispose()
    this.renderer.dispose()
  }
}
