import { z } from 'zod'
import type { Game } from '../Game'
import { SaveService, type LoadFailure } from '../save/SaveService'
import { IndexedDbStorage, type SaveStorage } from '../save/storage'
import { decodeWorld, restoreEntities, saveFromJson, saveToJson } from '../save/codec'
import type { SaveData, SaveMeta } from '../save/format'
import { GAME_VERSION } from '../version'
import { createLogger } from '../util/log'
import { t } from '../i18n/i18n'
import { ISLAND_SLOT, extraIslands, keepBackup, settleIsland, swapIsland } from './oneIsland'

const log = createLogger('session')

export const DEFAULT_ISLAND = 'Мой остров'

export interface Session {
  /** Restored from a save (plugins skip first-time setup). */
  loaded: boolean
  slot: string
  /** The island's name. */
  name: string
  /** The player's name ('' = not given). */
  player: string
  createdAt: number
  /** Seconds of play. */
  playTime: number
  /** Only a backdrop for the title screen: never saved. */
  demo: boolean
}

export interface NewSessionOptions {
  seed?: number
  name?: string
  player?: string
  demo?: boolean
  /** A new island starts with its introduction (who you are, the arrival, the first lessons). Default true. */
  intro?: boolean
}

/** Shape check for save files coming from outside (imports), before anything touches the game. */
const SaveShape = z.object({
  format: z.number(),
  meta: z.object({ slot: z.string(), name: z.string(), createdAt: z.number(), savedAt: z.number(), playTime: z.number(), seed: z.number() }).loose(),
  world: z
    .object({
      config: z.record(z.string(), z.unknown()),
      palette: z.array(z.string()),
      chunksX: z.number().int().positive(),
      chunksZ: z.number().int().positive(),
      height: z.number().int().positive(),
      voxels: z.instanceof(Uint32Array),
    })
    .loose(),
  entities: z.array(z.object({ components: z.record(z.string(), z.unknown()) })),
  components: z.record(z.string(), z.number()).optional(),
  plugins: z.record(z.string(), z.object({ version: z.number(), data: z.unknown() })),
})

/**
 * The island being played and its save: new game, load (as a clean session restart), save,
 * autosave, export/import. One profile has one island (`ISLAND_SLOT`); islands left in the slots of
 * older versions are offered for download, swapping in or deleting (see `oneIsland.ts`).
 * All switches go through the game's task queue.
 */
/** What the player is told when part of a save did not load (it is kept in the save as it was). */
export function unreadNotice(failed: readonly LoadFailure[], lost: number, stopped: readonly string[] = []): string {
  const parts: string[] = []
  if (failed.length) parts.push(t('save.unread.data', { plugins: [...new Set(failed.map((f) => f.owner))].join(', ') }))
  if (stopped.length) parts.push(t('save.unread.stopped', { plugins: stopped.join(', ') }))
  if (lost) parts.push(t('save.unread.lost', { count: lost }))
  const told = t('save.unread', { what: parts.join('; ') })
  return failed.length || stopped.length ? `${told} ${t('save.unread.held')}` : told
}

export class SessionManager {
  readonly saves = new SaveService()
  storage: SaveStorage = new IndexedDbStorage()
  session: Session = { loaded: false, slot: ISLAND_SLOT, name: DEFAULT_ISLAND, player: '', createdAt: Date.now(), playTime: 0, demo: true }
  /** True while a session is being (re)built — saving is skipped meanwhile. */
  switching = false
  private sinceSave = 0
  /** The last autosave failed (the player has been told). */
  private saveFailed = false

  constructor(private game: Game) {}

  /** The island's save, if continuing is enabled and there is one (an older version's slots settle first). */
  async latest(): Promise<SaveData | null> {
    if (!this.game.engineConfig.save.autoLoad) return null
    try {
      await this.settle()
      return await this.storage.read(ISLAND_SLOT)
    } catch (e) {
      log.error('could not read saves:', e)
      return null
    }
  }

  /** The one-time move to one island: an older version's newest island takes the empty island place. */
  async settle(): Promise<void> {
    const moved = await settleIsland(this.storage)
    if (moved) log.info(`one island now: "${moved}" moved into ${ISLAND_SLOT}`)
  }

  /** The island's save summary (null: no island yet). */
  async island(): Promise<SaveMeta | null> {
    return (await this.storage.list()).find((m) => m.slot === ISLAND_SLOT) ?? null
  }

