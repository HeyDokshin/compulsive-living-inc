/**
 * The characters as the game poses them, without a picture: the real files, the real loader and mixer. For what can
 * be measured on the skin itself (a hand round a handle, a foot on the ground).
 */
import { readFileSync } from 'node:fs'
import { SkinnedMesh, Vector3, type Bone, type Object3D } from 'three'
import { vi } from 'vitest'
import type { ModelDef } from '../../src/engine/models/defs'
import { SkinnedLibrary, type SkinnedLook } from '../../src/engine/models/SkinnedLibrary'
import type { Blending, SkinnedAnim } from '../../src/engine/models/skinnedTypes'
import { createSceneUniforms } from '../../src/engine/render/SceneUniforms'
import { hash01 } from '../../src/engine/util/daily'
import { mulberry32 } from '../../src/engine/util/random'
import { repoPath } from './content'
import { modelsOf, PACKS } from './models'

/** A character's file without its pictures (there is nothing here to decode them). */
function bare(path: string): ArrayBuffer {
  const file = readFileSync(path)
  const length = file.readUInt32LE(12)
  const json = JSON.parse(file.toString('utf8', 20, 20 + length)) as Record<string, unknown>
  for (const k of ['textures', 'images', 'samplers']) delete json[k]
  json.materials = [{}]
  let text = Buffer.from(JSON.stringify(json))
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
  const rest = file.subarray(20 + length)
  const head = Buffer.alloc(20)
  head.write('glTF', 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(20 + text.length + rest.length, 8)
  head.writeUInt32LE(text.length, 12)
  head.write('JSON', 16)
  return new Uint8Array(Buffer.concat([head, text, rest])).buffer
}

export interface Actor {
  id: string
  /** Where it came from (shared by the whole cast). */
  lib: SkinnedLibrary
  view: Object3D
  anim: SkinnedAnim
  skin: SkinnedMesh
  /** The skin of its head: that of the body, or another's (`mixed`). */
  top: SkinnedMesh
  bones: Bone[]
  bone(name: string): Object3D
  /** Plays on for so many seconds, a frame at a time, and brings every matrix up to date. */
  play(seconds: number): void
  /** The corners of the skin (or of its `top`) whose heaviest bone passes `which`. */
  corners(which: (bone: string) => boolean, of?: SkinnedMesh): number[]
  /** Where the skin's corners are now (world, blocks), those whose heaviest bone passes `which` (every so-manieth of them). */
  points(which?: (bone: string) => boolean, every?: number): Vector3[]
}

/** Whoever has a body of skin, by the pack: found in the content, so that nobody new is left out. */
const SKINNED = new Map(PACKS.map((pack) => [pack, modelsOf(pack).filter((m) => m.skinned)] as const).filter(([, models]) => models.length))
const skinnedIn = (...packs: string[]) => packs.flatMap((pack) => SKINNED.get(pack)!)
/** The heroes, the neighbours and the guests of the fairs. */
export const CAST = skinnedIn('player', 'villagers', 'events').map((m) => m.id)
/** Those who teach a trade in the workshops. */
export const MENTORS = skinnedIn('workshops').map((m) => m.id)
/** Every skinned character of the game. */
export const EVERYONE = skinnedIn(...SKINNED.keys()).map((m) => m.id)

const SLICES = 14
const SECTORS = 24
/**
 * How deep the deepest of `points` is in a body made of `shape` (blocks): measured in slices, as far as it reaches in
 * each direction from its middle.
 */
export function deepIn(shape: readonly Vector3[], points: readonly Vector3[]): number {
  let low = Infinity
  let high = -Infinity
  for (const p of shape) {
    low = Math.min(low, p.y)
    high = Math.max(high, p.y)
  }
  const slice = (y: number) => Math.min(SLICES - 1, Math.floor(((y - low) / (high - low)) * SLICES))
  const middle = Array.from({ length: SLICES }, () => ({ x: 0, z: 0, n: 0 }))
  for (const p of shape) {
    const m = middle[slice(p.y)]!
    m.x += p.x
    m.z += p.z
    m.n++
  }
  const reach = new Map<number, number>()
  const place = (p: Vector3): [number, number] => {
    const m = middle[slice(p.y)]!
    const x = p.x - m.x / (m.n || 1)
    const z = p.z - m.z / (m.n || 1)
    const sector = Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 1) * SECTORS) % SECTORS
    return [slice(p.y) * SECTORS + sector, Math.hypot(x, z)]
  }
  for (const p of shape) {
    const [at, far] = place(p)
    reach.set(at, Math.max(reach.get(at) ?? 0, far))
  }
  let deepest = 0
  for (const p of points) {
    if (p.y < low || p.y > high) continue
    const [at, far] = place(p)
    deepest = Math.max(deepest, (reach.get(at) ?? 0) - far)
  }
  return deepest
}

