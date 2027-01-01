/** Clothes at the joints of a character fitted by `tools/models/rig_fit.py`: a leg stays in its boot, a pattern under the arm is not torn. */
import { Matrix4, Triangle, Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { openEdges } from '../../../tools/models/seams.mjs'
import { cast, type Actor } from '../../helpers/cast'

/** Pip from both her files: stiff boots up to 0.18, a white stripe right under the sleeves (the numbers are those of her files). */
let pips: [string, Actor][] = []
/** Myata and Koritsa from theirs: an apron over both legs, its hem 0.32–0.36 high. */
let aprons: [string, Actor][] = []
/** Plyos from his: a hood on his back, right behind sleeves that are 0.11 thick to every side of 0.9. */
let plyoses: [string, Actor][] = []
beforeAll(async () => {
  const both = async (id: string): Promise<[string, Actor][]> => [
    ['full', (await cast([id]))[0]!],
    ['light', (await cast([id], true))[0]!],
  ]
  pips = await both('events:pip')
  aprons = [...(await both('events:myata')), ...(await both('events:koritsa'))]
  plyoses = await both('events:plyos')
}, 60_000)
afterAll(() => void vi.unstubAllGlobals())

/** Where the skin's corners are in the file. */
const atRest = (a: Actor) => {
  const { position } = a.skin.geometry.attributes
  return Array.from({ length: position!.count }, (_, i) => new Vector3().fromBufferAttribute(position!, i))
}

/** The skin's edges between corners that pass `which`: how much longer the worst of them is now than in the file. */
function pulled(a: Actor, which: (p: Vector3) => boolean): () => number {
  const rest = atRest(a)
  const index = a.skin.geometry.index!
  const edges: [number, number, number][] = []
  for (let i = 0; i < index.count; i++) {
    const [m, n] = [index.getX(i), index.getX(i % 3 === 2 ? i - 2 : i + 1)]
    if (which(rest[m]!) && which(rest[n]!)) edges.push([m, n, rest[m]!.distanceTo(rest[n]!)])
  }
  expect(edges.length, a.id).toBeGreaterThan(20)
  const [p, q] = [new Vector3(), new Vector3()]
  return () => Math.max(...edges.map(([m, n, was]) => a.skin.getVertexPosition(m, p).distanceTo(a.skin.getVertexPosition(n, q)) - was))
}

describe('a trouser leg in a boot', () => {
  /** How far the leg just above the cuff may be from where it is in a boot that stands still (0.085 now; about an ankle at the sole it was 0.17–0.21). */
  const OFF = 0.11

  it('stays in it when the heel goes up, walking and running', () => {
    for (const [file, a] of pips) {
      const rest = atRest(a)
      const { skeleton } = a.skin
      const feet = ([-1, 1] as const).map((side) => {
        const i = skeleton.bones.findIndex((b) => b.name === (side > 0 ? 'footL' : 'footR'))
        const leg = rest.flatMap((p, n) => (p.x * side > 0 && p.y > 0.2 && p.y < 0.235 ? [n] : []))
        expect(leg.length, `${file}: corners above the cuff`).toBeGreaterThan(5)
        return { bone: skeleton.bones[i]!, inverse: skeleton.boneInverses[i]!, leg }
      })
      const inBoot = new Matrix4()
      const p = new Vector3()
      for (const [pace, ground] of [
        [1, 2.4],
        [1.375, 3.3],
      ] as const) {
        a.anim.gait(pace, ground)
        a.play(0.6)
        let off = 0
        for (let t = 0; t < 24; t++) {
          a.play(0.05)
          for (const { bone, inverse, leg } of feet) {
            inBoot.multiplyMatrices(bone.matrixWorld, inverse).invert()
            for (const n of leg) off = Math.max(off, a.skin.localToWorld(a.skin.getVertexPosition(n, p)).applyMatrix4(inBoot).distanceTo(rest[n]!))
          }
        }
        expect(off, `${file} at ${pace}`).toBeLessThan(OFF)
      }
    }
  })
})

describe('the side of the body under a sleeve', () => {
  /** How much longer an edge of the skin may get there, standing and in a move that raises the arms. */
  const STANDING = 0.03
  const MOVING = 0.06

  it('stays with the body: the stripe is not pulled up by the arm', () => {
    for (const [file, a] of pips) {
      const longer = pulled(a, ({ x, y }) => Math.abs(x) > 0.18 && Math.abs(x) < 0.36 && y > 0.6 && y < 0.78)
      a.anim.gait(0)
      a.play(1)
      expect(longer(), `${file} standing`).toBeLessThan(STANDING)
      for (const move of ['clap', 'wave', 'cheer'] as const) {
        a.anim.once(move)
        let most = 0
        for (let t = 0; t < a.anim.seconds(move)!; t += 0.1) {
          a.play(0.1)
          most = Math.max(most, longer())
        }
        expect(most, `${file} ${move}`).toBeLessThan(MOVING)
        a.play(1)
      }
    }
  })
})

describe('an apron over both legs', () => {
  /** How much longer an edge of the hem may get (0.016 and 0.043 now; parted at the middle it was 0.066 and 0.13). The light copy's edges are longer. */
  const HEM: Record<string, number> = { full: 0.03, light: 0.06 }

  it('its hem goes from one leg to the other in a curve, not in a step', () => {
    for (const [file, a] of aprons) {
      const longer = pulled(a, ({ x, y, z }) => Math.abs(x) < 0.25 && y > 0.31 && y < 0.37 && z > 0.17)
      for (const [pace, ground] of [
        [1, 2.4],
        [1.375, 3.3],
      ] as const) {
        a.anim.gait(pace, ground)
        a.play(0.6)
        let most = 0
        for (let t = 0; t < 24; t++) {
          a.play(0.05)
          most = Math.max(most, longer())
        }
        expect(most, `${a.id}, ${file} at ${pace}`).toBeLessThan(HEM[file]!)
      }
    }
  })
})

describe('a sleeve beside a hood', () => {
  /** How much longer an edge of the sleeve may get at the clap (0.065 and 0.091 now; with its back held by the hood's box it was 0.3). */
  const SLEEVE = 0.12

  it('goes with the arm all round: no corner of it stays behind at the elbow', () => {
    for (const [file, a] of plyoses) {
      const longer = pulled(a, ({ x, y }) => Math.abs(x) > 0.38 && Math.abs(x) < 0.64 && y > 0.78 && y < 1.02)
      a.anim.gait(0)
      a.play(0.6)
      a.anim.once('clap')
      let most = 0
      for (let t = 0; t < 12; t++) {
        a.play(0.05)
        most = Math.max(most, longer())
      }
      expect(most, file).toBeLessThan(SLEEVE)
    }
  })
})

describe('a hood over the sleeves', () => {
  /** How far a corner of its side rim may get from where the chest carries it (0.006 now; where the arms took some of it along, 0.27). */
  const OFF = 0.03

  it('stays on the back when the arms come forward: the sleeve goes out from under it', () => {
    for (const [file, a] of plyoses) {
      const rest = atRest(a)
      // (the sleeve under it ends at 1.01 above and at -0.122 behind)
      const rim = rest.flatMap(({ x, y, z }, n) =>
        Math.abs(x) > 0.28 && Math.abs(x) < 0.4 && y > 0.94 && y < 1.06 && z > -0.18 && z < 0 && (y > 1.012 || z < -0.125) ? [n] : [],
      )
      expect(rim.length, file).toBeGreaterThan(10)
      const { skeleton } = a.skin
      const chest = skeleton.bones.findIndex((b) => b.name === 'spine003')
      const [onChest, p] = [new Matrix4(), new Vector3()]
      a.anim.gait(0)
      a.play(0.6)
      a.anim.once('clap')
      let off = 0
      for (let t = 0; t < a.anim.seconds('clap')!; t += 0.05) {
        a.play(0.05)
        onChest.multiplyMatrices(skeleton.bones[chest]!.matrixWorld, skeleton.boneInverses[chest]!).invert()
        for (const n of rim) off = Math.max(off, a.skin.localToWorld(a.skin.getVertexPosition(n, p)).applyMatrix4(onChest).distanceTo(rest[n]!))
      }
      expect.soft(off, file).toBeLessThan(OFF)
    }
  })
})

describe('a plectrum pinned to a pocket', () => {
  /** How much a corner of it may shift against the pocket's middle (0.02 thick, it sank in when the body bent, 0.068 off). */
  const SHIFT = 0.004

  it('stays on it as the body bends in the walk', () => {
    for (const [file, a] of plyoses) {
      const rest = atRest(a)
      const among = (x0: number, x1: number, y0: number, y1: number) =>
        rest.flatMap(({ x, y, z }, i) => (x > x0 && x < x1 && y > y0 && y < y1 && z > 0.31 ? [i] : []))
      const [pin, pocket] = [among(0.105, 0.18, 0.565, 0.645), among(-0.2, 0.2, 0.56, 0.7)]
      expect(Math.min(pin.length, pocket.length), file).toBeGreaterThan(20)
      const [p, q] = [new Vector3(), new Vector3()]
      a.anim.gait(1, 2.4)
      a.play(0.6)
      let most = 0
      for (let t = 0; t < 24; t++) {
        a.play(0.05)
        for (const m of pin)
          for (const n of pocket)
            most = Math.max(most, Math.abs(a.skin.getVertexPosition(m, p).distanceTo(a.skin.getVertexPosition(n, q)) - rest[m]!.distanceTo(rest[n]!)))
      }
      expect(most, file).toBeLessThan(SHIFT)
    }
  })
})

describe("Runa's pockets with the tools in them", () => {
  /** How far a corner of the apron there may get from where the hips carry it (0.005 or less now; 0.12 when the cloth bent behind them). */
  const OFF = 0.01

  it('are one with the apron when she bends and walks', async () => {
    for (const light of [false, true]) {
      const a = (await cast(['workshops:runa'], light))[0]!
      const rest = atRest(a)
      const pockets = rest.flatMap(({ x, y, z }, n) => (Math.abs(x) > 0.15 && Math.abs(x) < 0.34 && y > 0.53 && y < 0.69 && z > 0.14 ? [n] : []))
      expect(pockets.length).toBeGreaterThan(50)
      const { skeleton } = a.skin
      const hips = skeleton.bones.findIndex((b) => b.name === 'spine')
      const [onHips, p] = [new Matrix4(), new Vector3()]
      const off = (seconds: number) => {
        let most = 0
        for (let t = 0; t < seconds; t += 0.05) {
          a.play(0.05)
          onHips.multiplyMatrices(skeleton.bones[hips]!.matrixWorld, skeleton.boneInverses[hips]!).invert()
          for (const n of pockets) most = Math.max(most, a.skin.localToWorld(a.skin.getVertexPosition(n, p)).applyMatrix4(onHips).distanceTo(rest[n]!))
        }
        return most
      }
      a.anim.gait(0)
      a.play(0.6)
      a.anim.once('pickup')
      expect.soft(off(0.8), `${light ? 'light' : 'full'}: bent`).toBeLessThan(OFF)
      a.anim.gait(1, 2.4)
      expect.soft(off(1.1), `${light ? 'light' : 'full'}: walking`).toBeLessThan(OFF)
    }
  })
})

describe("Runa's apron", () => {
  /** How far its own lining or the body behind may come out through it (blocks: nowhere now; in the light copy 0.008, with too few corners where it bends). */
  const OUT = 0.001
  /** Where in a triangle one looks: its middle, and near its corners. */
  const SPOTS = [
    [1 / 3, 1 / 3],
    [0.7, 0.15],
    [0.15, 0.7],
    [0.15, 0.15],
  ] as const

  it('hides its lining and the body from the front, however she bends', async () => {
    for (const light of [false, true]) {
      const a = (await cast(['workshops:runa'], light))[0]!
      const rest = atRest(a)
      const now = rest.map(() => new Vector3())
      const index = a.skin.geometry.index!
      // (the apron is a piece of its own: from the skin of the body one never comes to it)
      const { place } = openEdges({ position: rest.flatMap((p) => p.toArray()), index: index.array })
      const piece = new Map<number, number>()
      const root = (i: number): number => (piece.has(i) ? root(piece.get(i)!) : i)
      const triangles = Array.from({ length: index.count / 3 }, (_, t) => [0, 1, 2].map((k) => index.getX(t * 3 + k)) as [number, number, number])
      for (const [i, j, k] of triangles) for (const n of [j, k]) if (root(place[n]!) !== root(place[i]!)) piece.set(root(place[n]!), root(place[i]!))
      const front = triangles.filter((t) => t.every((i) => Math.abs(rest[i]!.x) < 0.3 && rest[i]!.y > 0.46 && rest[i]!.y < 0.95 && rest[i]!.z > 0.1))
      const pieceAt = (i: number) => root(place[i]!)
      const sole = pieceAt(rest.reduce((low, p, i) => (p.y < rest[low]!.y ? i : low), 0))
      const hem = pieceAt(
        rest.reduce(
          (low, p, i) => (pieceAt(i) !== sole && p.y > 0.38 && p.y < rest[low]!.y ? i : low),
          rest.findIndex((p) => p.y > 1),
        ),
      )
      const outer = ([i, j, k]: [number, number, number]) => new Triangle(rest[i], rest[j], rest[k]).getNormal(new Vector3()).z > 0.3
      // (its middle: at the sides and at the hem one sees past its edge)
      const apron = front.filter((t) => pieceAt(t[0]) === hem && outer(t) && t.every((i) => Math.abs(rest[i]!.x) < 0.22 && rest[i]!.y > 0.5))
      const behind = front.filter((t) => pieceAt(t[0]) === sole || (pieceAt(t[0]) === hem && !outer(t)))
      expect(Math.min(behind.length, apron.length)).toBeGreaterThan(20)
      const at = new Vector3()
      const corners = [...new Set([...apron, ...behind].flat())]
      const out = () => {
        for (const i of corners) a.skin.getVertexPosition(i, now[i]!)
        let most = 0
        for (const [i, j, k] of apron) {
          for (const [f, g] of SPOTS) {
            at.copy(now[i]!)
              .multiplyScalar(f)
              .addScaledVector(now[j]!, g)
              .addScaledVector(now[k]!, 1 - f - g)
            for (const [l, m, n] of behind) {
              const [p, q, r] = [now[l]!, now[m]!, now[n]!]
              const all = (q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y)
              const u = ((at.x - p.x) * (r.y - p.y) - (r.x - p.x) * (at.y - p.y)) / all
              const v = ((q.x - p.x) * (at.y - p.y) - (at.x - p.x) * (q.y - p.y)) / all
              if (u >= 0 && v >= 0 && u + v <= 1) most = Math.max(most, p.z + u * (q.z - p.z) + v * (r.z - p.z) - at.z)
            }
          }
        }
        return most
      }
      const look = (what: string, seconds: number) => {
        let most = 0
        for (let t = 0; t < seconds; t += 0.1) {
          a.play(0.1)
          most = Math.max(most, out())
        }
        expect.soft(most, `${light ? 'light' : 'full'}: ${what}`).toBeLessThan(OUT)
      }
      a.anim.gait(0)
      a.play(0.6)
      look('standing', 1)
      for (const move of ['stretch', 'skyward', 'yawn', 'clap', 'cheer', 'nod']) {
        a.anim.once(move)
        look(move, a.anim.seconds(move)!)
      }
      a.anim.gait(1, 2.4)
      look('walking', 1.2)
      a.anim.gait(1.375, 3.3)
      look('running', 1.2)
    }
  })
})
