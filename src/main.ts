import './engine/hmr'
import { Game, type GamePlugin } from './engine/Game'
import { config } from 'zod'
import { ru } from 'zod/locales'
import * as sdk from './sdk'
import { t } from './engine/i18n/i18n'
import { keepForOffline, setupInstall } from './engine/session/install'
import { assetFiles, contentFiles, configFiles, modAssets, modFiles } from './dataFiles'

// Every folder in src/plugins/ with an index.ts (or index.tsx) is a plugin. Add a folder — get a plugin.
const pluginModules = import.meta.glob<{ default: GamePlugin }>('./plugins/*/index.{ts,tsx}', { eager: true })

config(ru()) // messages about invalid data are shown to players (mods, the content editor)

if (import.meta.env.PROD) setupInstall() // the page as an app: manifest, icons, offline copy

// `?test` in the address: a run by automated tests (see Game.testing)
const game = new Game(document.getElementById('app')!, { testing: new URLSearchParams(location.search).has('test') })

globalThis.__CL_HMR__ = {
  plugin: (def) => void game.reloadPlugins([def]),
  data: (content, config, assets) => game.reloadData(content, config, assets),
  mods: (text, assets) => void game.reloadModFolder(text, assets),
}

// The typeface is asked for before anything is drawn on a canvas (price tags, map labels): a canvas doesn't wait for it.
void document.fonts?.load('700 16px Nunito')

const splash = document.getElementById('splash')
void game
  .boot({
    plugins: Object.values(pluginModules).map((m) => m.default),
    contentFiles,
    configFiles,
    assetFiles,
    modFiles,
    modAssets,
    sdk,
  })
  .then(
    () => {
      splash?.classList.add('done')
      setTimeout(() => splash?.remove(), 700)
      keepForOffline()
    },
    (e: unknown) => {
      console.error('the game did not start:', e)
      const again = document.createElement('button')
      again.textContent = t('Ещё раз')
      again.onclick = () => location.reload()
      splash?.firstElementChild?.replaceChildren(t('Игра не запустилась.'))
      splash?.append(again)
    },
  )

// Handy in the browser devtools: `game.entities.world.entities`
Object.assign(globalThis, { game })
