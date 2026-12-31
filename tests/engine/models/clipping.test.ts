/** The characters' own skin, posed as the game poses it: what goes through what, for everyone and with everything in hand. */
import { Group, Line3, Quaternion, Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { wristLag } from '../../../src/plugins/items/held'
import { cast, deepIn, handInBody, handOf, headOf, HOSTS, type Actor } from '../../helpers/cast'
import { repoJson5 } from '../../helpers/content'
import { madeCorners } from '../../helpers/made'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { SECOND } from '../../../src/engine/models/reach'

let all: Actor[] = []
/** The same from their lighter files: enough to measure a whole body by. */
let light: Actor[] = []
/** With Tosha, Kapa and Osya: they hold no tools, but talk with their hands as everyone does. */
let hands: Actor[] = []
beforeAll(async () => {
  all = await cast()
  light = await cast(undefined, true)
  hands = [...light, ...(await cast(HOSTS, true))]
}, 60_000)
afterAll(() => void vi.unstubAllGlobals())

const socket = (a: Actor, name: string) => a.view.getObjectByName(name)!
/** Where a held thing's grip is: a rig's fist in the socket (see `heldView.ts`). */
const gripOf = (a: Actor, name: string) => new Vector3(0, -3.4, 0.4).applyMatrix4(socket(a, name).matrixWorld)
const worst = (list: readonly (readonly [string, number])[]) => [...list].sort((x, y) => y[1] - x[1])[0]!

/** (hundreds of poses of thousands of corners: a busy machine takes its time) */
vi.setConfig({ testTimeout: 180_000 })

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
      const said = `${a.id}: open ${open.toFixed(3)}, closed ${closed.toFixed(3)}`
      expect(closed, said).toBeGreaterThan(0.02)
      // (Pip has a wing: no fingers, it only bends round the thing)
      expect(closed, said).toBeGreaterThan(open + (a.id === 'events:pip' ? 0.01 : 0.015))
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
  ['items', 'balloons']
    .flatMap((p) => repoJson5<unknown[]>(`content/${p}/models.json5`))
    .map((d) => {
      const m = ModelDefSchema.parse(d)
      return [m.id, m]
    }),
)
const TOOLS = ['items', 'balloons']
  .flatMap((p) => repoJson5<{ entries: { id: string; model: string; tags?: string[]; held?: Held }[] }>(`content/${p}/items.json5`).entries)
  .filter((i) => i.tags?.includes('core:tools') && i.held?.grip && !i.held.hang)
  .map(({ id, model, held }) => {
    const m = models.get(model)!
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
    for (const a of hands) {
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

/** A held thing as `heldView.ts` puts it into the fist: turned as it is carried or worked with, late behind the wrist. */
class Tool {
  readonly thing = new Group()
  readonly second = new Group()
  /** Its corners, from its grip (the socket's units). */
  private readonly body: Vector3[] = []
  private tilt: number
  private lag = 0
  private readonly was = new Quaternion()
  private readonly held: { anim?: string; grip: number[]; tilt?: number; turn?: number; use?: number; lag?: number; second?: number }

  constructor(
    private readonly a: Actor,
    id: string,
  ) {
    const item = repoJson5<{ entries: { id: string; model: string; held: Tool['held'] }[] }>('content/items/items.json5').entries.find((i) => i.id === id)!
    this.held = item.held
    this.tilt = item.held.tilt ?? 0
    const model = models.get(item.model)!
    const { corners, min } = madeCorners(model)
    const [gx, gy, gz] = this.held.grip as [number, number, number]
    const size = model.scale * 16
    for (const [x, y, z] of corners)
      this.body.push(new Vector3((x - min[0]) * size - gx, (y - min[1]) * size - gy, (z - min[2]) * size - gz).multiplyScalar((HELD * 12) / 16))
    this.thing.position.set(0, -3.4, 0.4)
    this.thing.rotation.set(this.tilt, this.held.turn ?? 0, 0)
    this.second.name = SECOND
    this.second.position.y = ((this.held.second ?? 0) * HELD * 12) / 16
    if (this.held.second !== undefined) this.thing.add(this.second)
    socket(a, 'armR').add(this.thing)
    a.view.updateMatrixWorld(true)
    socket(a, 'armR').getWorldQuaternion(this.was)
  }

  /** A frame of the game: the character's, then the thing's in its hand. */
  step(move: string): void {
    this.a.play(1 / 60)
    const { anim = 'swing', tilt = 0, use = tilt, lag = 0 } = this.held
    this.tilt += ((move === anim ? use : tilt) - this.tilt) * (1 - Math.exp(-1 / 60 / 0.12))
    const now = socket(this.a, 'armR').getWorldQuaternion(new Quaternion())
    const by = this.was.invert().multiply(now)
    this.lag = wristLag(2 * Math.atan2(by.x * Math.sign(by.w), Math.abs(by.w)) * 60, lag, this.lag, 1 / 60)
    this.was.copy(now)
    this.thing.rotation.x = this.tilt + this.lag
    this.thing.updateMatrixWorld(true)
  }

  points = () => this.body.map((p) => this.thing.localToWorld(p.clone()))
}

describe('the head', () => {
  /** What the slices of a head with cheeks, hair and ears may be off by (blocks). */
  const BRUSH = 0.055
  /**
   * Bruno's slices are a star, not a ring: a long snout and cheeks that end in tufts. A paw between them counts as inside
   * though it is not: rays cast from its corners in the clap and the blow (the only two moves above `BRUSH`) found none in his skin.
   */
  const STAR = 0.15
  /**
   * Plyos's straw brim is as wide as his slice is high: a hand raised beside his cheek, under it, counts as inside. How much
   * depends on how he sways just then: up to 0.09 over six seeds, and in the pictures it passes clear of hat and head.
   */
  const BRIM = 0.1
  const wide = (id: string, move: string) => {
    if (id === 'events:bruno' && (move === 'clap' || move === 'chop')) return STAR
    return id === 'events:plyos' && (move === 'wave' || move === 'clap' || move === 'swing' || move === 'chop') ? BRIM : null
  }

  it('is passed by the hands and what is in them in every move that raises them', () => {
    const found: [string, number][] = []
    for (const a of hands)
      for (const [move, id] of [
        ['wave'],
        ['cheer'],
        ['clap'],
        ['climb'],
        ['chop', 'core:axe'],
        ['dig', 'core:shovel'],
        ['swing', 'core:fishing_rod'],
        ['swing', 'core:net'],
      ] as const) {
        // (only the player goes up ladders)
        if (move === 'climb' && !a.id.startsWith('player:')) continue
        if (id && HOSTS.includes(a.id)) continue
        const tool = id && new Tool(a, id)
        const own = wide(a.id, move)
        const say = (who: string, deep: number, most: number | null) => (most === null ? void found.push([who, deep]) : expect(deep, who).toBeLessThan(most))
        a.anim.gait(0)
        a.play(0.6)
        a.anim.once(move)
        // (and on, while it leaves the move)
        const frames = Math.round((a.anim.seconds(move)! + 0.2) * 60)
        for (let i = 0; i < frames; i++) {
          if (tool) tool.step(move)
          else a.play(1 / 60)
          if (i % 2) continue
          const head = headOf(a)
          for (const side of ['R', 'L'] as const) say(`${a.id}: ${move}, hand ${side} at ${(i / 60).toFixed(2)}`, deepIn(head, handOf(a, side)), own)
          if (tool) say(`${a.id}: ${move}, ${id} at ${(i / 60).toFixed(2)}`, deepIn(head, tool.points()), own === BRIM ? own : null)
        }
        tool?.thing.removeFromParent()
        a.play(0.4)
      }
    const [who, deep] = worst(found)
    expect(deep, who).toBeLessThan(BRUSH)
  })
})

describe("the museum's keeper", () => {
  /** (as `BRUSH`: her cheeks are broad) */
  const BRUSH = 0.055

  it('waves, cheers and claps past her cheeks, on her feet and in her chair', async () => {
    const found: [string, number][] = []
    for (const a of await cast(['museum:mira'], true))
      for (const seated of [false, true])
        for (const move of seated ? ['seatedWaveL', 'seatedCheer', 'seatedClap', 'seatedNod', 'seatedSad'] : ['wave', 'cheer', 'clap']) {
          const still = () => (seated ? a.anim.loop('seated') : a.anim.gait(0))
          still()
          a.play(0.6)
          a.anim.once(move)
          for (let i = 0; i < Math.round((a.anim.seconds(move)! + 0.2) * 60); i += 2) {
            still()
            a.play(2 / 60)
            const head = headOf(a)
            for (const side of ['R', 'L'] as const) found.push([`${move}, hand ${side} at ${(i / 60).toFixed(2)}`, deepIn(head, handOf(a, side))])
          }
        }
    const [who, deep] = worst(found)
    expect(deep, who).toBeLessThan(BRUSH)
  })
})

describe('both hands', () => {
  it('are on the handle in the blow and in the dig, and the second one comes to it without a jerk', () => {
    for (const a of light.filter((x) => x.id.startsWith('player:')))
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

  /** Osya's flippers are too short to meet in front of so wide a chest: they pat it, and do not sink into it (0.43 deep as everyone claps). */
  it('pat the chest where they cannot meet', () => {
    const osya = hands.find((a) => a.id === 'onboarding:osya')!
    osya.anim.gait(0)
    osya.play(0.6)
    osya.anim.once('clap')
    let deep = 0
    for (let i = 0; i < 40; i++) {
      osya.play(1 / 30)
      deep = Math.max(deep, handInBody(osya, 'R'), handInBody(osya, 'L'))
    }
    expect(deep).toBeLessThan(0.065)
  })

  it('meet when they clap, on shoulders of any width', () => {
    for (const a of hands) {
      if (a.id === 'onboarding:osya') continue
      a.anim.gait(0)
      a.play(0.6)
      a.anim.once('clap')
      let gap = Infinity
      for (let i = 0; i < 40; i++) {
        a.play(1 / 60)
        const left = handOf(a, 'L')
        for (const p of handOf(a, 'R')) for (const q of left) gap = Math.min(gap, p.distanceTo(q))
      }
      a.play(1)
      // (the hedgehog's arms are too short for her coat of spines: her paws all but meet)
      expect(gap, a.id).toBeLessThan(a.id === 'villagers:kolyuchka' ? 0.1 : 0.015)
    }
  })

  it('take hold of furniture alike, also with a tool put away for it', () => {
    for (const a of light) {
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
