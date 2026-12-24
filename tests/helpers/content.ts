/**
 * Files of the repository as tests read them: by where this file lies, not by the folder the tests were
 * started from (an IDE, or `vitest` run from another directory, has another one).
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import JSON5 from 'json5'

/** The full path of a file given from the repository's root: `repoPath('content/items/items.json5')`. */
export const repoPath = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))

/** A text file of the repository. */
export const repoText = (path: string): string => readFileSync(repoPath(path), 'utf8')

/** A JSON5 file of the repository, parsed (content files: `repoJson5('content/items/items.json5')`). */
export const repoJson5 = <T = unknown>(path: string): T => JSON5.parse(repoText(path)) as T
