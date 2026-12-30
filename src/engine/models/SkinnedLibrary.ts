import type { SceneUniforms } from '../render/SceneUniforms'
import {
  Box3,
  Group,
  Vector3,
  type AnimationClip,
  type Bone,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
} from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Registry } from '../registry/Registry'
import { createLogger } from '../util/log'
import type { ModelDef } from './defs'
import { readGltf } from './gltfFile'
import { Loads } from './loads'
import { PictureSet, Pictures } from './pictures'
import { castAs } from '../render/depthKinds'
import { steadyTurns, stretchTurns } from './motion'
import { buildMove, overlays, standing } from './moves'
import { HANG, addFists, addHandSocket, armStand, palmsOf, spreadArms, trayTurn } from './hands'
import { pinRootMotion } from './rootMotion'
import { Anim } from './skinnedAnim'
import { OWN_LAYS, THIGH, borrowClips, disposeTemplate, goodStride, handTurn, measureSteps, solesOf, rootBone, type Motion } from './skinnedTemplate'
import { LAYS, type Blending, type Coat, type EyeSlot, type Template } from './skinnedTypes'
import { addSoftBones, hangingWear, type Hanging } from './softParts'
import { setKinds } from './skinKinds'
import { furGeometry, furLayers, SkinFur, type FurNow } from './skinFur'
import type { OwnHead } from '../render/ownHead'
import { createSkinFace, restingEyes } from '../render/skinFace'
import { skinSurface } from '../render/skinSurface'

export type { Blending, SkinnedAnim } from './skinnedTypes'

const log = createLogger('skinned')

/** Seconds of averaging that take the tremor out of a file's clips: standing still (slow), and the rest. */
const STEADY_IDLE = 0.45
const STEADY = 0.045
/** Something worn tilts as if its weight hung this far under it (the file's units). */
const WEAR_REACH = 0.25
/** Where the eyes are, more or less, in a file that doesn't say (its units). */
const EYE_LEVEL = 1.4
/** What the bone the head turns on is called: in the game's own files, and in Mixamo's. */
const HEADS = ['spine005', 'mixamorigHead', 'Head']

/** One character from one of its files. */
const keyOf = (id: string, file?: string): string => (file ? `${id}|${file}` : id)

/**
 * Skinned characters from glTF files: loaded once, cloned per entity (own skeleton, face and materials, shared
 * geometry, pictures and clips), the clips' root motion pinned (the entity moves, not the animation).
 * The file loads asynchronously; the view is an empty group until it is ready.
 */
