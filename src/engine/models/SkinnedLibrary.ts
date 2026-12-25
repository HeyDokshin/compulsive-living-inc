import type { SceneUniforms } from '../render/SceneUniforms'
import { Box3, Group, Vector3, type AnimationClip, type Mesh, type MeshStandardMaterial, type Object3D, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Registry } from '../registry/Registry'
import { createLogger } from '../util/log'
import type { ModelDef } from './defs'
import { castAs } from '../render/depthKinds'
import { steadyTurns, stretchTurns } from './motion'
import { buildMove, overlays, standing } from './moves'
import { HANG, addFists, addHandSocket, armStand, palmsOf, spreadArms, trayTurn } from './hands'
import { pinRootMotion } from './rootMotion'
import { Anim } from './skinnedAnim'
import { OWN_LAYS, THIGH, borrowClips, disposeTemplate, goodStride, handTurn, measureSteps, solesOf, rootBone } from './skinnedTemplate'
import { LAYS, type Blending, type EyeSlot, type Template } from './skinnedTypes'
import { addSoftBones, hangingWear, type Hanging } from './softParts'
import { setKinds } from './skinKinds'
import { furGeometry, SkinFur, type FurNow } from './skinFur'
import { createSkinFace, restingEyes } from '../render/skinFace'
import { skinSurface } from '../render/skinSurface'

export type { Blending, SkinnedAnim } from './skinnedTypes'

const log = createLogger('skinned')

