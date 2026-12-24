import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT, SRC, walkTs } from './sources'

/**
 * The UI library does not add "px" to a bare number in a style object: `width: 20` is dropped by the browser,
 * and the thing silently has no size (the pattern editor's cells once had no height). Sizes are written with units.
 */
const SIZE =
  /\b(?:width|height|minWidth|maxWidth|minHeight|maxHeight|borderRadius|gap|rowGap|columnGap|fontSize|top|left|right|bottom|inset|(?:padding|margin)(?:Top|Bottom|Left|Right)?): [1-9]\d*(?:\.\d+)?\s*[,}\n]/g

describe('style sizes in the interface', () => {
  it('carry their units', () => {
    const bare: string[] = []
    for (const file of walkTs(SRC)) {
      if (!file.endsWith('.tsx')) continue
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, i) => {
        if (line.match(SIZE)) bare.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(bare).toEqual([])
  })
})
