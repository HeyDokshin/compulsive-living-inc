import { createSceneUniforms } from './render/SceneUniforms'
import { NOTICES_VERSION } from './ui/notices'
import { h } from 'preact'
import { effect } from '@preact/signals'
import { roofs } from './render/roofs'
import type { Scheduler } from './loop/Scheduler'
import { t } from './i18n/i18n'
import { Input } from './input/Input'
import { Renderer } from './render/Renderer'
import { sunHour } from './render/dayCycle'
import { liftedFloor } from './render/FootGround'
import { CameraController } from './render/CameraController'
import { DebugPanel } from './debug/DebugPanel'
import { DevConsole } from './debug/Console'
import { builtinCommands } from './debug/builtinCommands'
import { PluginManager, type PluginDefinition } from './plugins/PluginManager'
import type { PluginApi } from './plugins/PluginApi'
import { createPluginScope } from './plugins/createPluginApi'
import { MaterialService } from './materials/MaterialService'
import { AtlasDetail } from './render/AtlasDetail'
import { FabricTextures } from './render/fabric'
import { TerrainDetail, type DetailLook } from './render/terrainDetail'
import { MaterialTextures } from './render/materialTextures'
import { IconRenderer } from './render/IconRenderer'
import { DyeBake } from './render/DyeBake'
import { Portraits } from './render/Portraits'
import { ReadBack } from './render/ReadBack'
import { ModelLibrary } from './models/ModelLibrary'
import { UiHost } from './ui/UiHost'
import { IconService } from './ui/IconService'
import { FpsMeter } from './ui/FpsMeter'
import { ModManager } from './mods/ModManager'
import { unask } from './session/SavesTab'
import { Title } from './session/Title'
import { SessionManager } from './session/SessionManager'
import { GameMenu } from './session/GameMenu'
import {
  applyUserSettings,
  autoFloor,
  deviceInfo,
  loadUserSettings,
  lowerQuality,
  resolveQuality,
  startsWithPostfx,
  updateUserSettings,
} from './session/settings'
import { Audio } from './audio/Audio'
import { Particles } from './fx/Particles'
import { ViewCulled } from './render/ViewCulled'
import { createLogger } from './util/log'
import { fitUiScale } from './ui/scale'
import { ClockPill, DateCard } from './time/Clock'
import { keepAsking } from './session/readiness'
import { RoomTransit } from './session/RoomTransit'
import { GameCore } from './GameCore'
import { moonShare } from './time/calendar'
import { clockSaver } from './time/TimeService'
import { randomSaver } from './util/RandomStreams'
import { parseConfigFiles } from './config/files'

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
export class Game extends GameCore {
  readonly input = new Input()
  readonly ui = new UiHost()

  /** Procedural materials rendered at any size (off the main thread). */
  readonly materials: MaterialService
  /** Procedural materials as textures for plugins (`api.render.material`). */
  readonly materialTextures: MaterialTextures
  /** Close-up detail of the rounded island (from materials). */
  private terrainDetail!: TerrainDetail
  private readBack!: ReadBack
  private iconRenderer!: IconRenderer
  portraits!: Portraits
  private dyes!: DyeBake
  private readonly disposers: Array<() => void> = []

  // services
  readonly modelLibrary: ModelLibrary
  readonly renderer: Renderer
  readonly camera: CameraController
  readonly icons: IconService
  readonly audio: Audio
  readonly particles: Particles
  /** What plugins put in the scene to be drawn only when in the picture (`api.render.add(…, { cull: true })`). */
  readonly viewCulled = new ViewCulled()
  readonly sessions: SessionManager
  readonly title: Title
  /** Sunrise and sunset by the clock as the weather tells them (`render.weather.daylight`); null: the config's own. */
  daylight: { sunrise: number; sunset: number } | null = null
  readonly transit: RoomTransit
  readonly plugins: PluginManager<PluginApi>
  readonly mods: ModManager
  readonly panel: DebugPanel
  readonly devConsole: DevConsole

  /** What `@sdk` is for mods (handed over at boot: the SDK sits above the engine). */
  private sdk: Record<string, unknown> = {}
  private files: Pick<BootOptions, 'contentFiles' | 'configFiles' | 'assetFiles'> = { contentFiles: {}, configFiles: {}, assetFiles: {} }
  /** Plugins that came from mods. */
  private modPlugins: string[] = []

