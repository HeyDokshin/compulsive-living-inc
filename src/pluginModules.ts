import type { GamePlugin } from './engine/Game'

// Every folder in src/plugins/ with an index.ts (or index.tsx) is a plugin. Add a folder — get a plugin.
// (Its own module: the plugins load after the language is set, see main.ts.)
export const pluginModules = import.meta.glob<{ default: GamePlugin }>('./plugins/*/index.{ts,tsx}', { eager: true })
