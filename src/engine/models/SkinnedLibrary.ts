import {
  AnimationMixer,
  Box3,
  Group,
  LoopOnce,
  LoopRepeat,
  MeshLambertMaterial,
  SRGBColorSpace,
  Vector3,
  AnimationClip,
  VectorKeyframeTrack,
  type AnimationAction,
  type Bone,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Registry } from '../registry/Registry'
import { stylize } from '../render/style'
import { createLogger } from '../util/log'
import type { ModelDef } from './defs'
import { clipRate, fitRootMotion, pinRootMotion } from './rootMotion'

const log = createLogger('skinned')

/** Played on a skinned character's view (`view.userData.skinned`). Names are roles of the model's `clips` or clips' own names. */
export interface SkinnedAnim {
  /** Roles and clip names this character can play. */
  readonly names: readonly string[]
  has(name: string): boolean
  /** Loop a clip (crossfading from what plays now); `rate` speeds it up or slows it down. */
  loop(name: string, rate?: number, fade?: number): boolean
  /** Play a clip once over the loop, then go back to the loop. */
  once(name: string, rate?: number, fade?: number): boolean
  /** Loop idle, walk or run (and how fast) for a biped moving at `speed` (1 = walking pace). */
  gait(speed: number): void
  /** What loops now. */
  readonly looping: string | null
  /** Advance the animation (called by the renderer for drawn characters). */
  update(dt: number): void
}

interface Template {
  scene: Object3D
  clips: Map<string, AnimationClip>
  /** Scale bringing the file's model to `height` world units. */
  scale: number
  roles: Record<string, string>
  walkPace: number
  runPace: number
}

/**
 * Skinned characters from glTF files: loaded once, cloned per entity (own skeleton, shared geometry,
 * materials and clips), the clips' root motion pinned (the entity moves, not the animation).
 * The file loads asynchronously; the view is an empty group until it is ready.
 */
export class SkinnedLibrary {
  private templates = new Map<string, Promise<Template | null>>()
  /** Draw characters from their lighter files (low graphics). */
  light = false

  constructor(private models: Registry<ModelDef>) {}

  clear(): void {
    this.templates.clear()
  }

  /** Does this id name a skinned model? */
  has(id: string): boolean {
    return !!this.models.get(id)?.skinned
  }

  create(id: string): Object3D {
    const group = new Group()
    group.name = id
    const anim = new Anim()
    group.userData.skinned = anim
    const lighter = this.light ? this.models.get(id)?.skinned?.light : undefined
    void this.template(id, lighter).then((t) => {
      if (!t) return
      const body = cloneSkinned(t.scene)
      body.scale.setScalar(t.scale)
      body.traverse((o) => {
        if ((o as Mesh).isMesh) {
          o.castShadow = true
          o.receiveShadow = true
          // the skeleton moves the mesh past its bind-pose bounds: never culled by those
          o.frustumCulled = false
        }
      })
      addHandSocket(body, t.scale)
      group.add(body)
      anim.bind(body, t)
    })
    return group
  }

  /** The character `id`, from the file of model `file` (its lighter one) or its own. */
  private template(id: string, file?: string): Promise<Template | null> {
    const key = file ? `${id}|${file}` : id
    let p = this.templates.get(key)
    if (!p) {
      p = this.load(id, file)
      this.templates.set(key, p)
    }
    return p
  }

  private async load(id: string, file?: string): Promise<Template | null> {
    const def = this.models.get(id)
    try {
      const url = file ? this.models.get(file)?.url : def?.url
      if (!def?.skinned || !url) throw new Error(`needs \`skinned\` and a .glb \`url\`${file ? ` (of "${file}")` : ''}`)
      const data = await (await fetch(url)).arrayBuffer()
      // files come compressed (EXT_meshopt_compression: the decoder's wasm is inline, fine over file://)
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')
      const scene = gltf.scene
      scene.updateMatrixWorld(true)
      const size = new Box3().setFromObject(scene).getSize(new Vector3())
      const root = rootBone(scene)
      let clips = new Map<string, AnimationClip>()
      for (const clip of gltf.animations) {
        if (root) {
          for (const track of clip.tracks) {
            if (track.name === `${root.name}.position`) pinRootMotion(track.values)
          }
        }
        clips.set(clip.name, clip)
      }
      scene.traverse((o) => {
        const m = o as Mesh
        if (m.isMesh) m.material = plain(m.material as MeshStandardMaterial)
      })
      const k = def.skinned
      let roles = k.clips
      if (k.clipsFrom) {
        const lender = this.models.get(k.clipsFrom)?.skinned
        const from = await this.template(k.clipsFrom, file ? lender?.light : undefined)
        if (!from) throw new Error(`no clips of "${k.clipsFrom}"`)
        clips = borrowClips(from, root)
        if (!Object.keys(roles).length) roles = from.roles
      }
      return { scene, clips, scale: k.height / Math.max(0.01, size.y), roles, walkPace: k.walkPace, runPace: k.runPace }
    } catch (e) {
      log.error(`model "${id}":`, e)
      return null
    }
  }
}

/** The file's PBR material as the game's own soft Lambert (the same light and grading as everything else). */
function plain(src: MeshStandardMaterial): Material {
  if (src.map) src.map.colorSpace = SRGBColorSpace
  const m = new MeshLambertMaterial({ map: src.map, normalMap: src.normalMap, color: src.color })
  src.dispose()
  return stylize(m)
}

