/**
 * The characters as the game poses them, without a picture: the real files, the real loader and mixer. For what can
 * be measured on the skin itself (a hand round a handle, a foot on the ground).
 */
import { readFileSync } from 'node:fs'
import { SkinnedMesh, Vector3, type Bone, type Object3D } from 'three'
import { vi } from 'vitest'
import { ModelDefSchema, type ModelDef } from '../../src/engine/models/defs'
import { SkinnedLibrary, type SkinnedLook } from '../../src/engine/models/SkinnedLibrary'
import type { Blending, SkinnedAnim } from '../../src/engine/models/skinnedTypes'
import { createSceneUniforms } from '../../src/engine/render/SceneUniforms'
import { mulberry32 } from '../../src/engine/util/random'
import { repoJson5, repoPath } from './content'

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
  bones: Bone[]
  bone(name: string): Object3D
  /** Plays on for so many seconds, a frame at a time, and brings every matrix up to date. */
  play(seconds: number): void
  /** Where the skin's corners are now (world, blocks), those whose heaviest bone passes `which` (every so-manieth of them). */
  points(which?: (bone: string) => boolean, every?: number): Vector3[]
}

const skinnedIn = (...packs: string[]) =>
  packs.flatMap((p) => repoJson5<{ id: string; skinned?: unknown }[]>(`content/${p}/models.json5`)).filter((m) => m.skinned)
/** The heroes, the neighbours and the guests of the fairs. */
export const CAST = skinnedIn('player', 'villagers', 'events').map((m) => m.id)
/** Those who teach a trade in the workshops. */
export const MENTORS = skinnedIn('workshops').map((m) => m.id)
/** Those who keep the shop and bring the hero over. */
export const HOSTS = skinnedIn('shop', 'onboarding').map((m) => m.id)
/** Every skinned character of the game: with Mira of the museum, too. */
export const EVERYONE = [...CAST, ...MENTORS, ...HOSTS, ...skinnedIn('museum').map((m) => m.id)]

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

/** How deep one of the hands goes into the trunk, its coat and its bag (blocks). */
export const handInBody = (a: Actor, side: 'R' | 'L'): number =>
  deepIn(
    a.points((b) => /^spine(00[123])?$/.test(b), 2),
    handOf(a, side),
  )

/**
 * Brings characters on stage (stubs `fetch` and `Math.random`: call `vi.unstubAllGlobals()` when done). Everyone stands
 * in a moment of their own by chance: `seed` makes it the same chance every time. `look`: how all of them are built.
 */
export async function cast(ids: readonly string[] = CAST, light = false, seed = 1, blending: Partial<Blending> = {}, look: SkinnedLook = {}): Promise<Actor[]> {
  vi.stubGlobal('Math', Object.create(Math, { random: { value: mulberry32(seed) } }))
  const defs = new Map<string, ModelDef>()
  for (const m of skinnedIn('player', 'villagers', 'events', 'workshops', 'shop', 'onboarding', 'museum')) defs.set(m.id, ModelDefSchema.parse(m))
  const file = (id: string) => repoPath(`content/${id.split(':')[0]}/models/${id.split(':')[1]}.glb`)
  vi.stubGlobal('fetch', (url: string) => Promise.resolve({ arrayBuffer: () => Promise.resolve(bare(file(url))) }))
  const get = (id: string) => ({ ...defs.get(id), id, url: id })
  const lib = new SkinnedLibrary(createSceneUniforms(), { get } as never)
  lib.light = light
  Object.assign(lib.blending, blending)
  const actors: Actor[] = []
  for (const id of ids) {
    const view = lib.create(id, look)
    await vi.waitFor(() => {
      if (!view.children.length) throw new Error(`${id} did not come`)
    }, 20_000)
    const anim = view.userData.skinned as SkinnedAnim
    let skin: SkinnedMesh | undefined
    view.traverse((o) => void (o instanceof SkinnedMesh && (skin = o)))
    if (!skin) throw new Error(`${id} has no skin`)
    const mesh = skin
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes
    const heaviest: string[] = []
    for (let i = 0; i < position!.count; i++) {
      let best = 0
      for (let k = 1; k < 4; k++) if (skinWeight!.getComponent(i, k) > skinWeight!.getComponent(i, best)) best = k
      heaviest.push(mesh.skeleton.bones[skinIndex!.getComponent(i, best)]!.name)
    }
    const bones: Bone[] = []
    view.traverse((o) => void ((o as Bone).isBone && bones.push(o as Bone)))
    actors.push({
      id,
      lib,
      view,
      anim,
      skin: mesh,
      bones,
      bone: (name) => view.getObjectByName(name)!,
      play(seconds) {
        for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) anim.update(1 / 60)
        view.updateMatrixWorld(true)
      },
      points: (which = () => true, every = 1) =>
        heaviest.flatMap((bone, i) => (i % every === 0 && which(bone) ? [mesh.localToWorld(mesh.getVertexPosition(i, new Vector3()))] : [])),
    })
  }
  return actors
}
