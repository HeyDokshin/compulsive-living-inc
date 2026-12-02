import './engine/hmr'
// first: the language, before anything builds texts
import './language'
import { Game } from './engine/Game'
import { currentLocale } from './engine/i18n'
import { config } from 'zod'
import { ru } from 'zod/locales'
import * as sdk from './sdk'
import { assetFiles, contentFiles, configFiles, modAssets, modFiles } from './dataFiles'
import { pluginModules } from './pluginModules'

// messages about invalid data are shown to players (mods, the content editor): in Russian too
if (currentLocale() === 'ru') config(ru())

const game = new Game(document.getElementById('app')!)

globalThis.__CL_HMR__ = {
  plugin: (def) => void game.reloadPlugins([def]),
  data: (content, config, assets) => game.reloadData(content, config, assets),
  mods: (text, assets) => void game.reloadModFolder(text, assets),
}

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
  .finally(() => {
    splash?.classList.add('done')
    setTimeout(() => splash?.remove(), 700)
  })

// Served from the web (not opened from disk): installable, and kept for offline play.
if (import.meta.env.PROD && location.protocol.startsWith('http')) {
  const link = (rel: string, href: string) => document.head.append(Object.assign(document.createElement('link'), { rel, href }))
  link('manifest', 'manifest.webmanifest')
  link('apple-touch-icon', 'icon-192.png')
  if ('serviceWorker' in navigator) void navigator.serviceWorker.register('sw.js').catch(() => undefined)
}

// Handy in the browser devtools: `game.entities.world.entities`
Object.assign(globalThis, { game })
