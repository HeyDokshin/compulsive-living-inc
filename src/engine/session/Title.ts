import { signal } from '@preact/signals'
import { h } from 'preact'
import type { Game } from '../Game'
import { t } from '../i18n/i18n'
import { createLogger } from '../util/log'
import { placeReady } from './readiness'
import './strings'
import { unask } from './SavesTab'
import { TitleScreen } from './TitleScreen'
import type { NewSessionOptions } from './SessionManager'

const log = createLogger('title')

export type TitleView = 'main' | 'new' | 'islands' | 'mods' | 'settings'

/**
 * The title screen: the latest island (or an unsaved one) as a living backdrop, seen by a drifting
 * camera. While it is up the HUD is hidden, input is paused and nothing is saved.
 */
export class Title {
  readonly visible = signal(false)
  readonly view = signal<TitleView>('main')
  /** A line for the player (a failed load…). */
  readonly note = signal('')
  /** Text shown while an island is being built ('' = not busy). */
  readonly busy = signal('')

  constructor(private game: Game) {}

  show(view: TitleView = 'main', note = ''): void {
    const g = this.game
    this.view.value = view
    this.note.value = note
    g.ui.close()
    g.ui.cover.value = {
      component: () => h(TitleScreen, { game: g }),
      onEscape: () => {
        if (!this.busy.value && !unask()) this.view.value = 'main'
      },
    }
    this.drift = { ...g.engineConfig.title }
    this.findVillage()
    g.camera.cinematic = this.drift
    this.visible.value = true
  }

  /** The drifting camera while the title is up (its centre follows the village as it appears). */
  private drift: { zoom: number; orbit: number; orbitSpeed: number; shift: number; center?: { x: number; z: number } } | null = null
  private readonly center = { x: 0, z: 0 }
  private lookIn = 0

  /** Every frame while the title is up: the village may appear after the title (a backdrop loading). */
  tick(dt: number): void {
    if (!this.visible.value || (this.lookIn -= dt) > 0) return
    this.lookIn = 1
    this.findVillage()
  }

  /** Frame the player's home when available, falling back to the village center. */
  private findVillage(): void {
    const d = this.drift
    const cfg = this.game.engineConfig.title
    if (!d) return
    let x = 0
    let z = 0
    let n = 0
    if (cfg.village)
      for (const e of this.game.entities.world.with('blocker', 'transform')) {
        if (e.home) {
          x = e.transform.x
          z = e.transform.z
          n = 1
          break
        }
        if ((e.blocker.w ?? 1) * (e.blocker.d ?? 1) < cfg.buildingCells) continue
        x += e.transform.x
        z += e.transform.z
        n++
      }
    if (!n) return void delete d.center
    this.center.x = x / n
    this.center.z = z / n
    d.center = this.center
  }

  /** Into the game: the camera glides down to the player. */
  play(): void {
    const g = this.game
    if (!this.visible.value) return
    this.visible.value = false
    g.ui.cover.value = null
    g.camera.cinematic = null
    g.renderer.iso.glide(g.engineConfig.title.glide)
    // a new island's first day, also when it was left (or its ground wasn't ready) before it could begin
    g.sessions.begin()
    g.events.emit('place:opened', { id: g.interiors.current })
  }

  private pathReady(): boolean {
    const chunks = this.game.renderer.chunks
    for (const { transform } of this.game.entities.world.with('player', 'transform')) return chunks.readyThrough(transform.x, transform.z)
    return true
  }

  /** All of where the player is can be seen, and the camera can glide there across the island as the title closes. */
  private async whole(): Promise<void> {
    const { maxWait, readyWait } = this.game.engineConfig.title
    const ready = await placeReady(this.game, { maxWait, again: this.late, path: () => this.pathReady() })
    this.late = ready.state === 'late'
    if (ready.state === 'late') {
      log.warn(`the island is not whole, without: ${ready.missing.join(', ')}`)
      throw new Error(t('Не удалось подготовить остров. Попробуйте ещё раз.'))
    }
    await this.game.renderer.rehearsal.finish(readyWait)
    this.known = this.game.sessions.session
  }

  private async reveal(): Promise<void> {
    await this.whole()
    this.play()
  }

  /** The island behind the title is drawn whole before the title is looked at. One that is late is told of in a line: the menu works without it. */
  async backdrop(): Promise<void> {
    await this.whole().catch((e: unknown) => {
      if (this.visible.value) this.note.value ||= e instanceof Error ? e.message : String(e)
    })
  }

  /** The island that was whole once: only what has come to it since may still be on its way. */
  private known: object | null = null
  /** The last time the island was not whole: asked for once more, it is shown as it is. */
  private late = false

  /** Nothing of the island is still on its way: it can be shown at once. */
  private get there(): boolean {
    const { sessions, renderer, modelLibrary, materialTextures } = this.game
    if (this.known !== sessions.session || !renderer.chunks.terrainReady || !this.pathReady()) return false
    return !modelLibrary.loads.pending && !materialTextures.pending
  }

  /** Back to the island — it may already be the backdrop, unless another window has played it since. */
  async resume(): Promise<void> {
    const { sessions } = this.game
    if (sessions.session.demo || !(await sessions.current())) await this.load()
    else if (this.there) this.play()
    else await this.work(t('Плывём на остров…'), () => this.reveal())
  }

  load(): Promise<void> {
    return this.work(t('Плывём на остров…'), async () => {
      await this.game.sessions.load()
      if (!this.game.sessions.session.demo) await this.reveal()
    })
  }

  /** Mods were switched: rebuild the backdrop with them. */
  applyMods(): Promise<void> {
    return this.work(t('Подключаем моды…'), async () => {
      await this.game.applyMods()
      await this.backdrop()
    })
  }

  create(opts: NewSessionOptions): Promise<void> {
    return this.work(t('Поднимаем остров из моря…'), async () => {
      await this.game.sessions.newGame(opts)
      await this.reveal()
    })
  }

  /** Save and go back to the title. */
  async leaveGame(view: TitleView = 'main'): Promise<void> {
    try {
      const { sessions } = this.game
      // not saved because another window's island is there: the player is being asked what to do with this one
      if (!(await sessions.save()) && !(await sessions.current())) return
      this.show(view)
    } catch (e) {
      log.error('save failed, staying in the game:', e)
      this.game.ui.toast(t('Не получилось сохранить остров — остаёмся в игре'))
    }
  }

  private async work(text: string, fn: () => Promise<void>): Promise<void> {
    if (this.busy.value) return
    this.busy.value = text
    this.note.value = ''
    await new Promise((r) => setTimeout(r, 60)) // let the text show up before the heavy part
    try {
      await fn()
    } catch (e) {
      log.error(e)
      this.note.value = t('Не получилось: {msg}', { msg: e instanceof Error ? e.message : String(e) })
    } finally {
      this.busy.value = ''
    }
  }
}
