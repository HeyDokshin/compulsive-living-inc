import type { Game, GamePlugin } from '../Game'
import { GameCore } from '../GameCore'
import { parseConfigFiles } from '../config/files'
import { Input } from '../input/Input'
import { createPluginScope } from '../plugins/createPluginApi'
import type { PluginApi } from '../plugins/PluginApi'
import { PluginManager } from '../plugins/PluginManager'
import { MemoryStorage } from '../save/storage'
import { RoomTransit } from '../session/RoomTransit'
import { SessionManager, type NewSessionOptions } from '../session/SessionManager'
import { clockSaver } from '../time/TimeService'
import { randomSaver } from '../util/RandomStreams'
import { UiHost } from '../ui/UiHost'
import { orQuiet, quietPage } from './quiet'

export interface HeadlessOptions {
  plugins: GamePlugin[]
  /** `{ '/content/<pack>/<registry>.json5': rawText }` */
  contentFiles: Record<string, string>
  /** `{ '/config/<id>.json5': rawText }` */
  configFiles?: Record<string, string>
  /** The island to start on (default: the world config's seed, no introduction). */
  island?: NewSessionOptions
}

const DAY_MS = 86_400_000

/**
 * The game with nothing to show it: the real simulation (`GameCore`), the real plugins, sessions and saves (kept in
 * memory), and no renderer, sound or page. What plugins ask of those answers quietly (`quiet`). Ticks run when
 * asked (`tick`, `days`); the `frame` and `render` phases never do.
 */
export class HeadlessGame extends GameCore {
  readonly input = new Input()
  readonly ui = new UiHost()
  readonly sessions: SessionManager
  readonly transit: RoomTransit
  readonly plugins: PluginManager<PluginApi>
  /** No mods here: the game's own plugins and content only. */
  readonly mods = orQuiet({
    active: () => [],
    contentFiles: () => ({}),
    assetFiles: () => ({}),
    configIds: () => [],
    list: () => [],
  })
  /**
   * No figures to draw, but how wide each is, is known from its data: things are placed and saved by it. And nothing of a
   * picture is ever still on its way (`placeReady`).
   */
  readonly modelLibrary = orQuiet({
    skinned: orQuiet({ wide: (id: string) => this.models.get(id)?.skinned?.wide ?? null }),
    loads: { pending: 0, done: 0 },
  })
  readonly materialTextures = orQuiet({ pending: 0 })
  readonly renderer = orQuiet({ chunks: orQuiet({ terrainReady: true, meshedCount: 1, pending: 0 }) })
  /** This game as the engine's parts know it: what it has not got answers quietly. */
  private readonly whole = orQuiet(this) as unknown as Game

  constructor() {
    super({ testing: true })
    quietPage()
    this.tickEnded = () => this.input.endTick()
    this.sessions = new SessionManager(this.whole)
    this.sessions.storage = new MemoryStorage()
    this.sessions.saves.register('engine:time', clockSaver(this.time), 'engine')
    this.sessions.saves.register('engine:random', randomSaver(this.random), 'engine')
    this.transit = new RoomTransit(this.whole)
    this.plugins = new PluginManager((def) => createPluginScope(this.whole, def))
  }

  /** Under the sky: on the island, or in an open-air place. */
  get outdoors(): boolean {
    return this.transit.outdoors
  }

  get changingPlace(): boolean {
    return this.transit.changing
  }

  /** Take the files and the plugins, and start an island. */
  async boot(opts: HeadlessOptions): Promise<void> {
    for (const p of opts.plugins) {
      this.builtIn.add(p.id)
      this.plugins.register(p)
    }
    for (const path of Object.keys(opts.contentFiles)) {
      const pack = /content\/([a-z0-9_-]+)\//.exec(path)?.[1]
      if (pack) this.builtIn.add(pack)
    }
    this.content.setFiles(opts.contentFiles, {})
    for (const [id, data] of parseConfigFiles(opts.configFiles ?? {})) this.config.setFileData(id, data)
    this.prepared()
    await this.sessions.start(null, { intro: false, ...opts.island })
    this.events.emit('engine:started', {})
  }

  /** Run so many ticks of the simulation; the clock goes on by as much. */
  tick(count = 1): void {
    for (let i = 0; i < count; i++) {
      this.loop.tickNow()
      this.time.tick(this.loop.dt, false)
    }
  }

  /** Let so many days pass, one at a time, with `ticks` of the simulation in each. */
  days(count: number, ticks = 1): void {
    for (let i = 0; i < count; i++) {
      this.time.shift(DAY_MS)
      this.tick(ticks)
    }
  }
}

/** A game with nothing to show it, on a new island. */
export async function headless(opts: HeadlessOptions): Promise<HeadlessGame> {
  const game = new HeadlessGame()
  await game.boot(opts)
  return game
}