/** The skin of a hand, and of the head with its hair. */
export const handOf = (a: Actor, side: 'R' | 'L') => a.points((b) => new RegExp(`^(hand|fingers|tips|thumb)${side}$`).test(b))
export const headOf = (a: Actor) => a.points((b) => b === 'spine005' || b === 'spine004')

const ROWS = 48
const ROUND = 96
interface Shape {
  bone: Object3D
  middle: Vector3
  /** How far it reaches from its middle, by the direction. */
  reach: Float32Array
}
const heads = new WeakMap<Actor, Shape>()
const directionOf = (v: Vector3, far: number) =>
  Math.min(ROWS - 1, Math.floor((Math.acos(Math.min(1, Math.max(-1, v.y / far))) / Math.PI) * ROWS)) * ROUND +
  (Math.floor((Math.atan2(v.z, v.x) / (Math.PI * 2) + 1) * ROUND) % ROUND)

/** The head as its bone has it, face, hair and hat: ears, which give way, and the neck are no part of it. */
function shapeOf(a: Actor): Shape {
  const bone = a.bone('spine005')
  const { skeleton, geometry, bindMatrix } = a.top
  const inBone = skeleton.boneInverses[skeleton.bones.indexOf(bone as Bone)]!.clone().multiply(bindMatrix)
  const own = new Set(a.corners((b) => b === 'spine005', a.top))
  const at = new Map([...own].map((i) => [i, new Vector3().fromBufferAttribute(geometry.attributes.position!, i).applyMatrix4(inBone)]))
  const middle = [...at.values()].reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(at.size)
  const reach = new Float32Array(ROWS * ROUND)
  const p = new Vector3()
  const index = geometry.index!
  for (let i = 0; i < index.count; i += 3) {
    const [u, v, w] = [at.get(index.getX(i)), at.get(index.getX(i + 1)), at.get(index.getX(i + 2))]
    if (!u || !v || !w) continue
    // (so finely that no place it covers is left out)
    const steps = Math.ceil((Math.max(u.distanceTo(v), v.distanceTo(w), w.distanceTo(u)) / u.distanceTo(middle)) * ROWS * 0.6)
    for (let k = 0; k <= steps; k++)
      for (let l = 0; k + l <= steps; l++) {
        const [s, t] = [k / (steps || 1), l / (steps || 1)]
        p.set(0, 0, 0)
          .addScaledVector(u, 1 - s - t)
          .addScaledVector(v, s)
          .addScaledVector(w, t)
          .sub(middle)
        const far = p.length()
        const place = directionOf(p, far)
        reach[place] = Math.max(reach[place]!, far)
      }
  }
  return { bone, middle, reach: reach.map((_, i) => least(reach, i)) }
}

/** The least of a place and those round it: a hand under the edge of a brim or a cheek is not in it for one place that looks past the edge. */
function least(reach: Float32Array, i: number): number {
  const [row, round] = [Math.floor(i / ROUND), i % ROUND]
  let most = Infinity
  for (let r = Math.max(0, row - 1); r <= Math.min(ROWS - 1, row + 1); r++)
    for (const k of [ROUND - 1, 0, 1]) most = Math.min(most, reach[r * ROUND + ((round + k) % ROUND)]!)
  return most
}

/** How deep the deepest of `points` is in the head (blocks). */
export function deepInHead(a: Actor, points: readonly Vector3[]): number {
  let shape = heads.get(a)
  if (!shape) heads.set(a, (shape = shapeOf(a)))
  const { bone, middle, reach } = shape
  const p = new Vector3()
  let deepest = 0
  for (const point of points) {
    bone.worldToLocal(p.copy(point)).sub(middle)
    const far = p.length()
    deepest = Math.max(deepest, reach[directionOf(p, far)]! - far)
  }
  return deepest * bone.getWorldScale(p).x
}