export class SkinnedLibrary {
  private templates = new Map<string, Promise<Template | null>>()
  /** By file. */
  private motions = new Map<string, Promise<Motion | null>>()
  /** Those that have come, and who is drawn from them now; `idle`: for how long nobody has been (seconds). */
  private loaded = new Map<string, Template>()
  private crowds = new Map<string, { anims: Set<Anim>; idle: number }>()
  /** A character nobody is drawn from for so long (seconds) is let go of; 0: never. */
  keep = 0
  private since = 0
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
    private loads = new Loads(),
    private shown = new Pictures(loads),
  ) {}

  clear(): void {
    this.epoch++
    for (const key of [...this.loaded.keys()]) this.free(key)
    this.crowds.clear()
    this.templates.clear()
    this.motions.clear()
  }

  private free(key: string): void {
    const t = this.loaded.get(key)
    if (!t) return
    this.loaded.delete(key)
    this.templates.delete(key)
    this.shown.drop(t.pictures)
    disposeTemplate(t)
  }

  /** A picture of the game was drawn, `dt` seconds after the last one: those nobody needs any more go, now and then. */
  drawn(dt: number): void {
    this.since += dt
    if (this.since < 1) return
    for (const [key, crowd] of this.crowds) {
      for (const anim of crowd.anims) if (anim.disposed) crowd.anims.delete(anim)
      crowd.idle = crowd.anims.size ? 0 : crowd.idle + this.since
      if (!this.keep || crowd.idle < this.keep) continue
      this.crowds.delete(key)
      this.free(key)
    }
    this.since = 0
  }

  dispose(): void {
    this.closed = true
    this.clear()
  }

  /** Does this id name a skinned model? */
  has(id: string): boolean {
    return !!this.models.get(id)?.skinned
  }

  /** Done when everyone asked for so far has come (or failed to). */
  async settled(): Promise<void> {
    await Promise.all(this.templates.values())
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

  /** The room it takes as it stands (`skinned.wide`), without waiting for its file; null: no such character. */
  wide(id: string): Readonly<{ side: number; front: number }> | null {
    return this.models.get(id)?.skinned?.wide ?? null
  }

  /** Put the character into its view once its file is there. */
  private fill(id: string, group: Group, anim: Anim, part?: (slot: string) => Object3D | undefined): void {
    const lighter = this.light ? this.models.get(id)?.skinned?.light : undefined
    const epoch = this.epoch
    const key = keyOf(id, lighter)
    const crowd = this.crowds.get(key) ?? { anims: new Set(), idle: 0 }
    crowd.anims.add(anim)
    this.crowds.set(key, crowd)
    void this.template(id, lighter).then((t) => {
      if (anim.disposed || this.closed) return
      // the models were dropped while it loaded (mods, content): ask again, or a view nobody rebuilds stays empty
      if (epoch !== this.epoch) return this.fill(id, group, anim, part)
      if (!t) return
      const body = cloneSkinned(t.scene)
      const fur = new SkinFur(this.fur)
      const eyes: EyeSlot = {
        root: group,
        height: t.scale * (t.eyeLevel - t.sole),
        pose: restingEyes(),
        get gaze() {
          return anim.gazeTarget
        },
      }
      const face = t.face?.()
      const own: Material[] = []
      const headBone = t.neck && body.getObjectByName(t.neck.bone)
      const mine = (m: Material): Material => {
        m.userData.own = true
        own.push(m)
        return m
      }
      const furry: Array<[SkinnedMesh, Coat]> = []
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
          if (isSkinned(o as Mesh) && headBone && face) face.uniforms.uHeadBone.value = Math.max(0, (o as SkinnedMesh).skeleton.bones.indexOf(headBone as Bone))
          const coat = face && t.coats?.get((o as Mesh).material)
          if (coat) {
            ;(o as Mesh).material = mine(coat.make(face))
            o.onBeforeRender = () => face.pose(eyes.pose)
            if (coat.fur) furry.push([o as SkinnedMesh, coat])
          }
          o.receiveShadow = true
          // the skeleton moves the mesh past its bind-pose bounds: never culled by those
          o.frustumCulled = false
        }
      })
      // (after the walk above: the layers are no bodies)
      for (const [skin, coat] of furry) {
        const layers = furLayers()
        fur.add(skin, coat.fur!, mine(coat.make(face!, layers)), layers)
      }
      group.userData.skinFur = fur
      if (headBone && face) {
        const { at } = t.neck!
        const cut = face.uniforms.uNeck.value.set(at.x, at.y, at.z, 0)
        group.userData.head = { bone: headBone, eyes: t.scale * (t.eyeLevel - at.y), show: (on) => (cut.w = on ? 0 : 1) } satisfies OwnHead
      }
      if (face) this.eyes.add(eyes)
      addHandSocket(body, t)
      group.add(body)
      anim.bind(body, t, worn, own)
    })
  }

  /** The character `id`, from the file of model `file` (its lighter one) or its own. */
  private template(id: string, file?: string): Promise<Template | null> {
    const key = keyOf(id, file)
    let p = this.templates.get(key)
    if (!p) {
      const epoch = this.epoch
      p = this.loads.track(this.load(id, file)).then((t) => {
        if (t && epoch !== this.epoch) {
          // (the content was read again meanwhile: this one is nobody's to free later. Whoever still wants the
          // character has asked again by now, and gets that one; nothing more is read for a view that is gone)
          disposeTemplate(t)
          return this.templates.get(key) ?? null
        }
        if (t) {
          this.loaded.set(key, t)
          // (whoever wanted it may have gone meanwhile: it is let go of in its turn all the same)
          if (!this.crowds.has(key)) this.crowds.set(key, { anims: new Set(), idle: 0 })
          this.shown.add(t.pictures)
        }
        return t
      })
      this.templates.set(key, p)
    }
    return p
  }

  /** The clips in the file of `id` (its lighter one: `file`) and in its file of walks, steadied and with the root pinned. */
  private motion(id: string, file?: string): Promise<Motion | null> {
    const key = file ?? id
    let p = this.motions.get(key)
    if (!p) this.motions.set(key, (p = this.loadMotion(id, key)))
    return p
  }

  private async loadMotion(id: string, file: string): Promise<Motion | null> {
    const k = this.models.get(id)?.skinned
    const url = this.models.get(file)?.url
    if (!k || !url) return null
    const { scene, animations } = await readGltf(url, 'motion')
    const root = rootBone(scene)
    const clips = new Map<string, AnimationClip>()
    const loops = [k.clips.idle ?? 'idle', k.clips.walk ?? 'walk', k.clips.run ?? 'run']
    const take = (clip: AnimationClip, spread: number, loops: boolean) => {
      for (const track of clip.tracks) {
        if (root && track.name === `${root.name}.position`) pinRootMotion(track.values)
        if (track.name.endsWith('.quaternion')) track.values = steadyTurns(track.times, track.values, spread, loops)
      }
      clips.set(clip.name, clip)
    }
    for (const clip of animations) take(clip, clip.name === loops[0] ? STEADY_IDLE : STEADY, loops.includes(clip.name))
    if (k.walks) {
      const more = this.models.get(k.walks)?.url
      if (!more) throw new Error(`no walks "${k.walks}"`)
      for (const clip of (await readGltf(more, 'motion')).animations) {
        take(clip, STEADY, true)
        loops.push(clip.name)
      }
    }
    for (const name of loops.slice(1))
      for (const track of clips.get(name)?.tracks ?? []) if (THIGH.test(track.name)) track.values = stretchTurns(track.values, k.stride)
    return { root, clips }
  }

  private async load(id: string, file?: string): Promise<Template | null> {
    const def = this.models.get(id)
    try {
      const url = file ? this.models.get(file)?.url : def?.url
      if (!def?.skinned || !url) throw new Error(`needs \`skinned\` and a .glb \`url\`${file ? ` (of "${file}")` : ''}`)
      // (its clips are read by themselves: whoever borrows them needs no body)
      const gltf = await readGltf(url, 'body')
      const { scene } = gltf
      const pictures = await PictureSet.of(gltf.parser, url)
      scene.updateMatrixWorld(true)
      const bounds = new Box3().setFromObject(scene)
      const size = bounds.getSize(new Vector3())
      const root = rootBone(scene)
      const k = def.skinned
      const coats: NonNullable<Template['coats']> = new Map()
      const plain = createSkinFace(k)
      scene.traverse((o) => {
        const m = o as Mesh
        if (!m.isMesh) return
        const src = m.material as MeshStandardMaterial
        setKinds(m.geometry, src.map, k.surfaces, this.light)
        const coat: Coat = { make: (face, fur) => skinSurface(this.uniforms, src, face, fur), fur: null }
        // (this one keeps the pictures for all of them, and frees them with the template)
        m.material = coat.make(plain)
        coats.set(m.material, coat)
        src.dispose()
      })
      const lender = k.clipsFrom ? this.models.get(k.clipsFrom)?.skinned : undefined
      const from = await this.motion(k.clipsFrom ?? id, k.clipsFrom && file ? lender?.light : file)
      if (!from) throw new Error(`no clips of "${k.clipsFrom ?? id}"`)
      const clips = k.clipsFrom ? borrowClips(from, root) : new Map(from.clips)
      let roles = k.clips
      if (k.clipsFrom) {
        const own = Object.entries(roles).filter(([role, clip]) => clips.has(clip) || void log.warn(`model "${id}": no clip "${clip}" for "${role}"`))
        roles = { ...lender?.clips, ...Object.fromEntries(own) }
      }
      const moves = k.moves ?? lender?.moves ?? {}
      const hits: Record<string, number> = {}
      const holding = k.hold ?? lender?.hold ?? {}
      const grabbing = k.grab ?? lender?.grab ?? {}
      const idle = clips.get(roles.idle ?? 'idle')
      const scale = k.height / Math.max(0.01, size.y)
      const palms = palmsOf(scene, scale)
      const neck = HEADS.map((name) => scene.getObjectByName(name)).find((o) => o)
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
        const s = measureSteps(scene, clips.get(roles[role] ?? role), soles, bounds.min.y, role)
        return { ...s, stride: s.stride * scale }
      }
      const walk = clips.get(roles.walk ?? 'walk')
      const leg = ['shinL', 'footL'].reduce((sum, n) => sum + (scene.getObjectByName(n)?.position.length() ?? 0), 0)
      if (walk && k.clipsFrom) clips.set(walk.name, goodStride(scene, walk, soles, bounds.min.y, leg))
      const idleRise = steps('idle').rise
      const walkSteps = steps('walk')
      const runSteps = steps('run')
      // (last: the clips and moves above are for the bones of the file)
      const soft = addSoftBones(scene, k.soft ?? [])
      const fists = addFists(scene, scale)
      // (fur after them: it hangs on the same bones as the ears and the tail it grows on)
      if (!this.light)
        scene.traverse((o) => {
          const coat = coats.get((o as Mesh).material)
          if (coat) coat.fur = furGeometry((o as Mesh).geometry)
        })
      return {
        scene,
        pictures,
        face: () => createSkinFace(k),
        coats,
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
        eyeLevel: k.eyes ? (k.eyes.left[1] + k.eyes.right[1]) / 2 : bounds.min.y + EYE_LEVEL,
        neck: neck && { bone: neck.name, at: neck.getWorldPosition(new Vector3()) },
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
      this.loads.isLost(e, () => (this.templates.delete(keyOf(id, file)), this.motions.clear()))
      return null
    }
  }
}

/** A skinned mesh among a view's meshes? (silhouettes must follow its skeleton) */
export const isSkinned = (m: Mesh): m is SkinnedMesh => (m as SkinnedMesh).isSkinnedMesh === true
