import type { SceneUniforms } from '../render/SceneUniforms'
import {
  Box3,
  Group,
  Vector3,
  type AnimationClip,
  type Bone,
  type InstancedBufferGeometry,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
  type Texture,
} from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Registry } from '../registry/Registry'
import { createLogger } from '../util/log'
import type { ModelDef } from './defs'
import { readGltf } from './gltfFile'
import { clipsUnder } from './clipsUnder'
import { putHead } from './otherHead'
import { castAs } from '../render/depthKinds'
import { steadyTurns, stretchTurns } from './motion'
import { buildMove, movesArm, overlays, standing } from './moves'
import { HANG, addFists, addHandSocket, armStand, palmsOf, spreadArms, trayTurn } from './hands'
import { headroomOf } from './headroom'
import { pinRootMotion } from './rootMotion'
import { Anim } from './skinnedAnim'
import { Shelf } from './skinnedShelf'
import { OWN_LAYS, THIGH, borrowClips, disposeTemplate, goodStride, handTurn, measureSteps, solesOf, rootBone, type Motion } from './skinnedTemplate'
import { LAYS, type Blending, type Coat, type EyeSlot, type Template } from './skinnedTypes'
import {
  channelsOf,
  dyedFace,
  dyeKey,
  dyeRules,
  dyeUnder,
  stretchedFirst,
  type Dye,
  type DyeChannel,
  type DyedPicture,
  type Dyer,
  type DyeRule,
} from './skinDye'
import { addSoftBones } from './softParts'
import { fitsUnder, putOn } from './wearing'
import { setKinds, setThin } from './skinKinds'
import { WAIST } from './upperMoves'
import { furGeometry, furLayers, SkinFur, type FurNow } from './skinFur'
import type { OwnHead } from '../render/ownHead'
import { createSkinFace, restingEyes, type SkinFace } from '../render/skinFace'
import { skinSurface } from '../render/skinSurface'
import { gustWave, WIND_DIR } from '../render/wind'
import { wornThing } from '../render/wornThing'

export type { Blending, SkinnedAnim } from './skinnedTypes'

const log = createLogger('skinned')

/** Seconds of averaging that take the tremor out of a file's clips: standing still (slow), and the rest. */
const STEADY_IDLE = 0.45
const STEADY = 0.045
/** Where the eyes are, more or less, in a file that doesn't say (its units). */
const EYE_LEVEL = 1.4
/** Seconds a dyed picture stays with nobody wearing it: long enough to be put on again at once, not for all that was tried on. */
const DYED_KEEP = 2
/** Seconds until a file that could not be read is asked for again (each time it is said that it could not). */
const RETRY = 180
/** What the bone the head turns on is called: in the game's own files, and in Mixamo's. */
const HEADS = ['spine005', 'mixamorigHead', 'Head']

/** Pictures of a file as they are dyed, by the file's own. */
type Dyed = ReadonlyMap<Texture, DyedPicture>

/** What a view is made with: its dyes, and the things it wears by the slot of the model's `attachment`. */
export interface SkinnedLook {
  dye?: Dye
  /** So many times as tall as the model's own height (1). */
  size?: number
  /** So many lashes to an eye, for the model's own. */
  lashes?: number
  part?: (slot: string) => Object3D | undefined
  /** The character whose head it has, if this body takes that one (`headsFor`); its own without, or when it takes no such head. */
  head?: string
}

/** A character's file and what it is dyed with, taken for one view. */
interface Taken {
  def: Skinned
  channels: readonly DyeChannel[]
  rules: readonly DyeRule[]
  palette: Dye['palette']
  coming: Promise<Template | null>
  dyeing: Promise<Dyed | null> | null
  giveBack(): void
}
type Skinned = NonNullable<ModelDef['skinned']>

/**
 * Skinned characters from glTF files: loaded once, cloned per entity (own skeleton, face and materials, shared
 * geometry, pictures and clips), the clips' root motion pinned (the entity moves, not the animation).
 * The file loads asynchronously; the view is an empty group until it is ready.
 */