/** Another character's clips for this one's skeleton: the same turns of the bones, its own proportions. */
function borrowClips(from: Template, root: Bone | null): Map<string, AnimationClip> {
  const hips = rootBone(from.scene)
  const out = new Map<string, AnimationClip>()
  for (const [name, clip] of from.clips) {
    const tracks = []
    for (const t of clip.tracks) {
      if (t.name.endsWith('.quaternion')) tracks.push(t)
      else if (root && hips && t.name === `${hips.name}.position`)
        tracks.push(new VectorKeyframeTrack(`${root.name}.position`, t.times, fitRootMotion(t.values, hips.position.y, root.position.toArray())))
    }
    out.set(name, new AnimationClip(name, clip.duration, tracks))
  }
  return out
}

/** The topmost bone (its parent isn't a bone): the one carrying the root motion. */
function rootBone(scene: Object3D): Bone | null {
  let found: Bone | null = null
  scene.traverse((o) => {
    if (!found && (o as Bone).isBone && !(o.parent as Bone | null)?.isBone) found = o as Bone
  })
  return found
}

const HAND_NAMES = ['handR', 'RightHand', 'mixamorigRightHand', 'hand_r']

/**
 * Held items hang off a part named `armR` in rig voxel units (1/12 of a block): give the right hand
 * such a part, so tools sit in the fist of a skinned character as they do on a rig.
 */
function addHandSocket(body: Object3D, scale: number): void {
  // three.js drops dots and colons from node names: Blender's `hand.R` is `handR`, Mixamo's `mixamorig:RightHand` is `mixamorigRightHand`
  const hand = HAND_NAMES.map((n) => body.getObjectByName(n)).find((o) => !!o)
  if (!hand) return
  const unscale = new Group()
  unscale.scale.setScalar(1 / scale)
  const rigScale = new Group()
  rigScale.scale.setScalar(1 / 12)
  const flip = new Group()
  // the bone points along +y to the fingers; a rig arm hangs along -y to its fist
  flip.rotation.z = Math.PI
  const arm = new Group()
  arm.name = 'armR'
  // the held item sits 3.4 voxels down the arm: put the fist on the palm
  arm.position.set(0, 3.0, -0.4)
  hand.add(unscale)
  unscale.add(rigScale)
  rigScale.add(flip)
  flip.add(arm)
}

class Anim implements SkinnedAnim {
  private mixer: AnimationMixer | null = null
  private actions = new Map<string, AnimationAction>()
  private roles: Record<string, string> = {}
  private current: AnimationAction | null = null
  private oneShot: AnimationAction | null = null
  private wanted: { name: string; rate: number } | null = null
  private walkPace = 1
  private runPace = 1.8
  looping: string | null = null
  names: readonly string[] = []

  bind(body: Object3D, t: Template): void {
    this.mixer = new AnimationMixer(body)
    for (const [name, clip] of t.clips) this.actions.set(name, this.mixer.clipAction(clip))
    this.roles = t.roles
    this.walkPace = t.walkPace
    this.runPace = t.runPace
    this.names = [...Object.keys(t.roles), ...t.clips.keys()]
    this.mixer.addEventListener('finished', (ev) => {
      if (ev.action !== this.oneShot) return
      this.oneShot = null
      ev.action.fadeOut(0.25)
      this.current?.reset().fadeIn(0.25).play()
    })
    const w = this.wanted
    if (w) {
      this.looping = null
      this.loop(w.name, w.rate, 0)
    }
  }

  private action(name: string): AnimationAction | undefined {
    return this.actions.get(this.roles[name] ?? name)
  }

  has(name: string): boolean {
    return !!this.action(name)
  }

  loop(name: string, rate = 1, fade = 0.25): boolean {
    if (!this.mixer) {
      this.wanted = { name, rate }
      return true
    }
    const a = this.action(name)
    if (!a) return false
    a.timeScale = rate
    if (this.looping === name) return true
    this.looping = name
    a.setLoop(LoopRepeat, Infinity)
    a.enabled = true
    if (this.oneShot) {
      // the loop comes back when the one-shot ends
      this.current?.stop()
      this.current = a
      return true
    }
    a.reset().play()
    if (this.current && this.current !== a && fade > 0) a.crossFadeFrom(this.current, fade, false)
    else this.current?.stop()
    this.current = a
    return true
  }

  gait(speed: number): void {
    if (speed < 0.05) this.loop('idle')
    else if (speed > (this.walkPace + this.runPace) / 2 && this.has('run')) this.loop('run', clipRate(speed, this.runPace))
    else this.loop('walk', clipRate(speed, this.walkPace))
  }

  once(name: string, rate = 1, fade = 0.2): boolean {
    const a = this.mixer ? this.action(name) : undefined
    if (!a) return false
    a.timeScale = rate
    a.setLoop(LoopOnce, 1)
    a.clampWhenFinished = true
    a.reset().play()
    if (this.current && fade > 0) a.crossFadeFrom(this.current, fade, false)
    this.oneShot = a
    return true
  }

  update(dt: number): void {
    this.mixer?.update(dt)
  }
}

/** A skinned mesh among a view's meshes? (silhouettes must follow its skeleton) */
export const isSkinned = (m: Mesh): m is SkinnedMesh => (m as SkinnedMesh).isSkinnedMesh === true