/** How deep one of the hands goes into the trunk, its coat and its bag (blocks). */
export const handInBody = (a: Actor, side: 'R' | 'L'): number =>
  deepIn(
    a.points((b) => /^spine(00[123])?$/.test(b), 2),
    handOf(a, side),
  )

/** The name of `body` with the head of `head` on it, for `cast`. */
export const mixed = (body: string, head: string) => `${body} + ${head}`

/**
 * Brings characters on stage (stubs `fetch` and `Math.random`: call `vi.unstubAllGlobals()` when done). Everyone stands
 * in a moment of their own by chance: `seed` makes it the same chance every time. `look`: how all of them are built.
 */
export async function cast(ids: readonly string[] = CAST, light = false, seed = 1, blending: Partial<Blending> = {}, look: SkinnedLook = {}): Promise<Actor[]> {
  const chance = (from: number) => vi.stubGlobal('Math', Object.create(Math, { random: { value: mulberry32(from) } }))
  const defs = new Map<string, ModelDef>([...skinnedIn(...SKINNED.keys()), ...modelsOf('worn')].map((m) => [m.id, m]))
  const file = (id: string) => repoPath(`content/${id.split(':')[0]}/models/${id.split(':')[1]}.glb`)
  vi.stubGlobal('fetch', (url: string) => Promise.resolve({ arrayBuffer: () => Promise.resolve(bare(file(url))) }))
  const get = (id: string) => ({ ...defs.get(id), id, url: id })
  const lib = new SkinnedLibrary(createSceneUniforms(), { get } as never)
  lib.light = light
  Object.assign(lib.blending, blending)
  const actors: Actor[] = []
  for (const id of ids) {
    // (its own row of chances, which nothing else draws from: another bone in somebody's file moves nobody else to another moment)
    chance(hash01(seed, 0, id, 0) * 2 ** 32)
    const [body, head] = id.split(' + ')
    const view = lib.create(body!, { ...look, ...(head ? { head } : {}) })
    chance(seed)
    await vi.waitFor(() => {
      if (!view.children.length) throw new Error(`${id} did not come`)
    }, 20_000)
    const anim = view.userData.skinned as SkinnedAnim
    const skins: SkinnedMesh[] = []
    view.traverse((o) => void (o instanceof SkinnedMesh && skins.push(o)))
    const top = skins.find((s) => s.name === 'head') ?? skins[0]
    const mesh = skins.find((s) => s !== top) ?? top
    if (!mesh || !top) throw new Error(`${id} has no skin`)
    if (head && mesh === top) throw new Error(`${body} does not take the head of ${head}`)
    /** The corners by the bone that is heaviest at them. */
    const heaviest = new Map(skins.map((s) => [s, byBone(s)] as const))
    const bones: Bone[] = []
    view.traverse((o) => void ((o as Bone).isBone && bones.push(o as Bone)))
    actors.push({
      id,
      lib,
      view,
      anim,
      skin: mesh,
      top,
      bones,
      bone: (name) => view.getObjectByName(name)!,
      play(seconds) {
        for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) anim.update(1 / 60)
        view.updateMatrixWorld(true)
      },
      corners: (which, of = mesh) => [...heaviest.get(of)!].flatMap(([bone, at]) => (which(bone) ? at : [])),
      points: (which = () => true, every = 1) =>
        skins.flatMap((skin) =>
          [...heaviest.get(skin)!].flatMap(([bone, at]) =>
            which(bone) ? at.filter((i) => i % every === 0).map((i) => skin.localToWorld(skin.getVertexPosition(i, new Vector3()))) : [],
          ),
        ),
    })
  }
  return actors
}

/** The corners of a skin by the bone that is heaviest at them. */
function byBone({ geometry, skeleton }: SkinnedMesh): Map<string, number[]> {
  const { skinIndex, skinWeight, position } = geometry.attributes
  const out = new Map<string, number[]>()
  for (let i = 0; i < position!.count; i++) {
    let best = 0
    for (let k = 1; k < 4; k++) if (skinWeight!.getComponent(i, k) > skinWeight!.getComponent(i, best)) best = k
    const { name } = skeleton.bones[skinIndex!.getComponent(i, best)]!
    const at = out.get(name)
    if (at) at.push(i)
    else out.set(name, [i])
  }
  return out
}