/** Seconds of averaging that take the tremor out of a file's clips: standing still (slow), and the rest. */
const STEADY_IDLE = 0.45
const STEADY = 0.045
/** Something worn tilts as if its weight hung this far under it (the file's units). */
const WEAR_REACH = 0.25
/** Where the eyes are, more or less (the file's units above the ground). */
const EYE_LEVEL = 1.4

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
  private readonly eyes = new Set<EyeSlot>()
  /** Everyone's fur at this zoom. */
  readonly fur: FurNow = { layers: 0, grown: 0 }
  /** Draw characters from their lighter files (low graphics). */
  light = false
  /** Shared by every character. */
  readonly blending: Blending = { blend: 0.26, gait: 0.16, idleRate: 0.6, breath: 1.4, breathEvery: 4, lean: 5, glance: 12, sway: 1.6, soft: 1 }

  constructor(
    private uniforms: SceneUniforms,
    private models: Registry<ModelDef>,
  ) {}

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

  /** Everyone's eyes and mouth, for the plugin that plays them. */
  eachEyes(fn: (slot: EyeSlot) => void): void {
    for (const s of this.eyes) {
      if ((s.root.userData.skinned as Anim).disposed) this.eyes.delete(s)
      else fn(s)
    }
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
      const fur = new SkinFur(this.fur)
      const eyes: EyeSlot = {
        root: group,
        height: t.scale * EYE_LEVEL,
        pose: restingEyes(),
        get gaze() {
          return anim.gazeTarget
        },
      }
      const worn: Hanging[] = []
      const fit = this.models.get(id)?.skinned?.attachment
      if (fit && part) {
        const bone = body.getObjectByName(fit.bone)
        const accessory = bone && part(fit.slot)
        if (bone && accessory) {
          accessory.position.set(...fit.at)
          accessory.scale.set(...fit.scale)
          // Preserve model-space placement while converting to the bone's local axes.
          bone.attach(accessory)
          worn.push(hangingWear(accessory, WEAR_REACH, fit.tilt))
        }
      }
      body.scale.setScalar(t.scale)
      body.traverse((o) => {
        if ((o as Mesh).isMesh) {
          o.castShadow = true
          if (isSkinned(o as Mesh)) castAs(o as Mesh, 'skinned')
          o.receiveShadow = true
          // the skeleton moves the mesh past its bind-pose bounds: never culled by those
          o.frustumCulled = false
          // (one material per character: its face is this one's while this one is drawn)
          if (t.face) o.onBeforeRender = () => t.face!.pose(eyes.pose)
        }
      })
      // (after the walk above: the layers are no bodies)
      for (const [name, f] of t.fur ?? []) fur.add(body.getObjectByName(name) as SkinnedMesh, f.geometry, f.material, f.layers)
      group.userData.skinFur = fur
      if (t.face) this.eyes.add(eyes)
      addHandSocket(body, t)
      group.add(body)
      anim.bind(body, t, worn)
    })
  }

  /** The character `id`, from the file of model `file` (its lighter one) or its own. */
  private template(id: string, file?: string): Promise<Template | null> {
    const key = file ? `${id}|${file}` : id
    let p = this.templates.get(key)
    if (!p) {
      const epoch = this.epoch
      p = this.load(id, file).then((t) => {
        if (t && epoch !== this.epoch) {
          // (the content was read again meanwhile: this one is nobody's to free later. Whoever still wants the
          // character has asked again by now, and gets that one; nothing more is read for a view that is gone)
          disposeTemplate(t)
          return this.templates.get(key) ?? null
        }
        if (t) this.loaded.push(t)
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
      const bounds = new Box3().setFromObject(scene)
      const size = bounds.getSize(new Vector3())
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
      const k = def.skinned
      const face = createSkinFace(k)
      const sources = new Map<Mesh, MeshStandardMaterial>()
      scene.traverse((o) => {
        const m = o as Mesh
        if (!m.isMesh) return
        const src = m.material as MeshStandardMaterial
        setKinds(m.geometry, src.map, this.light ? undefined : k.surfaces)
        sources.set(m, src)
        m.material = skinSurface(this.uniforms, src, face)
      })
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
      const scale = k.height / Math.max(0.01, size.y)
      const palms = palmsOf(scene, scale)
      for (const [name, move] of Object.entries(moves)) {
        if (root) clips.set(name, buildMove(name, move, scene, root, idle, palms))
        hits[name] = move.hit * move.seconds
      }
      const pose = standing(scene, idle)
      const turns = { hold: holding, grab: grabbing, ...OWN_LAYS }
      const lays = Object.fromEntries(LAYS.map((name) => [name, overlays(scene, pose, turns[name])])) as Template['lays']
      // the hand as it is with the arm held up: its own turns laid over each bone from the shoulder down
      const arms = k.arms ? spreadArms(scene, pose, k.arms) : []
      const grip = handTurn(scene, pose.stand, [...arms, ...lays.hold])
      const up = trayTurn(scene)
      const tray = { turn: up, grip: handTurn(scene, pose.stand, [...arms, ...lays.hold, ...up]) }
      const down = overlays(scene, pose, HANG)
      const hang = { turn: down, grip: handTurn(scene, pose.stand, [...arms, ...down]) }
      const soles = solesOf(scene, bounds.min.y)
      const steps = (role: string) => {
        const s = measureSteps(scene, clips.get(roles[role] ?? role), soles, bounds.min.y, role === 'idle')
        return { ...s, stride: s.stride * scale }
      }
      const walk = clips.get(roles.walk ?? 'walk')
      const leg = ['shinL', 'footL'].reduce((sum, n) => sum + (scene.getObjectByName(n)?.position.length() ?? 0), 0)
      if (walk && k.clipsFrom) clips.set(walk.name, goodStride(walk, steps('walk'), leg * scale))
      const idleRise = steps('idle').rise
      const walkSteps = steps('walk')
      const runSteps = steps('run')
      // (last: the clips and moves above are for the bones of the file)
      const soft = addSoftBones(scene, k.soft ?? [])
      const fists = addFists(scene, scale)
      // (fur after them: it hangs on the same bones as the ears and the tail it grows on)
      const fur: NonNullable<Template['fur']> = new Map()
      for (const [m, src] of sources) {
        const geometry = this.light ? null : furGeometry(m.geometry)
        const layers = { uLayers: { value: 1 }, uGrown: { value: 0 } }
        if (geometry) fur.set(m.name, { geometry, material: skinSurface(this.uniforms, src, face, layers), layers })
        src.dispose()
      }
      return {
        scene,
        face,
        fur,
        clips,
        hits,
        lays,
        arms,
        still: armStand(scene, pose.stand),
        soft,
        grip,
        tray,
        hang,
        fists,
        scale,
        sole: bounds.min.y,
        soles,
        roles,
        walkPace: k.walkPace,
        runPace: k.runPace,
        idleRise,
        walkSteps,
        runSteps,
      }
    } catch (e) {
      log.error(`model "${id}":`, e)
      return null
    }
  }
}

/** A skinned mesh among a view's meshes? (silhouettes must follow its skeleton) */
export const isSkinned = (m: Mesh): m is SkinnedMesh => (m as SkinnedMesh).isSkinnedMesh === true