export class SkinnedLibrary {
  /** By character, and `character|light` for its lighter look. */
  private readonly templates = new Shelf<Template>(disposeTemplate)
  /** By character (and its lighter look) and what it is dyed with. */
  private readonly pictures = new Shelf<Dyed>((dyed) => dyed.forEach((p) => p.dispose()))
  /** Dyes the pictures; without one everybody is as in the file. */
  dyer: Dyer | null = null
  /** By file. They stay: they are small beside the bodies, and others borrow them. */
  private motions = new Map<string, Promise<Motion | null>>()
  /** Views left empty (`bare`) or without the head they should have by a file that could not be read, how each asks for it again, and the files of clips that could not be. */
  private readonly empty: Array<{ anim: Anim; bare: boolean; again: () => void }> = []
  private readonly mute = new Set<string>()
  private retryIn = RETRY
  private epoch = 0
  private closed = false
  private readonly eyes = new Set<{ root: Object3D } & EyeSlot>()
  /** Everyone's fur at this zoom. */
  readonly fur: FurNow = { layers: 0, grown: 0 }
  /** Makes a view anew where it stands: the head it should have can be read now (whoever draws the entities says how). */
  renew: ((view: Object3D) => void) | null = null
  /** Whoever is made now is made for a picture alone: their files need not stay. */
  brief = false
  /** Draw characters from their lighter files (low graphics). */
  light = false
  /** Seconds a character's file stays in memory with nobody showing it (0: for ever). */
  keep = 180
  /** Shared by every character. */
  readonly blending: Blending = {
    blend: 0.26,
    gait: 0.16,
    idleRate: 0.6,
    breath: 1.4,
    breathEvery: 4,
    lean: 5,
    glance: 12,
    sway: 1.6,
    manner: 1,
    soft: 1,
    lively: 1,
    windX: 0,
    windZ: 0,
    windTime: 0,
    windWave: gustWave(1, 0, 0),
  }

  constructor(
    private uniforms: SceneUniforms,
    private models: Registry<ModelDef>,
  ) {}

  clear(): void {
    this.epoch++
    this.templates.clear()
    this.pictures.clear()
    this.motions.clear()
    this.mute.clear()
  }

  dispose(): void {
    this.closed = true
    this.clear()
  }

  /** Once a frame: the files nobody has shown for long leave memory (whoever comes back has theirs read again). */
  tidy(dt: number): void {
    this.templates.tidy(dt, this.keep)
    this.pictures.tidy(dt, DYED_KEEP)
    if (!this.empty.length && !this.mute.size) this.retryIn = RETRY
    else if ((this.retryIn -= dt) <= 0) this.retry()
  }

  /** What could not be read (a phone short of memory) is asked for once more, by all who still wait for it. */
  private retry(): void {
    this.retryIn = RETRY
    const waiting = this.empty.splice(0).filter(({ anim }) => !anim.disposed)
    for (const { anim, bare } of waiting) if (bare) anim.letGo?.()
    for (const shelf of [this.templates, this.pictures]) shelf.forgetMissing()
    for (const key of this.mute) this.motions.delete(key)
    this.mute.clear()
    for (const { again } of waiting) again()
  }

  /** Once a frame: the island's wind where characters are now, times `much` (0: they are in a room). */
  blow(much: number): void {
    const { uWind, uGust, uTime } = this.uniforms.style
    const { blending } = this
    blending.windX = WIND_DIR[0] * uWind.value * much
    blending.windZ = WIND_DIR[1] * uWind.value * much
    blending.windTime = uTime.value
    blending.windWave = uGust.value
  }

  /** Everyone's eyes and mouth, for the plugin that plays them. */
  eachEyes(fn: (slot: EyeSlot) => void): void {
    for (const s of this.eyes) {
      if ((s.root.userData.skinned as Anim).disposed) this.eyes.delete(s)
      else fn(s)
    }
  }

  private has(id: string): boolean {
    return !!this.models.get(id)?.skinned
  }

  /** Whose heads this body takes so that no seam is seen: characters there are. */
  headsFor(id: string): string[] {
    return (this.models.get(id)?.skinned?.heads ?? []).filter((head) => this.has(head))
  }

  create(id: string, look: SkinnedLook = {}): Object3D {
    const group = new Group()
    group.name = id
    const anim = new Anim(this.blending)
    group.userData.skinned = anim
    group.userData.again = () => this.create(id, look)
    this.fill(id, group, anim, look)
    return group
  }

  /** The body that has come into the view `from` is `to`'s from now on, face and all: `to`, bared of its own, goes on where it stands. */
  adopt(from: Object3D, to: Object3D): void {
    to.add(...from.children)
    Object.assign(to.userData, from.userData)
    for (const s of this.eyes) {
      if (s.root === to) this.eyes.delete(s)
      else if (s.root === from) s.root = to
    }
  }

