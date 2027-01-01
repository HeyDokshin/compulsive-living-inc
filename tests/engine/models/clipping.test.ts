/** The characters' own skin, posed as the game poses it: what goes through what, for everyone and with everything in hand. */
import { Group, Line3, Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cast, EVERYONE, handInBody, handOf, type Actor } from '../../helpers/cast'
import { repoJson5 } from '../../helpers/content'
import { HELD, holds, PLAYED, socket, Tool, toolModels, worst } from '../../helpers/heldTool'
import { madeCorners } from '../../helpers/made'

/** Everyone, from the full files and from the lighter ones. */
let full: Actor[] = []
let light: Actor[] = []
beforeAll(async () => {
  full = await cast(EVERYONE)
  light = await cast(EVERYONE, true)
}, 60_000)
afterAll(() => void vi.unstubAllGlobals())

/** Where a held thing's grip is: a rig's fist in the socket (see `heldView.ts`). */
const gripOf = (a: Actor, name: string) => new Vector3(0, -3.4, 0.4).applyMatrix4(socket(a, name).matrixWorld)

/** (hundreds of poses of thousands of corners: a busy machine takes its time) */
vi.setConfig({ testTimeout: 180_000 })

describe('a thing in the hand', () => {
  it('has fingers of its own to close round it, on both hands of everyone', () => {
    for (const a of full)
      for (const bone of ['fingersR', 'tipsR', 'thumbR', 'fingersL', 'tipsL', 'thumbL']) expect(socket(a, bone), `${a.id} ${bone}`).toBeTruthy()
  })

  it('is held: the closed fingers lie on the far side of the handle, the open hand keeps them on the near one', () => {
    for (const a of full.filter(holds)) {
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
      const said = `${a.id}: open ${open.toFixed(3)}, closed ${closed.toFixed(3)}`
      expect(closed, said).toBeGreaterThan(0.02)
      // (Pip has a wing: no fingers, it only bends round the thing)
      expect(closed, said).toBeGreaterThan(open + (a.id === 'events:pip' ? 0.01 : 0.015))
    }
  })

  it('stands as the character does: upright in the fist, level on the palm, plumb from the hanging arm', () => {
    for (const a of full.filter(holds))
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
type Held = { grip?: number[]; tilt?: number; scale?: number; hang?: boolean }
const TOOLS = ['items', 'balloons']
  .flatMap((p) => repoJson5<{ entries: { id: string; model: string; tags?: string[]; held?: Held }[] }>(`content/${p}/items.json5`).entries)
  .filter((i) => i.tags?.includes('core:tools') && i.held?.grip && !i.held.hang)
  .map(({ id, model, held }) => {
    const m = toolModels.get(model)!
    const tilt = held!.tilt ?? 0
    const size = HELD * (held!.scale ?? 1)
    const down = Math.abs(tilt) > Math.PI / 2
    const [wide, tall, deep] = madeCorners(m).size
    const reach = down ? held!.grip![1]! / 16 : tall * m.scale - held!.grip![1]! / 16
    const thick = (Math.min(wide, deep) * m.scale) / 2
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
    for (const a of light.filter(holds)) {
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
            // (Pip's hat is wider than her shoulders, and she never carries a net: that one may touch its brim: by 0.077 in the worst frame of the walk)
            if (a.id === 'events:pip' && id === 'core:net') expect(thick - gap, `${a.id} ${id} at ${pace}`).toBeLessThan(0.08)
            else found.push([`${a.id} ${id} at ${pace}`, thick - gap])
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
    for (const a of [...full, ...light]) {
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

describe('both hands', () => {
  it('are on the handle in the blow and in the dig, and the second one comes to it without a jerk', () => {
    for (const a of light.filter((x) => PLAYED.includes(x.id)))
      for (const [move, id] of [
        ['chop', 'core:axe'],
        ['dig', 'core:shovel'],
        ['dig', 'landscaping:big_shovel'],
      ] as const) {
        const tool = new Tool(a, id)
        a.anim.gait(0)
        a.play(0.6)
        a.anim.once(move)
        const hand = socket(a, 'handL')
        const fore = socket(a, 'forearmL')
        const was = fore.quaternion.clone()
        const seconds = a.anim.seconds(move)!
        let turned = 0
        for (let i = 0; i < Math.round((seconds + 0.3) * 60); i++) {
          tool.step(move)
          turned = Math.max(turned, was.angleTo(fore.quaternion))
          was.copy(fore.quaternion)
          const at = (i + 1) / 60
          if (at < 0.28 || at > a.anim.hit(move) + 0.08) continue
          // the closed fist's own handle runs through the thing's
          const grip = tool.second.getWorldPosition(new Vector3())
          const palm = Math.min(...handOf(a, 'L').map((p) => p.distanceTo(grip)))
          expect(palm, `${a.id} ${id} at ${at.toFixed(2)}`).toBeLessThan(0.05)
          expect(hand.getWorldPosition(new Vector3()).distanceTo(grip), `${a.id} ${id} at ${at.toFixed(2)}`).toBeLessThan(0.13)
        }
        expect(turned, `${a.id} ${id}: the elbow in one frame`).toBeLessThan(0.6)
        tool.thing.removeFromParent()
        a.play(0.4)
      }
  })

  const nearest = (one: readonly Vector3[], other: readonly Vector3[]) => {
    let gap = Infinity
    for (const p of one) for (const q of other) gap = Math.min(gap, p.distanceTo(q))
    return gap
  }
  const middle = (hand: readonly Vector3[]) => hand.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(hand.length)

  /** Osya's flippers are too short to meet in front of so wide a chest: they pat it, and do not sink into it (0.43 deep as everyone claps). */
  it('pat the chest where they cannot meet', () => {
    for (const osya of [full, light].map((actors) => actors.find((a) => a.id === 'onboarding:osya')!)) {
      osya.anim.gait(0)
      osya.play(0.6)
      osya.anim.once('clap')
      let deep = 0
      let gap = Infinity
      for (let i = 0; i < 40; i++) {
        osya.play(1 / 30)
        deep = Math.max(deep, handInBody(osya, 'R'), handInBody(osya, 'L'))
        gap = Math.min(gap, nearest(handOf(osya, 'R'), handOf(osya, 'L')))
      }
      expect(deep).toBeLessThan(0.065)
      // (in over the kerchief, not out over the shoulders)
      expect(gap).toBeLessThan(0.17)
    }
  })

  /** How far the middles of the hands may be from each other (blocks) as they meet, for arms that are short for the body before them: they meet by the fingers. */
  const SHORT: Record<string, number> = { 'villagers:khlyastik': 0.12, 'villagers:kolyuchka': 0.15 }

  it('meet when they clap, on shoulders of any width, palm to palm', () => {
    for (const a of [...full, ...light]) {
      if (a.id === 'onboarding:osya') continue
      a.anim.gait(0)
      a.play(0.6)
      a.anim.once('clap')
      let gap = Infinity
      let between = new Vector3(Infinity, 0, 0)
      for (let i = 0; i < 40; i++) {
        a.play(1 / 60)
        const [right, left] = [handOf(a, 'R'), handOf(a, 'L')]
        gap = Math.min(gap, nearest(right, left))
        const now = middle(right).sub(middle(left))
        if (now.length() < between.length()) between = now
      }
      a.play(1)
      // (the hedgehog's arms are too short for her coat of spines: her paws all but meet)
      expect(gap, a.id).toBeLessThan(a.id === 'villagers:kolyuchka' ? 0.08 : 0.015)
      expect(between.length(), `${a.id}: from palm to palm`).toBeLessThan(SHORT[a.id] ?? 0.08)
      expect(Math.abs(between.y), `${a.id}: one above the other`).toBeLessThan(0.03)
    }
  })

  it('take hold of furniture alike, also with a tool put away for it', () => {
    for (const a of light.filter(holds)) {
      const height = () => {
        a.anim.gait(0)
        a.anim.grab(true)
        a.play(1)
        return socket(a, 'handR').getWorldPosition(new Vector3()).y
      }
      const empty = height()
      const tool = new Tool(a, 'core:axe')
      a.anim.grab(false)
      a.play(1)
      tool.thing.visible = false
      // (one breathes meanwhile)
      expect(Math.abs(height() - empty), a.id).toBeLessThan(0.04)
      tool.thing.removeFromParent()
      a.anim.grab(false)
      a.play(0.6)
    }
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
    for (const a of light.filter(holds))
      for (const id of ['core:shovel', 'landscaping:big_shovel']) {
        const [blade, top] = atHit(a, 'dig', 'armR', id, [0, -heldOf(id).grip[1]!, 0], [0, 3.4, 0])
        expect(blade!.y, `${a.id} ${id}`).toBeLessThan(0.12)
        expect(blade!.z, `${a.id} ${id}`).toBeGreaterThan(0.3)
        expect(top!.y).toBeGreaterThan(blade!.y + 0.4)
      }
  })

  it('a can pours: its spout is lower than its back, and in front', () => {
    for (const a of light.filter(holds)) {
      const [spout, back] = atHit(a, 'water', 'hangR', 'core:watering_can', [4, -0.5, 0], [-3, -1.5, 0])
      expect(spout!.y, a.id).toBeLessThan(back!.y - 0.05)
      expect(spout!.z, a.id).toBeGreaterThan(back!.z + 0.2)
    }
  })
})
