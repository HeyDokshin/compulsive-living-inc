import type { ZodType } from 'zod'
import { EventBus } from './events/EventBus'
import { Hooks } from './events/Hooks'
import { RegistryHub } from './registry/RegistryHub'
import type { Registry } from './registry/Registry'
import { Entities } from './ecs/Entities'
import { Scheduler } from './loop/Scheduler'
import { GameLoop } from './loop/GameLoop'
import { ConfigService } from './config/ConfigService'
import { ContentLoader } from './content/ContentLoader'
import { ServiceRegistry } from './plugins/ServiceRegistry'
import { EngineConfigSchema, WorldConfigSchema, type EngineConfig, type WorldConfig } from './engineConfig'
import { TextureSchema, type TextureDef } from './render/textures'
import { MaterialSchema, type MaterialDef } from './materials/schema'
import { WorldService } from './world/WorldService'
import type { WorldGenStep } from './world/WorldGen'
import { DrawingSchema, type DrawingDef } from './models/drawings'
import { MarkDefSchema, type MarkDef } from './models/markDefs'
import { ModelDefSchema, RigDefSchema, type ModelDef, type RigDef } from './models/defs'
import { ItemDefSchema, type ItemDef } from './items/defs'
import { Interactions, type InteractionDef } from './interact/Interactions'
import { Options, type OptionDef } from './session/options'
import { SoundDefSchema, type SoundDef } from './audio/defs'
import { ParticleDefSchema, type ParticleDef } from './fx/defs'
import { BlockSchema, PrefabSchema, type BlockDef, type CommandDef, type GameEvents, type GameHooks, type PrefabDef } from './types'
import { TimeService } from './time/TimeService'
import { Placement } from './world/Placement'
import { Blockers } from './world/Blockers'
import { WalkService } from './world/WalkService'
import { Interiors } from './world/Interiors'
import { RandomStreams } from './util/RandomStreams'
import { Deeds } from './deeds/Deeds'

/**
 * The simulation, with nothing to show it: registries, entities, the island, the clock, the systems and the
 * loop that runs them. It needs no screen, no sound and no page (`tests/architecture/core.test.ts` keeps three.js
 * and the UI out of what it imports), so an island can be lived on in a test or a script (`engine/headless`).
 * `Game` adds everything that is seen and heard.
 */
export class GameCore {
  readonly events = new EventBus<GameEvents>()
  readonly hooks = new Hooks<GameHooks>()
  readonly registries = new RegistryHub()
  readonly config = new ConfigService()
  readonly scheduler = new Scheduler()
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
  readonly worldgen: Registry<WorldGenStep>
  readonly models: Registry<ModelDef>
  readonly rigs: Registry<RigDef>
  /** Pictures on made things. */
  readonly drawings: Registry<DrawingDef>
  readonly marks: Registry<MarkDef>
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
  readonly interactions: Interactions
  readonly time: TimeService
  readonly blockers: Blockers
  readonly walk: WalkService
  readonly placement: Placement
  /** What somebody did, told once and heard by whoever counts progress. */
  readonly deeds = new Deeds(this.registries)
  /** What happens by chance on the island: a row of numbers for each plugin, from the island's seed. */
  readonly random = new RandomStreams()
  /** Where rooms lie and who is in which. */
  readonly interiors = new Interiors()

  /** Ids mods can't take. */
  readonly builtIn = new Set<string>(['engine', 'world', 'core', 'mods'])
  /** Called at the end of every tick (the keys pressed during it are done with). */
  protected tickEnded: () => void = () => undefined

  constructor(opts: { testing?: boolean } = {}) {
    this.testing = !!opts.testing
    const reg = <T extends { id: string }>(name: string, schema?: ZodType<T>) => this.registries.create<T>(name, schema, 'engine')
    this.blocks = reg('blocks', BlockSchema as ZodType<BlockDef>)
    this.prefabs = reg('prefabs', PrefabSchema as ZodType<PrefabDef>)
    this.commands = reg<CommandDef>('commands')
    this.optionDefs = reg<OptionDef>('options')
    this.textures = reg('textures', TextureSchema as ZodType<TextureDef>)
    this.materialDefs = reg('materials', MaterialSchema as ZodType<MaterialDef>)
    this.worldgen = reg<WorldGenStep>('worldgen')
    this.models = reg('models', ModelDefSchema as ZodType<ModelDef>)
    this.rigs = reg('rigs', RigDefSchema as ZodType<RigDef>)
    this.drawings = reg('drawings', DrawingSchema as ZodType<DrawingDef>)
    this.marks = reg('marks', MarkDefSchema as ZodType<MarkDef>)
    this.items = reg('items', ItemDefSchema as ZodType<ItemDef>)
    this.interactionDefs = reg<InteractionDef>('interactions')
    this.sounds = reg('sounds', SoundDefSchema as ZodType<SoundDef>)
    this.particleDefs = reg('particles', ParticleDefSchema as ZodType<ParticleDef>)

    this.engineConfig = this.config.define('engine', EngineConfigSchema, 'engine')
    // (the clock moves the hour of the light: it is not what the file should keep)
    this.config.transient('engine', ['light.time'])
    this.worldConfig = this.config.define('world', WorldConfigSchema, 'engine')
    this.entities = new Entities(this.prefabs, this.events, this.hooks)
    this.content = new ContentLoader(this.registries)
    this.world = new WorldService(this.worldConfig, this.blocks, this.worldgen, this.events, this.hooks)
    this.loop = new GameLoop(this.scheduler, { tickRate: this.engineConfig.loop.tickRate, onTickEnd: () => this.tickEnded() })
    this.interactions = new Interactions(this.interactionDefs, this.items, this.blocks, this.hooks, this.events)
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
    // The engine's own deeds: an action done, a window opened, a place entered.
    this.events.on('interaction:performed', ({ id, ctx }) => this.deeds.did('interact', { actor: ctx.actor, id, of: 'interactions' }))
    this.events.on('ui:opened', ({ id }) => this.deeds.did('open', { id, facts: { window: id } }))
    this.events.on('interior:changed', ({ id }) => id && this.deeds.did('visit', { id }))
  }

  /**
   * Called by boot once the files of the game and of its mods are in. The queue waits for it: an island
   * asked for earlier (a script, a test on a slow machine) would be built out of no content at all.
   */
  protected prepared: () => void = () => undefined
  private queue: Promise<unknown> = new Promise<void>((done) => (this.prepared = done))
  /** Session switches and hot reloads run one at a time (two quick file saves must not interleave). */
  serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn)
    this.queue = next.catch(() => undefined)
    return next
  }

  reloadContent(opts?: { reuseEngine?: boolean }): string[] {
    const packs = opts?.reuseEngine ? this.content.reloadPluginRegistries() : this.content.reloadAll()
    this.events.emit('content:loaded', { packs })
    return packs
  }
}