  /** The room it takes as it stands (`skinned.wide`), without waiting for its file; null: no such character. */
  wide(id: string): Readonly<{ side: number; front: number }> | null {
    return this.models.get(id)?.skinned?.wide ?? null
  }

  /** The file of a character, and its pictures as they are dyed: this view's until it gives them back. */
  private take(id: string, light: boolean, dye: Dye | undefined): Taken {
    const key = nameOf(id, light)
    const def = this.models.get(id)!.skinned!
    // (one without channels is never dyed, whatever palette comes with it)
    const channels = dye ? channelsOf(def) : []
    const rules = channels.length ? dyeRules(def, dye!.palette, dye!.clothing) : []
    const picture = rules.length ? `${key}|${dyeKey(dye!.palette, dye!.clothing, channels)}` : ''
    const coming = this.templates.take(key, () => this.load(id, light), this.brief)
    return {
      def,
      channels,
      rules,
      palette: dye?.palette,
      coming,
      dyeing: picture ? this.pictures.take(picture, () => this.dyed(id, coming, def, rules)) : null,
      giveBack: () => {
        this.templates.giveBack(key)
        if (picture) this.pictures.giveBack(picture)
      },
    }
  }

  /** Put the character into its view once its file is there. */
  private fill(id: string, group: Group, anim: Anim, look: SkinnedLook): void {
    if (!this.has(id)) return void log.error(`model "${id}": not a skinned one`)
    // (settled here for the whole of the load: the graphics may be turned while the file is on its way)
    const { light, epoch } = this
    const head = look.head && look.head !== id && this.headsFor(id).includes(look.head) ? look.head : undefined
    const mine = this.take(id, light, head ? dyeUnder(this.models.get(head)!.skinned!, look.dye) : look.dye)
    const others = head ? this.take(head, light, look.dye) : null
    const size = look.size ?? 1
    // (what was taken before the models were dropped went with them: the new file of that name has users of its own)
    anim.letGo = () => {
      if (epoch !== this.epoch) return
      mine.giveBack()
      others?.giveBack()
    }
    void Promise.all([mine.coming, mine.dyeing, others?.coming, others?.dyeing]).then(([t, dyed, from, dyedToo]) => {
      if (anim.disposed || this.closed) return
      // the models were dropped while it loaded (mods, content): ask again, or a view nobody rebuilds stays empty
      if (epoch !== this.epoch) return this.fill(id, group, anim, look)
      if (!t) return void this.empty.push({ anim, bare: true, again: () => this.fill(id, group, anim, look) })
      // (whose head could not be read has its own meanwhile, in no other's colours)
      if (others && !from) {
        anim.letGo?.()
        this.waitForHead(head!, light, group, anim)
        return this.fill(id, group, anim, { ...look, head: undefined })
      }
      const body = cloneSkinned(t.scene)
      const other = from ? putHead(body, t, from) : null
      // whose head it has: its own, or the other's
      const top = other ? { t: from!, of: others!, dyed: dyedToo } : { t, of: mine, dyed }
      const pictures = [dyed, dyedToo]
      const fur = new SkinFur(this.fur)
      const over = (y: number) => (other ? new Vector3(0, y, 0).applyMatrix4(other.place).y : y)
      const eyeLevel = over(top.t.eyeLevel)
      const eyes: { root: Object3D } & EyeSlot = {
        root: group,
        height: size * t.scale * (eyeLevel - t.sole),
        pose: restingEyes(),
        get gaze() {
          return anim.gazeTarget
        },
      }
      const faceOf = (whose: Template, { def, channels, rules, palette }: Taken, pics: Dyed | null | undefined) => {
        const as = channels.length ? dyedFace(def, pics ? rules : [], palette) : def
        return whose.face?.(as.eyes && look.lashes !== undefined ? { ...as, eyes: { ...as.eyes, lashes: look.lashes } } : as)
      }
      const face = faceOf(top.t, top.of, top.dyed)
      // (the body under another's head keeps its own: its light goes by it, and there is nothing on it to be drawn)
      const under = other ? faceOf(t, mine, dyed) : face
      if (face && under) under.uniforms.uWorn = face.uniforms.uWorn
      const own: Material[] = []
      const headBone = t.neck && body.getObjectByName(t.neck.bone)
      const kept = (m: Material): Material => {
        m.userData.own = true
        own.push(m)
        const { map } = m as MeshStandardMaterial
        if (map) for (const p of pictures) (m as MeshStandardMaterial).map = p?.get(map)?.texture ?? (m as MeshStandardMaterial).map
        return m
      }
      const furry: Array<[SkinnedMesh, Coat, SkinFace, InstancedBufferGeometry]> = []
      const { attachment = [] } = mine.def
      const fits = other ? fitsUnder(attachment, others!.def.attachment ?? [], t.neck?.bone, other.place) : attachment
      const worn = putOn(body, fits, look.part, (thing) => {
        if (face) this.dress(thing, anim, (m) => kept(wornThing(this.uniforms, m, face.uniforms.uWorn)))
      })
      body.scale.setScalar(t.scale * size)
      body.traverse((o) => {
        if ((o as Mesh).isMesh) {
          const mesh = o as SkinnedMesh
          const on = other && mesh !== other.skin ? under : face
          o.castShadow = true
          if (isSkinned(mesh)) castAs(mesh, 'skinned')
          if (isSkinned(mesh) && headBone && on) on.uniforms.uHeadBone.value = Math.max(0, mesh.skeleton.bones.indexOf(headBone as Bone))
          const coat = on && (t.coats?.get(mesh.material) ?? from?.coats?.get(mesh.material))
          if (coat) {
            mesh.material = kept(coat.make(on))
            if (on === face) o.onBeforeRender = () => face.pose(eyes.pose)
            const grows = other ? other.fur.get(mesh) : coat.fur
            if (grows) furry.push([mesh, coat, on, grows])
          }
          o.receiveShadow = true
          // the skeleton moves the mesh past its bind-pose bounds: never culled by those
          o.frustumCulled = false
        }
      })
      // (after the walk above: the layers are no bodies)
      for (const [skin, coat, on, grows] of furry) {
        const layers = furLayers()
        fur.add(skin, grows, kept(coat.make(on, layers)), layers)
      }
      group.userData.skinFur = fur
      group.userData.worn = face?.uniforms.uWorn.value
      if (headBone && face && under) {
        const necks = [
          [face, top.t.neck!.at],
          [under, t.neck!.at],
        ] as const
        const cuts = necks.map(([of, { x, y, z }]) => of.uniforms.uNeck.value.set(x, y, z, 0))
        const show = (on: boolean) => {
          for (const cut of cuts) cut.w = on ? 0 : 1
        }
        group.userData.head = { bone: headBone, eyes: size * t.scale * (eyeLevel - t.neck!.at.y), show } satisfies OwnHead
      }
      if (face) this.eyes.add(eyes)
      addHandSocket(body, t)
      group.add(body)
      anim.bind(body, sized(other ? { ...t, soft: other.soft, clips: clipsUnder(t, head!, from!, other.place) } : t, size), worn, own)
    })
  }

