/**
 * The one-file game holds its models beside its code, not in it: every .glb is a block of text at the end of the page
 * that the browser does nothing with, until the game reads it (src/engine/assets/files.ts). In the code they were strings
 * nobody could let go of. Tested in tests/tools/model-blocks.test.ts.
 */
import type { Plugin } from 'vite'
import { BLOCK_TYPE } from '../src/engine/assets/files.ts'

/** The page with these files at its end (base64 has no character a page would trip over). */
export function withBlocks(html: string, files: ReadonlyArray<{ name: string; bytes: Uint8Array }>): string {
  const end = html.lastIndexOf('</body>')
  if (end < 0) throw new Error('a page without </body>')
  const blocks = files.map((f) => `<script type="${BLOCK_TYPE}" id="file:${f.name}">${Buffer.from(f.bytes).toString('base64')}</script>\n`)
  return html.slice(0, end) + blocks.join('') + html.slice(end)
}

/** Vite plugin (build only; after `viteSingleFile`, which puts the code into the page). */
export function modelBlocks(): Plugin {
  return {
    name: 'cl-model-blocks',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['index.html']
        if (page?.type !== 'asset') throw new Error('no page in the build')
        const files: Array<{ name: string; bytes: Uint8Array }> = []
        for (const [path, file] of Object.entries(bundle)) {
          if (file.type !== 'asset' || !path.endsWith('.glb')) continue
          files.push({ name: path.slice(path.lastIndexOf('/') + 1), bytes: Buffer.from(file.source) })
          delete bundle[path]
        }
        page.source = withBlocks(String(page.source), files)
      },
    },
  }
}
