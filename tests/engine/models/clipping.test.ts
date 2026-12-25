/** The characters' own skin, posed as the game poses it: what goes through what, for everyone and with everything in hand. */
import { Group, Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cast, handInBody, type Actor } from '../../helpers/cast'

let all: Actor[] = []
/** The same from their lighter files: enough to measure a whole body by. */
let light: Actor[] = []
beforeAll(async () => {
  all = await cast()
  light = await cast(undefined, true)
}, 60_000)
afterAll(() => void vi.unstubAllGlobals())

const socket = (a: Actor, name: string) => a.view.getObjectByName(name)!
/** Where a held thing's grip is: a rig's fist in the socket (see `heldView.ts`). */
const gripOf = (a: Actor, name: string) => new Vector3(0, -3.4, 0.4).applyMatrix4(socket(a, name).matrixWorld)
const worst = (list: readonly (readonly [string, number])[]) => [...list].sort((x, y) => y[1] - x[1])[0]!

describe('a thing in the hand', () => {
  it('has fingers of its own to close round it, on both hands of everyone', () => {
    for (const a of all)
      for (const bone of ['fingersR', 'tipsR', 'thumbR', 'fingersL', 'tipsL', 'thumbL']) expect(socket(a, bone), `${a.id} ${bone}`).toBeTruthy()
  })

  it('is held: the closed fingers lie on the far side of the handle, the open hand keeps them on the near one', () => {
    for (const a of all) {
      const hand = socket(a, 'handR')
      // how far the fingertips have come over the palm, past the middle of the handle (blocks)
      const over = () => {
        const at = hand.worldToLocal(gripOf(a, 'armR'))
        const size = hand.getWorldScale(new Vector3()).x
        const tips = a.points((b) => b === 'tipsR').map((p) => hand.worldToLocal(p))
        return Math.max(...tips.map((p) => at.x - p.x)) * size
      }
      a.anim.gait(0)
      a.play(0.6)
      const open = over()
      const thing = new Group()
      socket(a, 'armR').add(thing)
      a.play(0.6)
      const closed = over()
      thing.removeFromParent()
      expect(closed, `${a.id}: open ${open.toFixed(3)}, closed ${closed.toFixed(3)}`).toBeGreaterThan(0.02)
      expect(closed).toBeGreaterThan(open + 0.015)
    }
  })

  it('stands as the character does: upright in the fist, level on the palm, plumb from the hanging arm', () => {
    for (const a of all)
      for (const name of ['armR', 'palmR', 'hangR']) {
        const thing = new Group()
        socket(a, name).add(thing)
        a.anim.gait(0)
        a.play(1)
        const up = new Vector3(0, 1, 0).transformDirection(thing.matrixWorld)
        thing.removeFromParent()
        // (one breathes, sways and looks about meanwhile)
        expect(up.y, `${a.id} ${name}`).toBeGreaterThan(0.95)
      }
  })
})

describe('the hands and the body', () => {
  /** Deepest a hand goes into the trunk (blocks): a sleeve's brush, no more. The fox's bag is the widest of all. */
  const DEEP = 0.065
  const FOX = 0.09

  it('do not go through each other, standing, walking or running', () => {
    const found: [string, number][] = []
    for (const a of light) {
      let deep = 0
      const watch = (seconds: number) => {
        for (let t = 0; t < seconds; t += 0.1) {
          a.play(0.1)
          deep = Math.max(deep, handInBody(a, 'R'), handInBody(a, 'L'))
        }
      }
      a.anim.gait(0)
      watch(0.5)
      a.anim.gait(1, 2.4)
      watch(1.1)
      a.anim.gait(1.375, 3.3)
      watch(0.8)
      if (a.id === 'villagers:iriska') expect(deep).toBeLessThan(FOX)
      else found.push([a.id, deep])
    }
    const [who, deep] = worst(found)
    expect(deep, who).toBeLessThan(DEEP)
  })
})

describe('tails and the ground', () => {
  it('a tail lies on the ground, also when its owner crouches', () => {
    const found: [string, number][] = []
    for (const a of light) {
      a.anim.gait(0)
      a.play(1)
      const watch = () => found.push([a.id, -Math.min(...a.points((b) => b.startsWith('soft')).map((p) => p.y), 0)])
      watch()
      a.anim.once('pickup')
      for (let i = 0; i < 6; i++) {
        a.play(0.1)
        watch()
      }
      a.play(0.5)
    }
    const [who, deep] = worst(found)
    expect(deep, who).toBeLessThan(0.04)
  })
})