  /** The head of `id` is asked for again in a while: once it can be read, `group` is made anew. */
  private waitForHead(id: string, light: boolean, group: Group, anim: Anim): void {
    const again = async () => {
      const { epoch } = this
      const key = nameOf(id, light)
      const from = await this.templates.take(key, () => this.load(id, light))
      if (epoch === this.epoch) this.templates.giveBack(key)
      if (anim.disposed || this.closed) return
      if (from) this.renew?.(group)
      else this.waitForHead(id, light, group, anim)
    }
    this.empty.push({ anim, bare: false, again: () => void again() })
  }

  /** The pictures of a character that is on its way, dyed; null: they stay as they are. */
  private async dyed(id: string, coming: Promise<Template | null>, def: Skinned, rules: readonly DyeRule[]): Promise<Dyed | null> {
    const { dyer, epoch } = this
    if (!dyer) return null
    const out = new Map<Texture, DyedPicture>()
    try {
      const [t] = await Promise.all([coming, dyer.ready(rules)])
      // (the models were dropped meanwhile, and what is freed is not to be drawn from)
      if (!t || epoch !== this.epoch) return null
      t.scene.traverse((o) => {
        const { geometry, material } = o as Mesh
        const map = t.coats?.has(material) && (material as MeshStandardMaterial).map
        if (map && !out.has(map)) out.set(map, dyer.dye(geometry, map, def, rules))
      })
      return out
    } catch (e) {
      for (const p of out.values()) p.dispose()
      log.error(`dyes of "${id}":`, e)
      return null
    }
  }

