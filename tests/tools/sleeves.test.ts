import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Skin } from '../../tools/models/seams.mjs'
import { boneNames, readSkin } from '../../tools/models/skin_glb.mjs'
import { wholeSleeves } from '../../tools/models/sleeve_weights.mjs'
import { repoPath } from '../helpers/content'

const BONES = ['spine', 'upper_arm.L', 'forearm.L', 'upper_arm.R']
const AT = { edge: 0.4, under: 0.7, over: 1.2, shoulder: 0.3 }

const armShare = (skin: Skin, bones: string[], i: number) =>
  [0, 1, 2, 3].reduce((s, k) => s + (/arm|hand|middle|thumb/.test(bones[skin.joints[i * 4 + k]!]!) ? skin.weights[i * 4 + k]! : 0), 0)

/** Corners in a row from the body out along the underside of a sleeve, all of them left on the spine but the last. */
const row = (xs: number[], y: number, joints: number[], weights: number[]): Skin => ({
  position: xs.flatMap((x) => [x, y, 0]),
  normal: xs.flatMap(() => [0, -1, 0]),
  uv: xs.flatMap((x) => [x, 0]),
  joints: xs.flatMap(() => joints),
  weights: xs.flatMap(() => weights),
  index: xs.slice(2).flatMap((_, i) => [i, i + 1, i + 2]),
})

describe('sleeves on the arms', () => {
  it('gives the arm all of the sleeve, gently at the armpit, and keeps what is upper and lower arm', () => {
    const skin = row([0.1, 0.25, 0.3, 0.35, 0.5, 0.6], 0.8, [0, 1, 2, 0], [0.8, 0.05, 0.15, 0])
    expect(wholeSleeves(skin, BONES, AT)).toBeGreaterThan(0)
    const shares = [0, 1, 2, 3, 4, 5].map((i) => armShare(skin, BONES, i))
    expect(shares[0]).toBeCloseTo(0.2)
    expect(shares[4]).toBeCloseTo(1)
    expect(shares[5]).toBeCloseTo(1)
    for (let i = 1; i < 6; i++) expect(shares[i]!).toBeGreaterThanOrEqual(shares[i - 1]! - 1e-6)
    // the elbow stays where it was
    expect(skin.weights[5 * 4 + 2]! / skin.weights[5 * 4 + 1]!).toBeCloseTo(3)
  })

  it('takes the arm of its own side where a corner had none, and leaves a hat and a hem alone', () => {
    const right = row([-0.5, -0.55, -0.6], 0.9, [0, 0, 0, 0], [1, 0, 0, 0])
    wholeSleeves(right, BONES, AT)
    for (let i = 0; i < 3; i++) {
      const own = [0, 1, 2, 3].filter((k) => right.weights[i * 4 + k]! > 0.5)
      expect(own.map((k) => BONES[right.joints[i * 4 + k]!])).toEqual(['upper_arm.R'])
    }
    for (const y of [1.6, 0.4]) expect(wholeSleeves(row([0.5, 0.55, 0.6], y, [0, 0, 0, 0], [1, 0, 0, 0]), BONES, AT)).toBe(0)
  })

  it.each(['klyaksa', 'klyaksa_light'])('%s: no part of a sleeve stays behind when an arm goes up', (name) => {
    const bytes = readFileSync(repoPath(`content/villagers/models/${name}.glb`))
    const skin = readSkin(bytes)
    const bones = boneNames(bytes)
    const left = []
    for (let i = 0; i < skin.position.length / 3; i++) {
      const [x, y] = [Math.abs(skin.position[i * 3]!), skin.position[i * 3 + 1]!]
      if (x > 0.42 && y > 0.79 && y < 1.1 && armShare(skin, bones, i) < 0.98) left.push([x, y])
    }
    expect(left).toEqual([])
  })
})
