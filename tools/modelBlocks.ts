/**
 * The one-file game holds its models beside its code, not in it: every .glb is a block of text at the end of the page
 * that the browser does nothing with, until the game reads it (src/engine/assets/files.ts). In the code they were strings
 * nobody could let go of. Tested in tests/tools/model-blocks.test.ts.
 */
import type { Plugin } from 'vite'
import { BLOCK_TYPE } from '../src/engine/assets/files.ts'
import { appFiles } from './pwa.ts'

/** The page with these files at its end (base64 has no character a page would trip over). */
export function withBlocks(html: string, files: ReadonlyArray<{ name: string; bytes: Uint8Array }>): string {
  const end = html.lastIndexOf('</body>')
  if (end < 0) throw new Error('a page without </body>')
  const blocks = files.map((f) => `<script type="${BLOCK_TYPE}" id="file:${f.name}">${Buffer.from(f.bytes).toString('base64')}</script>\n`)
  return html.slice(0, end) + blocks.join('') + html.slice(end)
}

/**
 * Vite plugin (build only; after `viteSingleFile`, which puts the code into the page): two games of one build.
 * - `dist/index.html`: all of it in one file, to be opened from disk, for the release and the macOS app;
 * - `dist/web/`: the site. The page has the code alone, and each model is a file beside it, fetched when it is needed.
 *   `models.txt` names them: the next release leaves them there for pages that are still open (publish.yml).
 */
export function editions(version: string): Plugin {
  return {
    name: 'cl-editions',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['index.html']
        if (page?.type !== 'asset') throw new Error('no page in the build')
        const html = String(page.source)
        const files: Array<{ name: string; bytes: Uint8Array }> = []
        for (const [path, file] of Object.entries(bundle)) {
          if (file.type !== 'asset' || !path.endsWith('.glb')) continue
          files.push({ name: path.slice(path.lastIndexOf('/') + 1), bytes: Buffer.from(file.source) })
          delete bundle[path]
        }
        const names = files.map((f) => f.name).sort()
        page.source = withBlocks(html, files)
        const web = (name: string, source: string | Uint8Array) => this.emitFile({ type: 'asset', fileName: `web/${name}`, source })
        web('index.html', html)
        web('models.txt', names.join('\n') + '\n')
        for (const f of files) web(`models/${f.name}`, f.bytes)
        for (const f of appFiles(version, names)) web(f.name, f.source)
      },
    },
  }
}
