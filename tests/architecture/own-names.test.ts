/** Every kind of name that others see, or that a save keeps, is checked to be the plugin's own where it is made. */
import { expect, it } from 'vitest'
import { repoText } from '../helpers/content'

/** The API files, and the kinds of name each makes through `ctx.mine` (which refuses a name of another plugin). */
const KINDS: Record<string, string[]> = {
  'core.ts': ['Event', 'Component', 'Service'],
  'session.ts': ['Claim'],
  'ui.ts': ['Window'],
  'world.ts': ['Room'],
  'render.ts': ['Ground layer'],
}

it.each(Object.entries(KINDS))('%s passes its names through the rule', (file, kinds) => {
  // (code only: a call named in a comment does not count)
  const code = repoText(`src/engine/plugins/api/${file}`)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  for (const kind of kinds) expect(code, `${file}: ${kind}`).toMatch(new RegExp(`\\bmine\\(\\s*['"]${kind}['"]`))
})
