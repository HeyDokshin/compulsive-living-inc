/** What `pieces` of tools/models/characters.json asks of rig_fit.py is in the files: a loose piece follows one bone, whole. */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { places } from '../../tools/models/seams.mjs'
import { boneNames, readSkin } from '../../tools/models/skin_glb.mjs'
import { PACKS } from '../helpers/models'
import { repoPath } from '../helpers/content'

/** A bone, and a box in the table's axes: z is up and the front is -y. */
type Box = [bone: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number]
const TABLE: Record<string, { pieces?: Box[] }> = JSON.parse(readFileSync(repoPath('tools/models/characters.json'), 'utf8'))
const FITTED = Object.entries(TABLE).flatMap(([key, { pieces }]) => (pieces ? [{ key, pieces }] : []))
/** Thinning and packing move a corner by so much at most (the file's units). */
const NEAR = 0.01

/** The number of the loose piece each corner is of: corners of one place, and of one triangle, are of one piece. */
function piecesOf({ position, index }: { position: number[]; index: number[] }): number[] {
  const place = places(position)
  const over = place.map((_, i) => i)
  const root = (i: number): number => {
    while (over[i] !== i) i = over[i] = over[over[i]!]!
    return i
  }
  index.forEach((corner, i) => {
    if (i % 3) over[root(place[corner]!)] = root(place[index[i - 1]!]!)
  })
  return place.map(root)
}

describe('loose pieces of the fitted characters', () => {
  it('are asked of those who have them', () => expect(FITTED.length).toBeGreaterThan(8))

  it.each(FITTED)('stay with their bone, in the full file and the light one: $key', ({ key, pieces }) => {
    const full = PACKS.map((pack) => repoPath(`content/${pack}/models/${key}.glb`)).find(existsSync)!
    for (const path of [full, full.replace('.glb', '_light.glb')]) {
      const file = readFileSync(path)
      const skin = readSkin(file) as { position: number[]; index: number[]; joints: number[]; weights: number[] }
      const [names, of] = [boneNames(file) as string[], piecesOf(skin)]
      const at = (i: number) => [skin.position[i * 3]!, -skin.position[i * 3 + 2]!, skin.position[i * 3 + 1]!]
      const boxes = pieces.map(([bone, ...box]) => {
        const inside = (i: number) => at(i).every((v, k) => v > box[k * 2]! - NEAR && v < box[k * 2 + 1]! + NEAR)
        const beyond = new Set(of.filter((_, i) => !inside(i)))
        return { bone, mine: of.flatMap((piece, i) => (beyond.has(piece) ? [] : [i])) }
      })
      // (a piece in two boxes follows the bone of the later one)
      const bones = new Map(boxes.flatMap(({ bone, mine }) => mine.map((i) => [i, bone] as const)))
      for (const { bone, mine } of boxes) expect(mine.length, `${path}: pieces for ${bone}`).toBeGreaterThan(0)
      for (const [i, bone] of bones) {
        const held = [0, 1, 2, 3].reduce((sum, k) => sum + (names[skin.joints[i * 4 + k]!] === bone ? skin.weights[i * 4 + k]! : 0), 0)
        expect(held, `${path}: corner at ${at(i).map((v) => v.toFixed(3))}, of ${bone}`).toBeGreaterThan(0.99)
      }
    }
  })
})