  /** Islands left in the slots of older versions (to download, swap in or delete). */
  extras(): Promise<SaveMeta[]> {
    return extraIslands(this.storage)
  }

  /** Play an older version's island instead: the two trade places (the current one is saved first). */
  async swapIn(slot: string): Promise<void> {
    if (!this.session.demo) await this.save()
    await swapIsland(this.storage, slot)
  }

  /**
   * (Re)build the whole game: unload plugins, clear entities, then load plugins again on top of
   * either a fresh island or a save (world voxels → entities → plugin data → plugin start).
   * A save that fails to load leads back to the title screen instead of leaving a broken game.
   */
  start(save: SaveData | null, opts: NewSessionOptions = {}): Promise<void> {
    return this.game.serial(async () => {
      try {
        await this.build(save, opts)
      } catch (e) {
        if (!save) throw e
        log.error('loading the save failed, starting a fresh island:', e)
        // The broken save stays as it is: the fresh island is only a backdrop for the title screen.
        await this.build(null, { demo: true })
        this.game.title.show('main', 'Не получилось загрузить сохранение — оно осталось нетронутым.')
      }
    })
  }

  private async build(save: SaveData | null, opts: NewSessionOptions): Promise<void> {
    const g = this.game
    this.switching = true
    try {
      if (save) save = this.saves.upgrade(save)
      g.plugins.unloadAll()
      g.entities.clear()
      g.camera.follow = null
      this.saves.reset()
      g.interiors.reset()
      g.ui.loadNotices(null) // a new island has none; a saved one brings its own
      g.transit.openSpace(null)
      g.ui.close()
      if (save) {
        const m = save.meta
        this.session = { loaded: true, slot: m.slot, name: m.name, player: m.player ?? '', createdAt: m.createdAt, playTime: m.playTime, demo: false }
        Object.assign(g.worldConfig, save.world.config) // silently: no regenerate-on-change
      } else {
        this.session = {
          loaded: false,
          slot: ISLAND_SLOT,
          name: opts.name || DEFAULT_ISLAND,
          player: opts.player ?? '',
          createdAt: Date.now(),
          playTime: 0,
          demo: opts.demo ?? false,
        }
        // a loaded island brings its own world settings: a new one starts from the config again
        const seed = opts.seed ?? g.worldConfig.seed
        g.config.resetToFile('world')
        g.world.cancelSoon()
        g.worldConfig.seed = seed
        g.time.reset() // a new island starts today
      }
      // what happens by chance starts from the island's seed (a save puts its own rows back when it is read)
      g.random.reset(g.worldConfig.seed)
      g.panel.refresh()
      let unread: { failed: LoadFailure[]; lost: number } = { failed: [], lost: 0 }
      await g.plugins.loadAll(async () => {
        g.reloadContent({ reuseEngine: true })
        if (save) {
          g.world.acceptSteps()
          decodeWorld(save.world, g.world.island)
          g.events.emit('world:generated', { seed: g.worldConfig.seed, ms: 0 })
          this.saves.keepComponentVersions(save.components, g.entities)
          const lost = restoreEntities(save.entities, g.entities, save.components)
          this.saves.keepEntities(lost)
          unread = { failed: this.saves.loadPlugins(save.plugins), lost: lost.length }
          g.events.emit('save:loaded', { slot: save.meta.slot })
        } else {
          await g.world.regenerate()
        }
      })
      for (const id of g.plugins.loadedIds()) g.events.emit('plugin:loaded', { id })
      // a save made in a room: load straight into it (its owner builds it on session:started)
      g.transit.openSpace(g.interiors.current)
      g.panel.sync()
      g.camera.placed = false
      if (!g.camera.follow) g.camera.center()
      g.renderer.syncHills(false)
      g.renderer.chunks.update(g.renderer.iso.target.x, g.renderer.iso.target.z)
      this.sinceSave = 0
      g.events.emit('session:started', { loaded: !!save, slot: this.session.slot })
      void g.renderer.warmUp().catch((e) => log.warn('shader warm-up:', e))
      g.time.flushCatchUp() // days that passed while away (plugins are listening now)
      const stopped = save ? this.stopped(save) : []
      if (save && (unread.failed.length || unread.lost || stopped.length)) {
        g.ui.notify(unreadNotice(unread.failed, unread.lost, stopped))
        await keepBackup(this.storage, save).catch((e) => log.warn('the copy of the island as it was read could not be kept:', e))
      }
      log.info(save ? `loaded "${save.meta.name}" (${save.meta.slot})` : `new island, seed ${g.worldConfig.seed}`)
    } finally {
      this.switching = false
    }
  }

