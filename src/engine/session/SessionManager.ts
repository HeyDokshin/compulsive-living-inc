import { h } from 'preact'
import { z } from 'zod'
import type { Game } from '../Game'
import { SaveService, type LoadFailure } from '../save/SaveService'
import { IndexedDbStorage, type SaveStorage } from '../save/storage'
import { decodeWorld, restoreEntities, saveFromJson, saveToJson } from '../save/codec'
import { SAVE_FORMAT, type SaveData, type SaveMeta } from '../save/format'
import { GAME_VERSION } from '../version'
import { createLogger } from '../util/log'
import { t } from '../i18n/i18n'
import type { UiHost } from '../ui/UiHost'
import { IslandGuard, markOf } from './IslandGuard'
import { OtherWindow } from './OtherWindow'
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
  /** Its first day is still to begin (`SessionManager.begin`). */
  begin?: { intro: boolean }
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
  private sinceLook = 0
  /** The last autosave failed (the player has been told). */
  private saveFailed = false
  /** Whether the stored island is still this window's own. */
  private readonly guard = new IslandGuard(() => this.storage)
  /** This window has just put another island there itself, and is about to load it. */
  private replacing = false
  /** What covers the screen while it is not. */
  private told: UiHost['cover']['value'] = null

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
    // (on the title nothing is played: the stored island is all there is, whichever window it is of)
    if (this.guard.other && !this.game.title.visible.value) throw new Error(t('otherWindow.title'))
    await this.replace(() => swapIsland(this.storage, slot))
  }

  /** Delete one of the extra islands — if it is still the one that was listed (another window may have swapped it in). */
  async removeExtra(listed: SaveMeta): Promise<void> {
    const there = (await this.storage.list()).find((m) => m.slot === listed.slot)
    if (there && markOf(there) !== markOf(listed)) throw new Error(t('island.listChanged'))
    await this.storage.remove(listed.slot)
  }

  /**
   * Put another island in the place of the one played here. It is loaded next, and until then nothing goes over it, not
   * even a page closing. Should the loading not come, the next look tells the player as if another window had done it.
   */
  private async replace(store: () => Promise<void>): Promise<void> {
    this.replacing = true
    this.sinceLook = 0
    try {
      await store()
    } catch (e) {
      this.replacing = false
      throw e
    } finally {
      this.guard.doubt()
    }
    this.guard.tell()
  }

  /** Is the stored island still the one this window knows? If another window has put its own there, the player is told. */
  async current(): Promise<boolean> {
    if (this.switching || this.session.demo) return true
    const other = await this.guard.check()
    if (this.switching || this.session.demo) return true
    const { ui, title } = this.game
    if (!other) this.hush()
    else if (!this.replacing && !title.visible.value && (!this.told || ui.cover.value !== this.told)) {
      ui.close()
      this.told = { component: () => h(OtherWindow, { game: this.game, other }) }
      ui.cover.value = this.told
    }
    return !other
  }

  /** Nothing to tell of other windows (any more). */
  private hush(): void {
    const { ui } = this.game
    if (this.told && ui.cover.value === this.told) ui.cover.value = null
    this.told = null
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
        this.game.title.show('main', t('Не получилось загрузить сохранение — оно осталось нетронутым.'))
      }
      // (loaded from the menu of the game, or with no title at all: nothing else begins it)
      if (this.game.title.visible.value) return
      this.begin()
      this.game.events.emit('place:opened', { id: this.game.interiors.current })
    })
  }

  /** The first day of a new island, once: when the title closes over it, or right after a load without one. */
  begin(): void {
    const { begin, slot } = this.session
    if (!begin) return
    delete this.session.begin
    this.game.events.emit('session:created', { slot, intro: begin.intro })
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
      g.transit.reset()
      g.ui.loadNotices(null) // a new island has none; a saved one brings its own
      g.transit.openSpace(null)
      g.ui.close()
      this.hush()
      this.guard.adopt(save && save.meta)
      this.replacing = false
      if (save) {
        const m = save.meta
        this.session = {
          loaded: true,
          slot: m.slot,
          name: m.name,
          player: m.player ?? '',
          createdAt: m.createdAt,
          playTime: m.playTime,
          demo: false,
          begin: m.begin,
        }
        Object.assign(g.worldConfig, save.world.config) // silently: no regenerate-on-change
      } else {
        this.session = {
          loaded: false,
          slot: ISLAND_SLOT,
          name: opts.name || t(DEFAULT_ISLAND),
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
      g.transit.resume(g.interiors.current)
      g.panel.sync()
      g.camera.placed = false
      if (!g.camera.follow) g.camera.center()
      g.renderer.syncHills(false)
      g.renderer.chunks.update(g.renderer.iso.target.x, g.renderer.iso.target.z)
      this.sinceSave = 0
      g.events.emit('session:started', { loaded: !!save, slot: this.session.slot })
      void g.renderer.warmUp(g.engineConfig.title.maxWait)
      g.time.flushCatchUp() // days that passed while away (plugins are listening now)
      const stopped = save ? this.stopped(save) : []
      if (save && (unread.failed.length || unread.lost || stopped.length)) {
        g.ui.notify(unreadNotice(unread.failed, unread.lost, stopped))
        await keepBackup(this.storage, save).catch((e) => log.warn('the copy of the island as it was read could not be kept:', e))
      }
      if (save) void this.guard.check()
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

  /**
   * Save the island (into its one place). Not over one that another window has put there since: then nothing is written,
   * and the player is told. `closing`: the page may be gone in a moment, so it is written at once unless there is
   * reason to look first.
   */
  async save(closing = false): Promise<SaveMeta | null> {
    if (this.switching || this.session.demo) return null
    const { session } = this
    if (!(closing && this.guard.sure && !this.replacing)) {
      if (!(await this.current())) return null
      // (while it looked, another island may have been loaded, or be on its way into the storage)
      if (this.switching || this.replacing || session !== this.session) return null
    }
    const data = this.collect()
    await this.guard.write(data)
    this.session.slot = data.meta.slot
    this.sinceSave = 0
    this.game.events.emit('save:saved', { slot: data.meta.slot })
    return data.meta
  }

  /** The island as it is now, as a save. */
  private collect(): SaveData {
    const g = this.game
    const meta: SaveMeta = {
      slot: ISLAND_SLOT,
      name: this.session.name,
      player: this.session.player,
      createdAt: this.session.createdAt,
      savedAt: Date.now(),
      playTime: Math.round(this.session.playTime),
      seed: g.worldConfig.seed,
      mods: g.mods.active(),
      gameVersion: GAME_VERSION,
      ...(this.session.begin && { begin: this.session.begin }),
    }
    return this.saves.collect(meta, g.world.island, g.worldConfig, g.entities) // the island, also when saved in a room
  }

  /** The island as it is played here, saved or not, as a file. */
  exportPlayed(): string {
    return saveToJson(this.collect())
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
    this.session.begin = { intro: opts.intro !== false }
    this.guard.claim()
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
      throw new Error(t('это не файл сохранения (не JSON)'))
    }
    const check = SaveShape.safeParse(parsed)
    if (!check.success) throw new Error(t('файл сохранения повреждён или не от этой игры'))
    if (check.data.format > SAVE_FORMAT) throw new Error(t('файл из более новой версии игры — обновите игру'))
    const data = this.saves.upgrade(parsed as SaveData)
    data.meta = { ...data.meta, slot: ISLAND_SLOT }
    await this.replace(() => this.storage.write(data))
  }

  /** Per frame: play time, a look at what other windows have stored, and timed autosave. */
  tick(dt: number, paused: boolean): void {
    if (this.switching || this.game.title.visible.value) return
    if (!paused) this.session.playTime += dt
    const cfg = this.game.engineConfig.save
    if ((this.sinceLook += dt) >= cfg.watchSeconds) {
      this.sinceLook = 0
      this.replacing = false
      void this.current()
    }
    const every = cfg.autosaveMinutes * 60
    if (every <= 0) return
    this.sinceSave += dt
    if (this.sinceSave >= every) {
      this.sinceSave = 0
      void this.save().then(
        () => (this.saveFailed = false),
        (e) => {
          log.error('autosave failed:', e)
          if (!this.saveFailed) this.game.ui.toast(t('Не получается сохранить игру: проверьте место на диске и настройки браузера'), { ms: 6000 })
          this.saveFailed = true
        },
      )
    }
  }

  /**
   * Also save when the tab is hidden (closing, switching apps), and look at the stored island when it is shown again:
   * it may have been played in another window meanwhile.
   */
  installSaveOnHide(): void {
    const look = () => {
      this.guard.doubt()
      void this.current()
    }
    this.guard.listen(look)
    window.addEventListener('focus', look)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') return look()
      if (document.visibilityState === 'hidden' && !this.game.title.visible.value && this.game.engineConfig.save.autosaveMinutes > 0) {
        void this.save(true).catch((e) => log.error('save on hide failed:', e))
      }
    })
  }
}