  constructor(container: HTMLElement, opts: { testing?: boolean } = {}) {
    super(opts)
    this.tickEnded = () => {
      this.input.endTick()
      this.renderer.ticked()
    }
    this.materials = new MaterialService(this.materialDefs)
    this.modelLibrary = new ModelLibrary(createSceneUniforms(), this.models, this.rigs, this.drawings, this.marks)
    // before the renderer: the canvas is made for the level the game will start at (the rest of the settings come at boot)
    this.config.setMany('engine', { 'style.postfx': startsWithPostfx() })
    this.renderer = new Renderer(this.modelLibrary.uniforms, container, this.engineConfig, this.entities, this.world.island, this.modelLibrary)
    this.renderer.sea = () => this.world.sea
    this.renderer.sky.moon = () => moonShare(this.time.now().ms)
    this.renderer.isDeck = (id) => this.blocks.isTagged(id, '#core:deck')
    this.renderer.picker.meant = (hit, passed) => this.hooks.run('world:pick', hit, { passed })
    this.renderer.entityRenderer.footSurfaces.floor = liftedFloor(this.walk, this.renderer.ground.stand)
    const canvas = this.renderer.renderer.domElement
    this.input.attach(canvas)
    keepAsking(this)
    canvas.addEventListener('webglcontextrestored', () => {
      this.modelLibrary.pictures.readAgain()
      // (nobody kept what the ground was drawn from)
      this.renderer.island.reset()
      if (this.renderer.chunks !== this.renderer.island) this.renderer.chunks.reset()
    })
    // (after that: what is dyed is dyed anew of the pictures as they are then)
    this.modelLibrary.skinned.dyer = this.dyes = new DyeBake(this.renderer.renderer)
    this.modelLibrary.fabrics = new FabricTextures(this.materials)
    this.terrainDetail = new TerrainDetail(this.renderer.uniforms, this.materials)
    this.materialTextures = new MaterialTextures(this.materials, () => this.renderer.maxAnisotropy)
    this.renderer.detail = new AtlasDetail(this.renderer.uniforms, this.renderer.atlas, this.materials, (id) => this.textures.get(id))
    this.camera = new CameraController(this.renderer.iso, this.engineConfig.camera, this.input, this.entities, this.world, this.engineConfig.interior)
    this.renderer.iso.roofAt = roofs(this.blockers)
    this.icons = new IconService(this.items, this.blocks, this.modelLibrary, this.renderer.atlas)
    // icons drawn from the things as the game shows them
    this.readBack = new ReadBack(this.renderer.renderer)
    this.iconRenderer = new IconRenderer(this.renderer.uniforms, this.renderer.renderer, this.modelLibrary, this.readBack)
    this.icons.render = (id, palette, style, px, finish) => this.iconRenderer.draw(id, palette, style, px, finish)
    this.portraits = new Portraits(this.renderer.uniforms, this.renderer.renderer, this.modelLibrary, this.readBack, (spec) =>
      this.renderer.entityRenderer.create(spec),
    )
    this.icons.figure = (spec, opts) => this.portraits.of(spec, opts)
    this.icons.view = (id, palette, finish) => this.iconRenderer.view(id, palette, finish)
    this.audio = new Audio(this.sounds, this.engineConfig.audio)
    this.particles = new Particles(this.renderer.uniforms, this.renderer.scene, this.particleDefs)
    this.mods = new ModManager({
      isBuiltIn: (id) => this.builtIn.has(id),
      sdk: this.sdk,
      maxBytes: () => this.engineConfig.mods.maxMegabytes * 1024 * 1024,
    })
    this.content.onError = (pack, message) => this.mods.report(pack, message)
    this.sessions = new SessionManager(this)
    this.title = new Title(this)
    // The clock is part of every save; days missed while away are replayed after the session starts.
    this.sessions.saves.register('engine:time', clockSaver(this.time), 'engine')
    this.sessions.saves.register('engine:random', randomSaver(this.random), 'engine')
    // the phone's notifications go with the island
    this.sessions.saves.register(
      'engine:notices',
      { version: NOTICES_VERSION, save: () => this.ui.saveNotices(), load: (d) => this.ui.loadNotices(d) },
      'engine',
    )
    this.renderer.adjustLight = (state, hour) => this.hooks.run('light:adjust', state, { hour })
    this.transit = new RoomTransit(this)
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
      this.ui.toast(t('Контроллер отключился'))
      if (!this.ui.modalOpen.value && !this.ui.cinema.value) this.ui.open('engine:menu')
    }
    // a window is open: the right stick scrolls it, the camera stays as it is
    this.camera.still = () => this.ui.modalOpen.value
    // …and any window, a scene or a hold on the player wants the cursor: the view from the eyes lets the mouse go
    this.camera.busy = () => !!this.ui.openId.value || this.ui.cinema.value || this.ui.holds.locked.value
    // fingers on the screen: bigger buttons and windows
    this.disposers.push(
      effect(() => {
        this.ui.device.value = this.input.device.value
        this.ui.touch.value = this.input.device.value === 'touch'
      }),
    )
    const fit = () => fitUiScale(this.engineConfig.ui.autoScale)
    window.addEventListener('resize', fit)
    this.disposers.push(() => window.removeEventListener('resize', fit))
    this.ui.onWindow = (id, open) => this.events.emit(open ? 'ui:opened' : 'ui:closed', { id })
    this.camera.onZoom = () => this.panel.refresh()
    for (const c of builtinCommands(this)) this.commands.register({ ...c, id: `debug:${c.name}` }, 'engine')
    this.wireEvents()
    this.installEngineSystems()
    this.applyEngineConfig()
  }

  /** Under the sky: on the island, or in an open-air place. */
  get outdoors(): boolean {
    return this.transit.outdoors
  }

  /** Is the player on the way into or out of a room (the veil is up)? */
  get changingPlace(): boolean {
    return this.transit.changing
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
    // a GPU that does not keep up draws fewer pixels; 'auto' quality with frames late even at the smallest render scale
    // goes a level lower. Both are remembered on this device
    this.renderer.onTooSlow = (verdict) => {
      const s = loadUserSettings()
      const device = deviceInfo(this)
      if (verdict === 'slow') {
        log.info(`the GPU does not keep up: fewer pixels (${device.name})`)
        return void updateUserSettings(this, { slowGpu: device.name })
      }
      if (s.quality !== 'auto') return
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
    await this.title.backdrop() // (whoever started the game keeps it covered till then)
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
      // (the island too while a room is shown: it is meshed once one comes out to it)
      this.renderer.island.remeshAll()
      if (this.renderer.chunks !== this.renderer.island) this.renderer.chunks.remeshAll()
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
      if (this.modelLibrary.refresh(this.content.filesVersion)) {
        this.icons.clear()
        this.events.emit('models:changed', {})
      }
      this.portraits.forget()
      this.renderer.entityRenderer.rebuildAll()
    })
  }

  /** `config/<id>.json5` of the game with the active mods' values over them (all, or just some ids). */
  private setConfigFiles(only?: string[]): void {
    const base = parseConfigFiles(this.files.configFiles)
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
    fitUiScale(c.ui.autoScale)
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
    this.marks.onChange(() => this.scheduleModels())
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
      this.renderer.cover.prints.forget()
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
      this.ui.padLook(this.input.look.x, this.input.look.y, ctx.dt, this.engineConfig.pad.scrollSpeed)
    })
    add('engine:pose', 'render', -1000, (ctx) => this.renderer.pose(ctx))
    add('engine:camera', 'render', 900, (ctx) => !this.devConsole.open && this.camera.update(ctx))
    add('engine:cull', 'render', 950, () => this.viewCulled.cull(this.renderer.inView, this.renderer.shownIn))
    let panelRefresh = 0
    add('engine:render', 'render', 1000, (ctx) => {
      this.particles.update(ctx.dt)
      this.audio.listener.x = this.renderer.iso.target.x
      this.audio.listener.z = this.renderer.iso.target.z
      this.time.tick(ctx.dt, this.loop.paused)
      // the clock lights the island; the title has its own hour (sunset)
      this.title.tick(ctx.dt)
      const titleHour = this.title.visible.value ? this.engineConfig.title.hour : -1
      if (this.engineConfig.time.drivesLight) {
        const light = this.engineConfig.light
        const { sunrise, sunset } = this.daylight ?? light
        light.time = titleHour >= 0 ? titleHour : sunHour(this.time.now().hour, sunrise, sunset)
      }
      this.readBack.settle()
      this.renderer.render(ctx)
      this.readBack.mark()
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
    this.ui.window({ id: 'engine:menu', title: 'Меню', component: () => h(GameMenu, { game: this }), onBack: unask }, 'engine')
    this.ui.slot('hud.top', () => h(ClockPill, { game: this, place: 'top' }), 'engine', 0)
    this.ui.slot('hud.time', () => h(ClockPill, { game: this, place: 'corner' }), 'engine', 0)
    this.ui.slot('hud.topRight', () => h(DateCard, { game: this }), 'engine', -10)
    this.ui.slot('hud.topRight', () => h(FpsMeter, { game: this }), 'engine', 100)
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
    this.portraits.dispose()
    this.dyes.dispose()
    this.modelLibrary.fabrics?.dispose()
    this.modelLibrary.dispose()
    this.renderer.dispose()
  }
}
