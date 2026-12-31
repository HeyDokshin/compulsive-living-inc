/**
 * The measuring tools (`npm run shots`, `npm run profile`, `npm run frame`) reach into the running game from plain JavaScript, so no
 * type check says when a part they read has moved. What they take from the renderer must be there.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const renderer = readFileSync('src/engine/render/Renderer.ts', 'utf8')
/** Written by the tool itself before it is read. */
const OWN = new Set(['drawnFrames'])

/** `short`: the tool calls the renderer `r`. */
function taken(source: string, short: boolean): string[] {
  const names = new Set<string>()
  for (const m of source.matchAll(short ? /(?:(?<![\w.])r|\bg\.renderer|\bgame\.renderer)\.([A-Za-z]\w*)/g : /\b(?:g|game)\.renderer\.([A-Za-z]\w*)/g))
    names.add(m[1]!)
  return [...names].filter((n) => !OWN.has(n)).sort()
}

const member = (name: string) =>
  new RegExp(`^(?:  |    (?=(?:private |readonly )))(?:private |readonly |static )*(?:get |set |async )?${name}\\b\\s*[?!]?\\s*[:=(]`, 'm').test(renderer)

describe('the measuring tools read what the renderer has', () => {
  for (const [tool, short] of [
    ['tools/shots.mjs', true],
    ['tools/profile.mjs', false],
    ['tools/frame.mjs', true],
  ] as const)
    it(`${tool}`, () => {
      const names = taken(readFileSync(tool, 'utf8'), short)
      expect(names).toContain('frameStats')
      expect(names.filter((n) => !member(n))).toEqual([])
    })
})
