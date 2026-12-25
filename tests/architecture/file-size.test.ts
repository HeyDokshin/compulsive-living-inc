import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { ROOT, SRC, walkTs } from './sources'

/** A source file holds one thing; past this many lines it usually holds several. */
const LIMIT = 600
/** A listed file this far under its ceiling gets the ceiling lowered. */
const STEP = 50

/**
 * Files that were over the limit when the rule came (0.79), each with its own ceiling. The list
 * only shrinks: split a file (the entry of a plugin wires things up; what it wires lives in modules
 * beside it), then lower its ceiling or take it off the list. Nothing new is added here.
 */
const KNOWN: Record<string, number> = {
  'src/engine/ui/UiHost.tsx': 750,
  'src/plugins/bugs/index.ts': 750,
  'src/plugins/decor/index.ts': 950,
  'src/plugins/expeditions/index.tsx': 900,
  'src/plugins/fishing/index.ts': 1000,
  'src/plugins/house/index.tsx': 940,
  'src/plugins/items/index.tsx': 630,
  'src/plugins/lighthouse/index.tsx': 700,
  'src/plugins/museum/interior.ts': 650,
  'src/plugins/nature/index.ts': 850,
  'src/plugins/player/index.tsx': 1000,
  'src/plugins/projects/index.tsx': 700,
  'src/plugins/rooms/index.ts': 1000,
  'src/plugins/scenes/index.tsx': 700,
  'src/plugins/stories/index.tsx': 1000,
  'src/plugins/wardrobe/index.tsx': 650,
}

/** What the list held when it was last made shorter: the files on it, and their ceilings added up. Both only go down. */
const LISTED = 16
const CEILINGS = 13170

describe('file size', () => {
  const sizes = new Map<string, number>()
  for (const file of walkTs(SRC)) sizes.set(relative(ROOT, file).split('\\').join('/'), readFileSync(file, 'utf8').split('\n').length - 1)

  it('keeps source files under the limit', () => {
    const over: string[] = []
    for (const [file, lines] of sizes) {
      const ceiling = KNOWN[file] ?? LIMIT
      if (lines > ceiling) over.push(`${file}: ${lines} lines (ceiling ${ceiling}) — move a part of it into a module of its own`)
    }
    expect(over).toEqual([])
  })

  it('lowers the ceilings as files shrink', () => {
    const stale: string[] = []
    for (const [file, ceiling] of Object.entries(KNOWN)) {
      const lines = sizes.get(file)
      if (lines === undefined) stale.push(`${file}: gone — take it off the list`)
      else if (lines <= LIMIT) stale.push(`${file}: ${lines} lines — take it off the list`)
      else if (lines <= ceiling - STEP) stale.push(`${file}: ${lines} lines — lower its ceiling to ${Math.ceil(lines / STEP) * STEP}`)
    }
    expect(stale).toEqual([])
  })

  it('adds nothing to the list, and raises no ceiling', () => {
    // (exactly: a pin above the list would leave room to raise a ceiling by as much)
    expect(Object.keys(KNOWN).length, 'the list only gets shorter; then lower LISTED too').toBe(LISTED)
    expect(
      Object.values(KNOWN).reduce((a, b) => a + b, 0),
      'this only goes down: after lowering a ceiling, lower CEILINGS to the sum',
    ).toBe(CEILINGS)
  })
})
