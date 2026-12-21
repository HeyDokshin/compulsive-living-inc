import type { EngineConfig } from '../engineConfig'
import type { Dispose } from '../util/disposables'
import type { Logger } from '../util/log'
import type { ContentApi } from './api/content'
import type { CoreApi } from './api/core'
import type { InputApi } from './api/input'
import type { MediaApi } from './api/media'
import type { RenderApi } from './api/render'
import type { SessionApi } from './api/session'
import type { UiApi } from './api/ui'
import type { WorldApi } from './api/world'

/**
 * Everything a plugin can do. Every registration made through this object belongs to the plugin
 * and is removed automatically when it unloads or hot-reloads — no manual cleanup needed.
 *
 * The parts live in `api/`, one file per domain (its types and how it is built from the engine):
 * a new extension point goes into the file of its domain, or into a new one listed here.
 */
export interface PluginApi extends CoreApi, ContentApi, InputApi, RenderApi, WorldApi, MediaApi, SessionApi, UiApi {
  /** Plugin id = namespace. */
  readonly id: string
  readonly log: Logger
  /** Read-only engine settings (camera, light, loop). */
  readonly engineConfig: Readonly<EngineConfig>
  /** Started by automated tests (`?test` in the address): skip what only gets in their way, such as cards popping up. */
  readonly testing: boolean

  /** Register any extra cleanup. */
  onDispose(fn: Dispose): void
}