  /** What is put on is in the weather with its wearer; its own model may come later than the body. */
  private dress(thing: Object3D, anim: Anim, own: (m: Material) => Material): void {
    const put = (o: Object3D) =>
      o.traverse((part) => {
        const mesh = part as Mesh
        if (mesh.isMesh && !anim.disposed) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material)
      })
    for (const o of thing.children) put(o)
    thing.addEventListener('childadded', ({ child }) => put(child))
  }

  /** The clips in the file of `id` (its lighter one: `file`) and in its file of walks, steadied and with the root pinned. */
  private motion(id: string, file?: string): Promise<Motion | null> {
    const key = file ?? id
    let p = this.motions.get(key)
    if (!p) {
      const coming = (p = this.loadMotion(id, key))
      this.motions.set(key, coming)
      // (one that could not be read is read again in a while, not by everyone who borrows from it)
      const missed = () => void (this.motions.get(key) === coming && this.mute.add(key))
      coming.then((motion) => motion ?? missed(), missed)
    }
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

  /** The character `id`; `light`: its lighter look, from the lighter file if it has one. */
  private async load(id: string, light: boolean): Promise<Template | null> {
    const def = this.models.get(id)
    const file = light ? def?.skinned?.light : undefined
    try {
      const url = file ? this.models.get(file)?.url : def?.url
      if (!def?.skinned || !url) throw new Error(`needs \`skinned\` and a .glb \`url\`${file ? ` (of "${file}")` : ''}`)
      // (its clips are read by themselves: whoever borrows them needs no body)
      const { scene } = await readGltf(url, 'body')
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
        setKinds(m.geometry, src.map, k.surfaces, light)
        setThin(m.geometry, k.soft ?? [])
        if (channelsOf(k).length) stretchedFirst(m.geometry)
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
      const moves = { ...lender?.moves, ...k.moves }
      const hits: Record<string, number> = {}
      const uppers = new Set<string>()
      const holding = k.hold ?? lender?.hold ?? {}
      const grabbing = k.grab ?? lender?.grab ?? {}
      const idle = clips.get(roles.idle ?? 'idle')
      const scale = k.height / Math.max(0.01, size.y)
      const palms = palmsOf(scene, scale)
      const neck = HEADS.map((name) => scene.getObjectByName(name)).find((o) => o)
      const room = neck ? headroomOf(scene, neck, k.soft ?? [], scale) : null
      const pose = standing(scene, idle)
      const make = (name: string, to = room) => buildMove(name, moves[name]!, scene, root!, idle, { palms, room: to, pose })
      for (const [name, move] of Object.entries(moves)) {
        if (root) clips.set(name, make(name))
        hits[name] = move.hit * move.seconds
        if (move.upper && scene.getObjectByName(WAIST)) uppers.add(name)
      }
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
      if (!light)
        scene.traverse((o) => {
          const coat = coats.get((o as Mesh).material)
          if (coat) coat.fur = furGeometry((o as Mesh).geometry)
        })
      return {
        scene,
        face: (as = k) => createSkinFace(as),
        coats,
        clips,
        fitted: root && room ? { room, moves: Object.keys(moves).filter((name) => movesArm(moves[name]!)), make, under: new Map() } : null,
        hits,
        uppers,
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
        collar: k.neck,
        neck: neck && { bone: neck.name, at: neck.getWorldPosition(new Vector3()) },
        soles,
        roles,
        walkPace: k.walkPace,
        runPace: k.runPace,
        idleRise,
        walkSteps,
        runSteps,
        gait: k.gait,
      }
    } catch (e) {
      log.error(`model "${id}":`, e)
      return null
    }
  }
}

const nameOf = (id: string, light: boolean) => (light ? `${id}|light` : id)

/** The same character so many times as tall: its steps are as much longer. */
const sized = (t: Template, size: number): Template =>
  size === 1 ? t : { ...t, walkSteps: { ...t.walkSteps, stride: t.walkSteps.stride * size }, runSteps: { ...t.runSteps, stride: t.runSteps.stride * size } }

/** A skinned mesh among a view's meshes? (silhouettes must follow its skeleton) */
export const isSkinned = (m: Mesh): m is SkinnedMesh => (m as SkinnedMesh).isSkinnedMesh === true

/** What an entity's model says of its own height and lashes. */
export const ownBuild = (spec: { scale?: number; face?: Record<string, unknown> }) => ({
  size: spec.scale,
  lashes: typeof spec.face?.lashes === 'number' ? spec.face.lashes : undefined,
})
