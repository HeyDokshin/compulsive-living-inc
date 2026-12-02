/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import JSON5 from 'json5'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { ICON_SIZES, icon, manifest, serviceWorker } from './tools/build/pwa'
import pkg from './package.json' with { type: 'json' }

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * Dev-only endpoint: the in-game debug panel POSTs tuned values here
 * and they are written to config/<id>.json5 (then picked up by HMR).
 */
function devConfigWriter(): Plugin {
  return {
    name: 'cl-dev-config-writer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/config/', (req, res) => {
        const id = decodeURIComponent((req.url ?? '').replace(/^\//, ''))
        if (req.method !== 'POST' || !/^[a-z0-9_-]+$/.test(id)) {
          res.statusCode = 400
          return res.end('bad request')
        }
        let body = ''
        req.on('data', (c) => (body += c))
        req.on('end', async () => {
          try {
            const data = JSON.parse(body)
            const text = `// Saved from the in-game debug panel. Safe to edit by hand.\n${JSON5.stringify(data, null, 2)}\n`
            await writeFile(resolve(root, 'config', `${id}.json5`), text)
            res.end('ok')
          } catch (e) {
            res.statusCode = 500
            res.end(String(e))
          }
        })
      })
    },
  }
}

/**
 * Makes every plugin entry (src/plugins/<id>/index.ts or .tsx) hot-swappable without boilerplate:
 * on change, the new definition is handed to the running game, which unloads and reloads
 * that plugin and its dependents. The world keeps running.
 */
function pluginHotReload(): Plugin {
  return {
    name: 'cl-plugin-hot-reload',
    apply: 'serve',
    transform(code, id) {
      if (!/\/src\/plugins\/[^/]+\/index\.tsx?$/.test(id)) return
      return code + `\nif (import.meta.hot) { import.meta.hot.accept((m) => { if (m?.default) globalThis.__CL_HMR__?.plugin(m.default) }) }\n`
    },
  }
}

/**
 * Next to the one-file build: what installs the game from its page and keeps it for offline play
 * (manifest, service worker, icons). index.html needs none of it; opened from disk it skips them.
 */
function pwaFiles(): Plugin {
  return {
    name: 'cl-pwa-files',
    apply: 'build',
    generateBundle() {
      const icons = ICON_SIZES.map((s) => `icon-${s}.png`)
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest(pkg.version) })
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorker(pkg.version, ['index.html', 'manifest.webmanifest', ...icons]) })
      ICON_SIZES.forEach((s, i) => this.emitFile({ type: 'asset', fileName: icons[i]!, source: icon(s) }))
    },
  }
}

export default defineConfig(({ command }) => ({
  // Build = one self-contained dist/index.html (scripts, worker, content inlined):
  // open it with a double click, no server needed.
  base: './',
  plugins: [devConfigWriter(), pluginHotReload(), ...(command === 'build' ? [viteSingleFile(), pwaFiles()] : [])],
  // UI is written in TSX with Preact.
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  resolve: {
    alias: {
      '@sdk': resolve(root, 'src/sdk/index.ts'),
      '@engine': resolve(root, 'src/engine'),
    },
  },
  build: {
    chunkSizeWarningLimit: 4000,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
}))
