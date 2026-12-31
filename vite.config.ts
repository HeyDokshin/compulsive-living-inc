/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import JSON5 from 'json5'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { editions } from './tools/modelBlocks.ts'

const root = fileURLToPath(new URL('.', import.meta.url))
const version = (JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { version: string }).version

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

export default defineConfig(({ command }) => ({
  // Build = one self-contained dist/index.html (scripts, worker, content inlined):
  // open it with a double click, no server needed. In dist/web the same game for the site: its models are files of
  // their own, and beside the page are the manifest, icons and service worker (installed as an app, works without a network).
  base: './',
  plugins: [devConfigWriter(), pluginHotReload(), ...(command === 'build' ? [viteSingleFile(), editions(version)] : [])],
  // UI is written in TSX with Preact.
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  resolve: {
    alias: {
      '@sdk': resolve(root, 'src/sdk/index.ts'),
      '@engine': resolve(root, 'src/engine'),
      '@shared': resolve(root, 'src/shared'),
    },
  },
  build: {
    chunkSizeWarningLimit: 4000,
    rolldownOptions: { output: { assetFileNames: 'models/[name]-[hash][extname]' } },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // the slow walks run on GitHub only (playwright.ci.config.ts, .github/workflows)
    exclude: ['tests/ci/**', 'node_modules/**'],
    // the test files share workers (no module state leaks between them): 2 s instead of 5
    isolate: false,
    // a test that builds a whole island takes a second or two alone, and past the usual 5 s on a busy machine
    testTimeout: 20_000,
    hookTimeout: 60_000,
    // …so nothing a test changes may outlive it: spies and stubbed globals are put back after every test,
    // and tests/setup.ts puts back the language
    restoreMocks: true,
    unstubGlobals: true,
    setupFiles: ['tests/setup.ts'],
  },
}))
