/** The voxel models of the content as the game reads them. */
import { existsSync, readdirSync } from 'node:fs'
import { ModelDefSchema, type ModelDef } from '../../src/engine/models/defs'
import { repoJson5, repoPath } from './content'
import type { PictureSet } from '../../src/engine/models/pictures'

export const PACKS = readdirSync(repoPath('content'))

/** The models of a pack (a list, or a file with `entries`); none where the pack has no models. */
export const modelsOf = (pack: string): ModelDef[] => {
  const file = `content/${pack}/models.json5`
  if (!existsSync(repoPath(file))) return []
  const raw = repoJson5(file)
  return (Array.isArray(raw) ? raw : (raw as { entries: unknown[] }).entries).map((d) => ModelDefSchema.parse(d))
}

/** The pictures of a character that has none. */
export const noPictures = () =>
  ({
    ...{ seen: true, unseen: 0, resting: false, misfit: false, url: '', rest() {}, dispose() {}, passed() {}, lost: () => false },
    ...{ hold: () => Promise.resolve(), letGo() {}, closely: () => () => {}, seenAt() {}, sizeOf: () => ({ width: 1, height: 1 }), dyedFrom: () => () => {} },
  }) as unknown as PictureSet
