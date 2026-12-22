import type { Game, GamePlugin } from '../Game'
import { DisposableStack } from '../util/disposables'
import { createLogger } from '../util/log'
import { ownName, type ApiContext } from './api/context'
import { createContentApi } from './api/content'
import { createCoreApi } from './api/core'
import { createInputApi } from './api/input'
import { createMediaApi } from './api/media'
import { createRenderApi } from './api/render'
import { createSessionApi } from './api/session'
import { createUiApi } from './api/ui'
import { createWorldApi } from './api/world'
import type { PluginApi } from './PluginApi'
import type { PluginScope } from './PluginManager'

/**
 * The API object one plugin gets. Every registration made through it is tracked and undone
 * when the plugin unloads (hot reload, session restart) — plugins never clean up by hand.
 */
export function createPluginScope(game: Game, def: GamePlugin): PluginScope<PluginApi> {
  const owner = def.id
  const stack = new DisposableStack()
  const uses = new Set<string>()
  const ctx: ApiContext = {
    game,
    owner,
    track: (fn) => (stack.add(fn), fn),
    ns: (name) => (name.includes(':') ? name : `${owner}:${name}`),
    mine: (what, name) => ownName(owner, what, name),
    builtIn: game.builtIn.has(owner),
    took: (name) => {
      if (!scope.loading) return
      const cut = name.indexOf(':')
      if (cut > 0 && !name.startsWith(owner + ':')) uses.add(name.slice(0, cut))
    },
  }

  const api: PluginApi = {
    id: owner,
    log: createLogger(owner),
    engineConfig: game.engineConfig,
    testing: game.testing,
    ...createCoreApi(ctx),
    ...createContentApi(ctx),
    ...createInputApi(ctx),
    ...createRenderApi(ctx),
    ...createWorldApi(ctx),
    ...createMediaApi(ctx),
    ...createSessionApi(ctx),
    ...createUiApi(ctx),
    onDispose: (fn) => void ctx.track(fn),
  }

  const scope: PluginScope<PluginApi> = {
    api,
    uses,
    loading: false,
    dispose: () => {
      stack.dispose()
      game.registries.removeOwner(owner)
      game.events.emit('plugin:unloaded', { id: owner })
    },
  }
  return scope
}
