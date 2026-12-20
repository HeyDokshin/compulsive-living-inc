import {
  AnimationMixer,
  Box3,
  Group,
  LoopOnce,
  MeshLambertMaterial,
  SRGBColorSpace,
  Vector3,
  AnimationClip,
  Quaternion,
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
import { withFormShade } from '../render/characterMaterial'
import { createLogger } from '../util/log'
import type { ModelDef } from './defs'
import { approach, follow, gaitMix, smooth, steadyTurns, stretchTurns, turned, within, type GaitMix } from './motion'
import { buildMove, overlays, standing, type Overlay } from './moves'
import { cadence, fitRootMotion, pinRootMotion, strideOf } from './rootMotion'

const log = createLogger('skinned')

/** Played on a skinned character's view (`view.userData.skinned`). Names are roles of the model's `clips` or clips' own names. */
export interface SkinnedAnim {
  /** Roles and clip names this character can play. */
  readonly names: readonly string[]
  has(name: string): boolean
  /** How long a clip or move lasts (seconds); null if there is none. */
  seconds(name: string): number | null
  /** When a move takes effect (the axe lands, the fingers close), seconds from its start; 0 if it has no such moment. */
  hit(name: string): number
  /** Loop a clip (blending over from what plays now); `rate` speeds it up or slows it down. */
  loop(name: string, rate?: number): boolean
  /** Play a clip or a move once over the loop, then go back to the loop. */
  once(name: string, rate?: number): boolean
  /**
   * Idle, walk and run blended for a biped moving at `speed` (1 = walking pace). `ground`: how fast it
   * really goes (blocks/s), which the steps keep to; without it, as fast as the clip was made for.
   */
  gait(speed: number, ground?: number): void
  /** Both hands on something in front, over whatever else plays. `back`: it walks backwards. */
  grab(on: boolean, back?: boolean): void
  /** What loops now. */
  readonly looping: string | null
  /** Advance the animation (called by the renderer for drawn characters; for a view of your own, by you). */
  update(dt: number): void
  /** Throw it away with its view (the renderer does so for characters of entities). */
  dispose(): void
}

interface Template {
  scene: Object3D
  clips: Map<string, AnimationClip>
  /** Scale bringing the file's model to `height` world units. */
  scale: number
  roles: Record<string, string>
  walkPace: number
  runPace: number
  /** How far a loop of the walk and of the run carries this character (blocks). */
  walkStride: number
  runStride: number
  /** Moves' moments of effect (seconds). */
  hits: Record<string, number>
  /** The arm of someone with a thing in the hand, and a breath in (each over whatever else plays). */
  hold: Overlay[]
  grab: Overlay[]
  breath: Overlay[]
  /** Into a turn to the left, forward (speeding up), a look to the left, the weight on the left leg. */
  lean: Overlay[]
  pitch: Overlay[]
  glance: Overlay[]
  sway: Overlay[]
  /** Turns the hand so that what it holds stands upright, facing forward (standing, thing in hand). */
  grip: Quaternion
}

/** The legs go at most this many times faster than their clip. */
const MOST_HASTE = 3.6

/** Seconds of averaging that take the tremor out of a file's clips: standing still (slow), and the rest. */
const STEADY_IDLE = 0.45
const STEADY = 0.045

/** How animations blend (`render.characters` in the engine config), seconds. */
export interface Blending {
  /** One animation into another. */
  blend: number
  /** The gait catching up with a change of speed. */
  gait: number
  /** How fast the idle clip plays, how deep one breathes (degrees of the chest) and seconds a breath takes. */
  idleRate: number
  breath: number
  breathEvery: number
  /** Degrees: leaning into a turn and with a change of pace, looking about and shifting one's weight when standing. */
  lean: number
  glance: number
  sway: number
}

/**
 * Skinned characters from glTF files: loaded once, cloned per entity (own skeleton, shared geometry,
 * materials and clips), the clips' root motion pinned (the entity moves, not the animation).
 * The file loads asynchronously; the view is an empty group until it is ready.
 */
export class SkinnedLibrary {
  private templates = new Map<string, Promise<Template | null>>()
  private loaded: Template[] = []
  private epoch = 0
  private closed = false
  /** Draw characters from their lighter files (low graphics). */
  light = false
  /** Shared by every character. */
  readonly blending: Blending = { blend: 0.26, gait: 0.16, idleRate: 0.6, breath: 1.4, breathEvery: 4, lean: 5, glance: 12, sway: 1.6 }

  constructor(private models: Registry<ModelDef>) {}

  clear(): void {
    this.epoch++
    for (const t of this.loaded) disposeTemplate(t)
    this.loaded.length = 0
    this.templates.clear()
  }

  dispose(): void {
    this.closed = true
    this.clear()
  }

  /** Does this id name a skinned model? */
  has(id: string): boolean {
    return !!this.models.get(id)?.skinned
  }

  create(id: string, part?: (slot: string) => Object3D | undefined): Object3D {
    const group = new Group()
    group.name = id
    const anim = new Anim(this.blending)
    group.userData.skinned = anim
    this.fill(id, group, anim, part)
    return group
  }

  /** Put the character into its view once its file is there. */
  private fill(id: string, group: Group, anim: Anim, part?: (slot: string) => Object3D | undefined): void {
    const lighter = this.light ? this.models.get(id)?.skinned?.light : undefined
    const epoch = this.epoch
    void this.template(id, lighter).then((t) => {
      if (anim.disposed || this.closed) return
      // the models were dropped while it loaded (mods, content): ask again, or a view nobody rebuilds stays empty
      if (epoch !== this.epoch) return this.fill(id, group, anim, part)
      if (!t) return
      const body = cloneSkinned(t.scene)
      const fit = this.models.get(id)?.skinned?.attachment
      if (fit && part) {
        const bone = body.getObjectByName(fit.bone)
        const accessory = bone && part(fit.slot)
        if (bone && accessory) {
          accessory.position.set(...fit.at)
          accessory.scale.set(...fit.scale)
          // Preserve model-space placement while converting to the bone's local axes.
          bone.attach(accessory)
        }
      }
      body.scale.setScalar(t.scale)
      body.traverse((o) => {
        if ((o as Mesh).isMesh) {
          o.castShadow = true
          o.receiveShadow = true
          // the skeleton moves the mesh past its bind-pose bounds: never culled by those
          o.frustumCulled = false
        }
      })
      addHandSocket(body, t)
      group.add(body)
      anim.bind(body, t)
    })
  }

  /** The character `id`, from the file of model `file` (its lighter one) or its own. */
  private template(id: string, file?: string): Promise<Template | null> {
    const key = file ? `${id}|${file}` : id
    let p = this.templates.get(key)
    if (!p) {
      const epoch = this.epoch
      p = this.load(id, file).then((t) => {
        if (t) {
          if (epoch === this.epoch) this.loaded.push(t)
          else disposeTemplate(t)
        }
        return t
      })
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
      const loops = [roles.idle ?? 'idle', roles.walk ?? 'walk', roles.run ?? 'run']
      for (const clip of clips.values()) {
        const spread = clip.name === loops[0] ? STEADY_IDLE : STEADY
        for (const track of clip.tracks)
          if (track.name.endsWith('.quaternion')) track.values = steadyTurns(track.times, track.values, spread, loops.includes(clip.name))
      }
      if (k.walks) {
        const more = this.models.get(k.walks)?.url
        if (!more) throw new Error(`no walks "${k.walks}"`)
        const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await (await fetch(more)).arrayBuffer(), '')
        for (const clip of file.animations) {
          for (const track of clip.tracks) {
            if (root && track.name === `${root.name}.position`) pinRootMotion(track.values)
            if (track.name.endsWith('.quaternion')) track.values = steadyTurns(track.times, track.values, STEADY, true)
          }
          clips.set(clip.name, clip)
          loops.push(clip.name)
        }
      }
      for (const name of loops.slice(1))
        for (const track of clips.get(name)?.tracks ?? []) if (THIGH.test(track.name)) track.values = stretchTurns(track.values, k.stride)
      if (k.clipsFrom) {
        const lender = this.models.get(k.clipsFrom)?.skinned
        const from = await this.template(k.clipsFrom, file ? lender?.light : undefined)
        if (!from) throw new Error(`no clips of "${k.clipsFrom}"`)
        clips = borrowClips(from, root)
        const own = Object.entries(roles).filter(([role, clip]) => clips.has(clip) || void log.warn(`model "${id}": no clip "${clip}" for "${role}"`))
        roles = { ...from.roles, ...Object.fromEntries(own) }
      }
      const moves = k.moves ?? (k.clipsFrom ? this.models.get(k.clipsFrom)?.skinned?.moves : undefined) ?? {}
      const hits: Record<string, number> = {}
      const holding = k.hold ?? (k.clipsFrom ? this.models.get(k.clipsFrom)?.skinned?.hold : undefined) ?? {}
      const grabbing = k.grab ?? (k.clipsFrom ? this.models.get(k.clipsFrom)?.skinned?.grab : undefined) ?? {}
      const idle = clips.get(roles.idle ?? 'idle')
      for (const [name, move] of Object.entries(moves)) {
        if (root) clips.set(name, buildMove(name, move, scene, root, idle))
        hits[name] = move.hit * move.seconds
      }
      const pose = standing(scene, idle)
      const hold = overlays(scene, pose, holding)
      const grab = overlays(scene, pose, grabbing)
      const breath = overlays(scene, pose, BREATH)
      const lean = overlays(scene, pose, LEAN)
      const pitch = overlays(scene, pose, PITCH)
      const glance = overlays(scene, pose, GLANCE)
      const sway = overlays(scene, pose, SWAY)
      // the hand as it is with the arm held up: its own turns laid over each bone from the shoulder down
      const grip = handTurn(scene, pose.stand, hold)
      const scale = k.height / Math.max(0.01, size.y)
      const walkStride = measureStride(scene, clips.get(roles.walk ?? 'walk')) * scale
      const runStride = measureStride(scene, clips.get(roles.run ?? 'run')) * scale
      return {
        scene,
        clips,
        hits,
        hold,
        grab,
        breath,
        lean,
        pitch,
        glance,
        sway,
        grip,
        scale,
        roles,
        walkPace: k.walkPace,
        runPace: k.runPace,
        walkStride,
        runStride,
      }
    } catch (e) {
      log.error(`model "${id}":`, e)
      return null
    }
  }
}

