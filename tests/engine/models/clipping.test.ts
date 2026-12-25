/** The characters' own skin, posed as the game poses it: what goes through what, for everyone and with everything in hand. */
import { Group, Line3, Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cast, handInBody, type Actor } from '../../helpers/cast'
import { repoJson5 } from '../../helpers/content'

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

/** (hundreds of poses of thousands of corners: a busy machine takes its time) */
vi.setConfig({ testTimeout: 60_000 })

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

/** The tools held upright in the fist: how each is tilted, how far its working end is from the grip and how thick (blocks, as drawn in the hand). */
const HELD = 1.2
type Held = { grip?: number[]; tilt?: number; scale?: number; hang?: boolean }
const models = new Map(
  ['items', 'balloons'].flatMap((p) => repoJson5<{ id: string; scale: number; layers: string[][] }[]>(`content/${p}/models.json5`)).map((m) => [m.id, m]),
)
const TOOLS = ['items', 'balloons']
  .flatMap((p) => repoJson5<{ entries: { id: string; model: string; tags?: string[]; held?: Held }[] }>(`content/${p}/items.json5`).entries)
  .filter((i) => i.tags?.includes('core:tools') && i.held?.grip && !i.held.hang)
  .map(({ id, model, held }) => {
    const m = models.get(model)!
    const tilt = held!.tilt ?? 0
    const size = HELD * (held!.scale ?? 1)
    const down = Math.abs(tilt) > Math.PI / 2
    const reach = down ? held!.grip![1]! / 16 : m.layers.length * m.scale - held!.grip![1]! / 16
    const thick = (Math.min(m.layers[0]!.length, m.layers[0]![0]!.length) * m.scale) / 2
    return { id, tilt, reach: (down ? -reach : reach) * size, thick: thick * size }
  })

describe('a tool and the face', () => {
  it('keep apart, standing, walking and running', () => {
    expect(TOOLS.length).toBeGreaterThan(4)
    const found: [string, number][] = []
    const from = new Vector3()
    const to = new Vector3()
    const near = new Vector3()
    const line = new Line3(from, to)
    for (const a of light) {
      const things = TOOLS.map((tool) => {
        const thing = new Group()
        thing.position.set(0, -3.4, 0.4)
        thing.rotation.x = tool.tilt
        socket(a, 'armR').add(thing)
        return { ...tool, thing }
      })
      for (const [pace, ground] of [
        [0, 0],
        [1, 2.4],
        [1.375, 3.3],
      ] as const) {
        a.anim.gait(pace, ground || undefined)
        a.play(0.6)
        for (let i = 0; i < 9; i++) {
          a.play(0.1)
          const head = a.points((b) => b === 'spine005' || b === 'spine004', 3)
          for (const { id, reach, thick, thing } of things) {
            from.set(0, reach * 0.55 * 12, 0).applyMatrix4(thing.matrixWorld)
            to.set(0, (reach - Math.sign(reach) * thick) * 12, 0).applyMatrix4(thing.matrixWorld)
            let gap = Infinity
            for (const p of head) gap = Math.min(gap, line.closestPointToPoint(p, true, near).distanceTo(p))
            found.push([`${a.id} ${id} at ${pace}`, thick - gap])
          }
        }
      }
      for (const { thing } of things) thing.removeFromParent()
    }
    const [who, deep] = worst(found)
    // (a net's soft bag may brush the hair)
    expect(deep, who).toBeLessThan(0.02)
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

describe('tools at work', () => {
  const heldOf = (id: string) =>
    repoJson5<{ entries: { id: string; held: { use: number; turn?: number; grip: number[] } }[] }>('content/items/items.json5').entries.find(
      (i) => i.id === id,
    )!.held
  /** Where the ends of the thing are (sixteenths, from its grip) as the move takes effect. */
  const atHit = (a: Actor, move: string, name: string, id: string, ...ends: [number, number, number][]) => {
    const { use, turn = 0 } = heldOf(id)
    const thing = new Group()
    thing.position.set(0, -3.4, 0.4)
    thing.rotation.set(use, turn, 0)
    socket(a, name).add(thing)
    a.anim.gait(0)
    a.play(1)
    a.anim.once(move)
    a.play(a.anim.hit(move))
    const out = ends.map((p) => thing.localToWorld(new Vector3(...p).multiplyScalar((HELD * 12) / 16)))
    thing.removeFromParent()
    a.play(1)
    return out
  }

  it('a shovel goes into the ground by its blade, in front of the digger', () => {
    for (const a of light)
      for (const id of ['core:shovel', 'landscaping:big_shovel']) {
        const [blade, top] = atHit(a, 'dig', 'armR', id, [0, -heldOf(id).grip[1]!, 0], [0, 3.4, 0])
        expect(blade!.y, `${a.id} ${id}`).toBeLessThan(0.12)
        expect(blade!.z, `${a.id} ${id}`).toBeGreaterThan(0.3)
        expect(top!.y).toBeGreaterThan(blade!.y + 0.4)
      }
  })

  it('a can pours: its spout is lower than its back, and in front', () => {
    for (const a of light) {
      const [spout, back] = atHit(a, 'water', 'hangR', 'core:watering_can', [4, -0.5, 0], [-3, -1.5, 0])
      expect(spout!.y, a.id).toBeLessThan(back!.y - 0.05)
      expect(spout!.z, a.id).toBeGreaterThan(back!.z + 0.2)
    }
  })
})
