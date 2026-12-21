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
  'src/engine/Game.ts': 650,
  'src/engine/engineConfig.ts': 800,
  'src/engine/materials/generate.ts': 650,
  'src/engine/models/ModelLibrary.ts': 1150,
  'src/engine/models/SkinnedLibrary.ts': 800,
  'src/engine/render/Renderer.ts': 1600,
  'src/engine/ui/UiHost.tsx': 750,
  'src/engine/world/land/landMesher.ts': 850,
  'src/plugins/bugs/index.ts': 750,
  'src/plugins/decor/index.ts': 950,
  'src/plugins/expeditions/index.tsx': 900,
  'src/plugins/fishing/index.ts': 1000,
  'src/plugins/house/index.tsx': 1050,
  'src/plugins/items/index.tsx': 850,
  'src/plugins/lighthouse/index.tsx': 700,
  'src/plugins/meadow/index.ts': 1250,
  'src/plugins/museum/interior.ts': 700,
  'src/plugins/nature/index.ts': 900,
  'src/plugins/onboarding/index.tsx': 1250,
  'src/plugins/player/index.tsx': 1050,
  'src/plugins/projects/index.tsx': 700,
  'src/plugins/rooms/index.ts': 1050,
  'src/plugins/scenes/index.tsx': 700,
  'src/plugins/stories/index.tsx': 1000,
  'src/plugins/terrain/gen.ts': 1400,
  'src/plugins/villagers/index.tsx': 1600,
  'src/plugins/wardrobe/index.tsx': 650,
  'src/plugins/weather/index.tsx': 1100,
}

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
})