function disposeTemplate(t: Template): void {
  t.scene.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mat of mats) {
      if (!mat) continue
      const std = mat as MeshStandardMaterial
      std.map?.dispose()
      std.normalMap?.dispose()
      mat.dispose()
    }
  })
}

/** The file's PBR material as the game's own soft Lambert (the same light, form shade and grading as everything else). */
function plain(src: MeshStandardMaterial): Material {
  if (src.map) src.map.colorSpace = SRGBColorSpace
  const m = new MeshLambertMaterial({ map: src.map, normalMap: src.normalMap, color: src.color })
  src.dispose()
  return stylize(withFormShade(m))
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

/** The bones that swing the legs. */
const THIGH = /^(thigh[LR]|(mixamorig)?(Left|Right)UpLeg)\.quaternion$/
const FEET = [
  ['footL', 'footR'],
  ['LeftFoot', 'RightFoot'],
  ['mixamorigLeftFoot', 'mixamorigRightFoot'],
]
const FOOT_SAMPLES = 48
/** How far a loop of `clip` carries its character (the file's units), from how the feet move. */
function measureStride(scene: Object3D, clip: AnimationClip | undefined): number {
  if (!clip) return 0
  const body = cloneSkinned(scene)
  const pair = FEET.find((names) => names.every((n) => body.getObjectByName(n)))
  if (!pair) return 0
  const mixer = new AnimationMixer(body)
  mixer.clipAction(clip).play()
  const at = new Vector3()
  const paths = pair.map((name) => ({ bone: body.getObjectByName(name)!, y: new Float32Array(FOOT_SAMPLES), z: new Float32Array(FOOT_SAMPLES) }))
  for (let i = 0; i < FOOT_SAMPLES; i++) {
    mixer.setTime((i / FOOT_SAMPLES) * clip.duration)
    body.updateMatrixWorld(true)
    for (const p of paths) {
      p.bone.getWorldPosition(at)
      p.y[i] = at.y
      p.z[i] = at.z
    }
  }
  mixer.stopAllAction()
  return strideOf(paths, clip.duration)
}

/** The topmost bone (its parent isn't a bone): the one carrying the root motion. */
function rootBone(scene: Object3D): Bone | null {
  let found: Bone | null = null
  scene.traverse((o) => {
    if (!found && (o as Bone).isBone && !(o.parent as Bone | null)?.isBone) found = o as Bone
  })
  return found
}

/** A breath in, per degree (about the character's axes): the chest opens, the head stays level. */
const BREATH: Record<string, readonly [number, number, number]> = { spine002: [-10, 0, 0], spine005: [8, 0, 0], shoulderR: [0, 0, 4], shoulderL: [0, 0, -4] }
/** Ten degrees of the rest, the same way: the body leads, the head stays upright and looks where one is going. */
const LEAN: typeof BREATH = { spine001: [0, 0, -5], spine002: [0, 0, -5], spine005: [0, 8, 6] }
const PITCH: typeof BREATH = { spine001: [5, 0, 0], spine002: [5, 0, 0], spine005: [-8, 0, 0] }
const GLANCE: typeof BREATH = { spine002: [0, 1.5, 0], spine004: [0, 3, 0], spine005: [0, 7, 0] }
const SWAY: typeof BREATH = { spine001: [0, 0, 6], spine002: [0, 0, 4], spine005: [0, 0, -7] }
/** Turning this fast (radians/s) one leans all the way; a change of pace (walking paces/s) that does. */
const FULL_TURN = 5
const FULL_PUSH = 6
/** Seconds the lean takes to follow. */
const LEAN_TIME = 0.16
/** Turning on the spot: the feet step as if going this much (walking paces, blocks/s) per radian/s, at most so much. */
const TURN_STEP = 0.06
const TURN_STEP_MOST = 0.24
const TURN_GROUND = 0.2
/** Looks about every so often (seconds, from and how much more), takes this long to turn the head. */
const GLANCE_EVERY = [2.2, 4.5] as const
const GLANCE_TIME = 0.28
/** Seconds from one leg to the other and back. */
const SWAY_EVERY = 7.3
/** From the wrist to the middle of the palm (rig voxels). */
const PALM = 0.75
const HAND_NAMES = ['handR', 'RightHand', 'mixamorigRightHand', 'hand_r']

const handOf = (body: Object3D): Object3D | undefined => HAND_NAMES.map((n) => body.getObjectByName(n)).find((o) => !!o)

/** What undoes the right hand's turn when standing with the overlays `over` on. */
function handTurn(scene: Object3D, stand: ReadonlyMap<string, Quaternion>, over: readonly Overlay[]): Quaternion {
  const out = new Quaternion()
  for (let o: Object3D | null = handOf(scene) ?? null; o; o = o.parent) {
    const name = o.name
    const turn = over.find((v) => v.bone === name)?.turn
    if (turn) out.premultiply(turn)
    out.premultiply(stand.get(name) ?? o.quaternion)
  }
  return out.invert()
}

/** An overlay on one character's bone: how the bone is without it (put back before the clips play on). */
interface Laid {
  bone: Object3D
  turn: Quaternion
  bare: Quaternion
}
const lay = (body: Object3D, list: readonly Overlay[]): Laid[] =>
  list.flatMap(({ bone, turn }) => {
    const o = body.getObjectByName(bone)
    return o ? [{ bone: o, turn, bare: o.quaternion.clone() }] : []
  })
const NONE = new Quaternion()
const part = new Quaternion()
/** Lay a `share` of each overlay over its bone (a small turn may go either way: −1…1). */
function layOver(list: readonly Laid[], share: number): void {
  for (const l of list) {
    part.slerpQuaternions(NONE, l.turn, Math.abs(share))
    if (share < 0) part.invert()
    l.bone.quaternion.multiply(part)
  }
}

/**
 * Held items hang off a part named `armR` in rig voxel units (1/12 of a block): give the right hand
 * such a part, so tools sit in the fist of a skinned character as they do on a rig.
 */
function addHandSocket(body: Object3D, t: Template): void {
  // three.js drops dots and colons from node names: Blender's `hand.R` is `handR`, Mixamo's `mixamorig:RightHand` is `mixamorigRightHand`
  const hand = handOf(body)
  if (!hand) return
  const unscale = new Group()
  unscale.scale.setScalar(1 / t.scale)
  const rigScale = new Group()
  rigScale.scale.setScalar(1 / 12)
  // the palm, up the bone towards the fingers; turned so that the character's axes are the thing's
  const palm = new Group()
  palm.position.y = PALM
  palm.quaternion.copy(t.grip)
  const arm = new Group()
  arm.name = 'armR'
  // a rig's arm has its fist at (0, -3.4, 0.4): put that on the palm
  arm.position.set(0, 3.4, -0.4)
  hand.add(unscale)
  unscale.add(rigScale)
  rigScale.add(palm)
  palm.add(arm)
}

/** A clip in the mix: how much of it there is now and how much there should be. */
interface Track {
  action: AnimationAction
  weight: number
  target: number
}

/**
 * Everything a character plays, mixed: loops (idle, walk and run by its speed, or one named loop) and
 * a one-shot over them. Each clip's share only ever slides towards its target, so a change of mind
 * halfway through a blend never jumps; the shares always add up to 1.
 */
class Anim implements SkinnedAnim {
  private mixer: AnimationMixer | null = null
  private body: Object3D | null = null
  private t: Template | null = null
  private tracks = new Map<string, Track>()
  private loops: Track[] = []
  private shots: Track[] = []
  private shot: Track | null = null
  /** The named loop; null: by the speed. */
  private named: { name: string; rate: number } | null = null
  private wantedSpeed = 0
  private speed = 0
  private wantedGround: number | undefined
  private ground = 0
  /** Where in the step walking and running are (0…1): one for both, so the feet agree. */
  private step = 0
  private readonly mix: GaitMix = { idle: 1, walk: 0, run: 0 }
  private started = false
  private hold: Laid[] = []
  private grabbed: Laid[] = []
  private grabs = false
  private grabbing = 0
  private backwards = false
  private breath: Laid[] = []
  private lean: Laid[] = []
  private pitch: Laid[] = []
  private glance: Laid[] = []
  private sway: Laid[] = []
  /** Everything laid over the clips. */
  private laid: Laid[][] = []
  /** Which way the view faced last (null: not seen yet) and how fast it turns. */
  private yaw: number | null = null
  private turning = 0
  private leaning = 0
  private pitching = 0
  private looking = 0
  private lookAt = 0
  private lookIn = Math.random() * GLANCE_EVERY[1]
  private swaying = Math.random()
  /** Everyone stands in a moment and at a pace of their own. */
  private readonly idleFrom = Math.random()
  private readonly idlePace = 0.9 + Math.random() * 0.2
  /** The right hand's socket: something hangs in it when something is held. */
  private socket: Object3D | undefined
  private holding = 0
  private breathing = Math.random()
  disposed = false
  names: readonly string[] = []

  constructor(private blending: Blending) {}

  bind(body: Object3D, t: Template): void {
    this.body = body
    this.mixer = new AnimationMixer(body)
    this.t = t
    this.hold = lay(body, t.hold)
    this.grabbed = lay(body, t.grab)
    this.breath = lay(body, t.breath)
    this.lean = lay(body, t.lean)
    this.pitch = lay(body, t.pitch)
    this.glance = lay(body, t.glance)
    this.sway = lay(body, t.sway)
    this.laid = [this.hold, this.grabbed, this.breath, this.lean, this.pitch, this.glance, this.sway]
    this.socket = body.getObjectByName('armR')
    this.names = [...new Set([...Object.keys(t.roles), ...t.clips.keys()])]
  }

  dispose(): void {
    this.disposed = true
    if (this.mixer) {
      this.mixer.stopAllAction()
      if (this.body) this.mixer.uncacheRoot(this.body)
    }
    this.mixer = null
    this.body = null
    this.t = null
    this.tracks.clear()
    this.loops.length = 0
    this.shots.length = 0
    this.shot = null
    for (const list of this.laid) list.length = 0
    this.laid.length = 0
    this.socket = undefined
  }

  private clip(name: string): AnimationClip | undefined {
    return this.t?.clips.get(this.t.roles[name] ?? name)
  }

  private track(name: string, list: Track[]): Track | undefined {
    const clip = this.clip(name)
    if (!clip || !this.mixer) return undefined
    let tr = this.tracks.get(clip.name)
    if (!tr) {
      tr = { action: this.mixer.clipAction(clip), weight: 0, target: 0 }
      tr.action.setEffectiveWeight(0)
      this.tracks.set(clip.name, tr)
    }
    if (!list.includes(tr)) list.push(tr)
    return tr
  }

  get looping(): string | null {
    if (!this.mixer) return null
    if (this.named) return this.named.name
    const m = this.mix
    return m.idle >= m.walk && m.idle >= m.run ? 'idle' : m.walk >= m.run ? 'walk' : 'run'
  }

  has(name: string): boolean {
    return !!this.clip(name)
  }

  seconds(name: string): number | null {
    return this.clip(name)?.duration ?? null
  }

  hit(name: string): number {
    return this.t?.hits[name] ?? 0
  }

  loop(name: string, rate = 1): boolean {
    if (this.mixer && !this.has(name)) return false
    if (this.named?.name === name) this.named.rate = rate
    else this.named = { name, rate }
    return true
  }

  gait(speed: number, ground?: number): void {
    this.named = null
    this.wantedGround = ground
    this.wantedSpeed = speed
  }

  grab(on: boolean, back = false): void {
    this.grabs = on
    this.backwards = on && back
  }

  once(name: string, rate = 1): boolean {
    const tr = this.track(name, this.shots)
    if (!tr) return false
    if (this.shot && this.shot !== tr) this.shot.target = 0
    this.shot = tr
    tr.target = 1
    const a = tr.action
    a.reset().setLoop(LoopOnce, 1)
    a.clampWhenFinished = true
    a.timeScale = rate
    a.setEffectiveWeight(tr.weight).play()
    return true
  }

  update(dt: number): void {
    const mixer = this.mixer
    const t = this.t
    if (!mixer || !t) return
    // how fast it turns, as drawn (put facing another way at once is no turning)
    const yaw = this.body?.parent?.rotation.y ?? 0
    const by = this.yaw === null ? 0 : turned(this.yaw, yaw)
    this.yaw = yaw
    const rate = dt > 0 && Math.abs(by) < 1 ? within(by / dt, FULL_TURN * 2) : 0
    this.turning += (rate - this.turning) * follow(LEAN_TIME, dt)
    // the feet step round when one turns on the spot
    const round = Math.abs(this.turning)
    const steps = round * TURN_STEP > 0.05 ? Math.min(TURN_STEP_MOST, round * TURN_STEP) : 0
    const onTheSpot = steps > this.wantedSpeed
    const pace = this.speed
    this.speed += ((onTheSpot ? steps : this.wantedSpeed) - this.speed) * follow(this.blending.gait, dt)
    const push = dt > 0 ? within((this.speed - pace) / dt / FULL_PUSH, 1) : 0
    for (const tr of this.loops) tr.target = 0
    if (this.named) this.aim(this.named.name, 1, this.named.rate)
    else {
      const m = gaitMix(this.speed, t.walkPace, this.has('run') ? t.runPace : Infinity, this.mix)
      const idle = this.aim('idle', m.idle, this.blending.idleRate * this.idlePace)
      if (idle && !idle.action.isScheduled()) idle.action.time = this.idleFrom * idle.action.getClip().duration
      const walk = this.aim('walk', m.walk, 0)
      const run = this.aim('run', m.run, 0)
      // walking and running step together
      const going = m.walk + m.run
      if (going > 0) {
        const wLasts = walk?.action.getClip().duration ?? 1
        const rLasts = run?.action.getClip().duration ?? wLasts
        // a loop covers this much ground (standing mixed in shortens the steps), at most this often
        const stride = m.walk * t.walkStride + m.run * t.runStride
        const most = (MOST_HASTE * (m.walk / wLasts + m.run / rLasts)) / going
        const at = (m.walk * t.walkStride) / wLasts + (m.run * t.runStride) / rLasts
        // walking on the spot (against a wall, in the mirror): as fast as the clip was made for
        const own = onTheSpot
          ? round * TURN_GROUND
          : this.wantedGround === undefined
            ? (at * this.speed) / (m.walk * t.walkPace + m.run * t.runPace || 1)
            : this.wantedGround
        this.ground += (own - this.ground) * follow(this.blending.gait, dt)
        const by = cadence(this.ground, stride, most) * dt
        this.step = (this.step + (this.backwards ? 1 - (by % 1) : by)) % 1
      } else this.ground = 0
      if (walk) walk.action.time = this.step * walk.action.getClip().duration
      if (run) run.action.time = this.step * run.action.getClip().duration
    }

    const slide = this.blending.blend > 0 ? dt / this.blending.blend : 1
    let sum = 0
    for (const tr of this.loops) sum += tr.weight = this.started ? approach(tr.weight, tr.target, slide) : tr.target
    // the one-shot leaves in time to be gone as its clip ends
    let over = 0
    for (const tr of this.shots) {
      const a = tr.action
      if (a.getClip().duration - a.time <= this.blending.blend * a.timeScale) tr.target = 0
      tr.weight = approach(tr.weight, tr.target, slide)
      over += smooth(tr.weight)
    }
    const cover = Math.min(1, over)
    for (const tr of this.loops) put(tr.action, sum > 0 ? (tr.weight / sum) * (1 - cover) : 0)
    for (const tr of this.shots) put(tr.action, over > 0 ? (smooth(tr.weight) / over) * cover : 0, tr.target > 0)
    this.started = true
    // the clips go on from the bones as they left them
    for (const list of this.laid) for (const l of list) l.bone.quaternion.copy(l.bare)
    mixer.update(dt)
    for (const list of this.laid) for (const l of list) l.bare.copy(l.bone.quaternion)
    this.holding = approach(this.holding, this.socket?.children.length ? 1 : 0, slide)
    if (this.holding > 0) layOver(this.hold, smooth(this.holding) * (1 - cover))
    this.grabbing = approach(this.grabbing, this.grabs ? 1 : 0, slide)
    if (this.grabbing > 0) layOver(this.grabbed, smooth(this.grabbing) * (1 - cover))
    const b = this.blending
    if (b.breathEvery > 0) this.breathing = (this.breathing + dt / b.breathEvery) % 1
    // (the overlay is ten degrees of the chest)
    layOver(this.breath, (Math.sin(this.breathing * Math.PI * 2) * b.breath * (1 - cover)) / 10)

    // into the turn (the more the faster one goes), forward when setting off, back when stopping
    const moving = 1 - this.mix.idle
    this.leaning += (within(this.turning / FULL_TURN, 1) * moving - this.leaning) * follow(LEAN_TIME, dt)
    this.pitching += (push - this.pitching) * follow(LEAN_TIME, dt)
    const free = this.named ? 0 : 1 - cover
    layOver(this.lean, (this.leaning * b.lean * free) / 10)
    layOver(this.pitch, (this.pitching * b.lean * free) / 10)
    // standing: the weight from leg to leg, a look to one side or the other
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = GLANCE_EVERY[0] + Math.random() * GLANCE_EVERY[1]
      this.lookAt = Math.random() < 0.5 ? 0 : Math.random() * 2 - 1
    }
    const still = this.mix.idle * free
    this.looking += (this.lookAt * still - this.looking) * follow(GLANCE_TIME, dt)
    layOver(this.glance, (this.looking * b.glance) / 10)
    this.swaying = (this.swaying + dt / SWAY_EVERY) % 1
    layOver(this.sway, (Math.sin(this.swaying * Math.PI * 2) * b.sway * still) / 10)
  }

  /** Set how much of a loop there should be. */
  private aim(name: string, target: number, rate: number): Track | undefined {
    const tr = this.track(name, this.loops)
    if (!tr) return undefined
    tr.target = target
    tr.action.timeScale = rate
    return tr
  }
}

/** Give an action its share of the mix, starting it when it has any and stopping it when it has none (unless it is `due`). */
function put(a: AnimationAction, weight: number, due = false): void {
  if (weight > 0 || due) {
    a.setEffectiveWeight(weight)
    if (!a.isScheduled()) a.play()
  } else if (a.isScheduled()) a.stop()
}

/** A skinned mesh among a view's meshes? (silhouettes must follow its skeleton) */
export const isSkinned = (m: Mesh): m is SkinnedMesh => (m as SkinnedMesh).isSkinnedMesh === true