  /** Plugins the save has data of that are here but did not start (their data waits in the save). */
  private stopped(save: SaveData): string[] {
    const { states } = this.game.plugins
    const owners = new Set(Object.keys(save.plugins).map((key) => key.split(':')[0]!))
    return [...owners].filter((id) => ['failed', 'skipped'].includes(states.get(id)?.state ?? ''))
  }

  /** Mods a save was made with that are not working now. */
  missingMods(meta: SaveMeta): string[] {
    const active = new Set(this.game.mods.active().map((m) => m.id))
    return (meta.mods ?? []).filter((m) => !active.has(m.id)).map((m) => m.name)
  }

  /** Save the island (into its one place). */
  async save(): Promise<SaveMeta | null> {
    const slot = ISLAND_SLOT
    if (this.switching || this.session.demo) return null
    const g = this.game
    const meta: SaveMeta = {
      slot,
      name: this.session.name,
      player: this.session.player,
      createdAt: this.session.createdAt,
      savedAt: Date.now(),
      playTime: Math.round(this.session.playTime),
      seed: g.worldConfig.seed,
      mods: g.mods.active(),
      gameVersion: GAME_VERSION,
    }
    const data = this.saves.collect(meta, g.world.island, g.worldConfig, g.entities) // the island, also when saved in a room
    await this.storage.write(data)
    this.session.slot = slot
    this.sinceSave = 0
    g.events.emit('save:saved', { slot })
    return meta
  }

  /** Load the island from its save (a clean session restart). */
  async load(): Promise<void> {
    const data = await this.storage.read(ISLAND_SLOT)
    if (!data) throw new Error('there is no island yet')
    await this.start(data)
  }

  /** A new island takes the place of the old one (the menus offer a downloaded copy first). */
  async newGame(opts: NewSessionOptions = {}): Promise<void> {
    await this.start(null, { ...opts, seed: opts.seed ?? Math.floor(Math.random() * 2 ** 31) })
    await this.save()
  }

  /** A save as a file: the island (default) or an older version's island. */
  async exportSlot(slot = ISLAND_SLOT): Promise<string> {
    const data = await this.storage.read(slot)
    if (!data) throw new Error(`slot "${slot}" is empty`)
    return saveToJson(data)
  }

  /**
   * Replace the island with a save file (a backup or another island). Rejects files that don't look
   * like saves before writing anything; the island played now is not touched until then.
   */
  async replaceFromFile(text: string): Promise<void> {
    let parsed: unknown
    try {
      parsed = saveFromJson(text)
    } catch {
      throw new Error('это не файл сохранения (не JSON)')
    }
    const check = SaveShape.safeParse(parsed)
    if (!check.success) throw new Error('файл сохранения повреждён или не от этой игры')
    const data = this.saves.upgrade(parsed as SaveData)
    data.meta = { ...data.meta, slot: ISLAND_SLOT }
    await this.storage.write(data)
  }

  /** Per frame: play time and timed autosave. */
  tick(dt: number, paused: boolean): void {
    if (this.switching || this.game.title.visible.value) return
    if (!paused) this.session.playTime += dt
    const every = this.game.engineConfig.save.autosaveMinutes * 60
    if (every <= 0) return
    this.sinceSave += dt
    if (this.sinceSave >= every) {
      this.sinceSave = 0
      void this.save().then(
        () => (this.saveFailed = false),
        (e) => {
          log.error('autosave failed:', e)
          if (!this.saveFailed) this.game.ui.toast('Не получается сохранить игру: проверьте место на диске и настройки браузера', { ms: 6000 })
          this.saveFailed = true
        },
      )
    }
  }

  /** Also save when the tab is hidden (closing, switching apps). */
  installSaveOnHide(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && !this.game.title.visible.value && this.game.engineConfig.save.autosaveMinutes > 0) {
        void this.save().catch((e) => log.error('save on hide failed:', e))
      }
    })
  }
}
