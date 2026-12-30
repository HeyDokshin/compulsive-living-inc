/** The models of the one-file game lie at the end of its page, where nothing runs them. */
import { expect, it } from 'vitest'
import { withBlocks } from '../../tools/modelBlocks'

it('every file is a block by its name before the page ends, whatever the page holds', () => {
  const html = '<head><script type="module">const a = "$& </body> x"</script></head><body><div id="app"></div></body></html>'
  const out = withBlocks(html, [{ name: 'boy-1.glb', bytes: new Uint8Array([0, 255, 7]) }])
  expect(out).toBe(
    '<head><script type="module">const a = "$& </body> x"</script></head><body><div id="app"></div>' +
      '<script type="application/octet-stream" id="file:boy-1.glb">AP8H</script>\n</body></html>',
  )
})

it('a page it cannot be put on is an error', () => expect(() => withBlocks('<p>', [])).toThrow())
