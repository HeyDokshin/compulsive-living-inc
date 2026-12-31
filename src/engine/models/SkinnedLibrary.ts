import type { SceneUniforms } from '../render/SceneUniforms'
import {
  Box3,
  Group,
  Matrix4,
  Vector3,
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
import { BuildLimitsSchema, buildOf, faceAllows, limitsOf, sized, type BuildLimits, type BuildSpec, type FaceAllows } from './build'
import { clipsUnder } from './clipsUnder'
import type { ModelDef } from './defs'
import { freeStout, stout, type Stout } from './girth'
import { faceOn, type FaceDyes } from './faceOn'
import { readGltf } from './gltfFile'
import { Loads } from './loads'
import type { MarkDef } from './markDefs'
import { markKey, marksOn, type LaidMark, type MarkSpec } from './marks'
import { putHead } from './otherHead'
import { PictureSet, Pictures } from './pictures'
import { castAs } from '../render/depthKinds'
import { buildMove, movesArm, overlays, standing } from './moves'
import { HANG, addFists, addHandSocket, armStand, palmsOf, spreadArms, trayTurn } from './hands'
import { headroomOf } from './headroom'
import { trunkroomOf } from './trunkroom'
import { Anim } from './skinnedAnim'
import { Motions } from './skinnedMotions'
import { Shelf } from './skinnedShelf'
import { OWN_LAYS, borrowClips, disposeTemplate, goodStride, handTurn, measureSteps, solesOf, rootBone } from './skinnedTemplate'
import { LAYS, type Blending, type Coat, type EyeSlot, type Template } from './skinnedTypes'
import { dyedOf, channelsOf, dyeKey, dyeRules, dyeUnder, stretchedFirst, type Dye, type DyedPicture, type Dyer, type DyeRule } from './skinDye'
import { addSoftBones } from './softParts'
import { setKinds, setThin } from './skinKinds'
import { WAIST } from './upperMoves'
import { dress, fitsUnder, putOn } from './wearing'
import { furGeometry, furLayers, SkinFur, type FurNow } from './skinFur'
import { createSkinFace, type SkinFace } from '../render/skinFace'
import { skinSurface } from '../render/skinSurface'
import { gustWave, WIND_DIR } from '../render/wind'
import { wornThing } from '../render/wornThing'

export type { Blending, SkinnedAnim } from './skinnedTypes'

const log = createLogger('skinned')

/** Where the eyes are, more or less, in a file that doesn't say (its units). */
const EYE_LEVEL = 1.4
/** Seconds a dyed picture or a stouter shape stays with nobody wearing it: long enough to be put on again at once, not for all that was tried on. */
const DYED_KEEP = 2
/** What the bone the head turns on is called: in the game's own files, and in Mixamo's. */
const HEADS = ['spine005', 'mixamorigHead', 'Head']

const HERE = new Matrix4()

/** Pictures of a file as they are dyed, by the file's own. */
type Dyed = ReadonlyMap<Texture, DyedPicture>

/** What a view is made with: its dyes, and the things it wears by the slot of the model's `attachment`. */
export interface SkinnedLook extends BuildSpec {
  dye?: Dye
  /** What is drawn on its face, of the `marks` there are. */
  marks?: readonly MarkSpec[]
  part?: (slot: string) => Object3D | undefined
  /** The character whose head it has, if this body takes that one (`headsFor`); its own without, or when it takes no such head. */
  head?: string
}

/** …of a `model`, or of the options of `models.character`, without the things it wears. */
export const lookOf = (spec: Omit<SkinnedLook, 'dye' | 'part'> & Dye = {}): SkinnedLook => {
  const { head, scale, build, marks, face } = spec
  return { dye: spec, head, scale, build, marks, face }
}

/** A character's file and what it is dyed with, taken for one view; `dyeing`: done when its pictures are there, null if it has the file's own. */
interface Taken extends FaceDyes {
  coming: Promise<Template | null>
  dyeing: Promise<Dyed | null>
  /** Its shape, if it is as stout as nobody made it. */
  widening: Promise<Stout | null> | null
  giveBack(): void
}
/** What of a look changes the file it is taken of: `face`: the marks and the brows are on this one. */
interface Taking {
  dye?: Dye
  face?: SkinnedLook
  girth?: number
  /** Another's head comes on it. */
  cut?: boolean
}
type Skinned = NonNullable<ModelDef['skinned']>

/**
 * Skinned characters from glTF files: loaded once, cloned per entity (own skeleton, face and materials, shared
 * geometry, pictures and clips), the clips' root motion pinned (the entity moves, not the animation).
 * The file loads asynchronously; the view is an empty group until it is ready.
 */
export class SkinnedLibrary {
  /** By character, and `character|light` for its lighter look. */
  private readonly templates = new Shelf<Template>((t) => {
    this.shown.drop(t.pictures)
    disposeTemplate(t)
  })
  /** By character (and its lighter look) and what it is dyed with. */
  private readonly pictures = new Shelf<Dyed>((dyed) => dyed.forEach((p) => p.dispose()))
  /** By character (and its lighter look) and how stout it is. */
  private readonly shapes = new Shelf<Stout>(freeStout)
  /** How far one's own build and face go from the model's (`render.characters.build`). */
  limits: BuildLimits = BuildLimitsSchema.parse({})
  /** Dyes the pictures; without one everybody is as in the file. */
  dyer: Dyer | null = null
  private readonly motions: Motions
  /** Views left empty (`bare`) or without the head they should have by a file that could not be read, and how each asks for it again. */
  private readonly empty: Array<{ anim: Anim; bare: boolean; again: () => void }> = []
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
    private marks?: Pick<Registry<MarkDef>, 'get'>,
    private loads = new Loads(),
    private shown = new Pictures(loads),
  ) {
    this.motions = new Motions(models)
  }

  clear(): void {
    this.epoch++
    this.templates.clear()
    this.pictures.clear()
    this.shapes.clear()
    this.motions.clear()
  }

  dispose(): void {
    this.closed = true
    this.clear()
  }

  /** Once a frame: the files nobody has shown for long leave memory (whoever comes back has theirs read again). */
  tidy(dt: number): void {
    this.templates.tidy(dt, this.keep)
    this.pictures.tidy(dt, DYED_KEEP)
    this.shapes.tidy(dt, DYED_KEEP)
  }

  /** Done when everyone asked for so far has come (or could not). */
  async settled(): Promise<void> {
    await Promise.all([this.templates, this.pictures, this.shapes].map((shelf) => shelf.settled()))
  }

  /** What could not be read is asked for once more, by all who still wait for it (when: `keepAsking`). */
  askAgain(): void {
    this.loads.unread = 0
    const waiting = this.empty.splice(0).filter(({ anim }) => !anim.disposed)
    for (const { anim, bare } of waiting) if (bare) anim.letGo?.()
    for (const shelf of [this.templates, this.pictures, this.shapes]) shelf.forgetMissing()
    this.motions.forgetMissing()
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

  /** How far an entity's own build and face go from what this model has; null: no such character. */
  buildLimits(id: string): BuildLimits | null {
    const def = this.models.get(id)?.skinned
    return def ? limitsOf(def, this.limits) : null
  }

  /** What of its face an entity can have other than its model has it; null: no such character. */
  faceAllows(id: string): FaceAllows | null {
    const def = this.models.get(id)?.skinned
    return def ? faceAllows(def) : null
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

  /** The file of a character, its pictures as they are dyed and its shape: this view's until it gives them back. */
  private take(id: string, light: boolean, { dye, face, girth = 1, cut = false }: Taking): Taken {
    const key = nameOf(id, light)
    const def = this.models.get(id)!.skinned!
    // (one without channels is never dyed, whatever palette comes with it)
    const channels = dye ? dyedOf(def) : []
    const rules = channels.length ? dyeRules(def, dye!.palette, dye!.clothing) : []
    const marks = face ? marksOn(def, face, (mark) => this.marks?.get(mark), rules) : []
    const dyes = rules.length ? dyeKey(dye!.palette, dye!.clothing, channels) : ''
    const picture = rules.length || marks.length ? `${key}|${dyes}|${markKey(marks)}` : ''
    const file = this.templates.take(key, () => this.load(id, light), this.brief)
    const { coming } = file
    const dyed = picture ? this.pictures.take(picture, () => this.dyed(id, coming, def, rules, marks)) : null
    const shape = girth === 1 ? null : this.shapes.take(`${key}|${cut}|${girth}`, () => shaped(coming, girth, cut))
    return {
      def,
      channels,
      rules,
      palette: dye?.palette,
      coming,
      dyeing: dyed?.coming ?? coming.then(async (t) => (await t?.pictures.hold(), null)),
      widening: shape?.coming ?? null,
      giveBack: () => {
        this.templates.giveBack(file)
        if (shape) this.shapes.giveBack(shape)
        if (dyed) this.pictures.giveBack(dyed)
        else void coming.then((t) => t?.pictures.letGo())
      },
    }
  }

  /** Put the character into its view once its file is there. */
  private fill(id: string, group: Group, anim: Anim, look: SkinnedLook): void {
    if (!this.has(id)) return void log.error(`model "${id}": not a skinned one`)
    // (settled here for the whole of the load: the graphics may be turned while the file is on its way)
    const { light, epoch } = this
    const head = look.head && look.head !== id && this.headsFor(id).includes(look.head) ? look.head : undefined
    const build = buildOf(look, limitsOf(this.models.get(id)!.skinned!, this.limits))
    const { size, head: large, girth } = build
    const mine = this.take(
      id,
      light,
      head ? { dye: dyeUnder(this.models.get(head)!.skinned!, look.dye), girth, cut: true } : { dye: look.dye, face: look, girth },
    )
    const others = head ? this.take(head, light, { dye: look.dye, face: look }) : null
    anim.letGo = () => {
      mine.giveBack()
      others?.giveBack()
    }
    const parts = [mine.coming, mine.dyeing, others?.coming, others?.dyeing, mine.widening] as const
    void this.loads.track(Promise.all(parts)).then(([t, dyed, from, dyedToo, wide]) => {
      if (anim.disposed || this.closed) return
      // the models were dropped while it loaded (mods, content): ask again, or a view nobody rebuilds stays empty
      if (epoch !== this.epoch) return this.fill(id, group, anim, look)
      if (!t) return void this.empty.push({ anim, bare: true, again: () => this.fill(id, group, anim, look) })
      // (whose head could not be read has its own meanwhile, in no other's colours)
      if (others && !from) {
        anim.letGo?.()
        group.userData.lacksHead = true
        this.waitForHead(head!, light, group, anim)
        return this.fill(id, group, anim, { ...look, head: undefined })
      }
      const body = cloneSkinned(t.scene)
      const other = from ? putHead(body, t, from) : null
      const its = { t, taken: mine, dyed: !!dyed }
      const { face, under, eyes, neck } = faceOn(
        group,
        anim,
        its,
        other && { t: from!, taken: others!, dyed: !!dyedToo, place: other.place },
        look,
        build,
        this.limits,
      )
      const pictures = [dyed, dyedToo]
      const fur = new SkinFur(this.fur)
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
      const wear = (thing: Object3D) =>
        face &&
        dress(
          thing,
          () => anim.disposed,
          (m) => kept(wornThing(this.uniforms, m, face.uniforms.uWorn)),
        )
      const worn = putOn(body, fits, look.part, wear, wide, t.neck?.bone)
      body.scale.setScalar(t.scale * size)
      if (headBone) headBone.scale.setScalar(large)
      body.traverse((o) => {
        if ((o as Mesh).isMesh) {
          const mesh = o as SkinnedMesh
          const on = other && mesh !== other.skin ? under : face
          const wider = wide?.shapes.get(mesh.geometry)
          if (wider) mesh.geometry = wider.geometry
          o.castShadow = true
          if (isSkinned(mesh)) castAs(mesh, 'skinned')
          if (isSkinned(mesh) && headBone && on) on.uniforms.uHeadBone.value = Math.max(0, mesh.skeleton.bones.indexOf(headBone as Bone))
          const coat = on && (t.coats?.get(mesh.material) ?? from?.coats?.get(mesh.material))
          if (coat) {
            mesh.material = kept(coat.make(on))
            if (on === face) o.onBeforeRender = () => face.pose(eyes.pose)
            const grows = wider ? wider.fur : other ? other.fur.get(mesh) : coat.fur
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
      if (headBone) group.userData.head = neck(headBone)
      if (face) this.eyes.add(eyes)
      addHandSocket(body, t)
      group.add(body)
      const clips = other ? clipsUnder(t, head!, from!, other.place, large) : clipsUnder(t, id, t, HERE, large)
      anim.bind(body, sized({ ...t, clips, soft: other?.soft ?? t.soft }, build), worn, own)
    })
  }

  /** The head of `id` is asked for again in a while: once it can be read, `group` is made anew. */
  private waitForHead(id: string, light: boolean, group: Group, anim: Anim): void {
    const again = async () => {
      const file = this.templates.take(nameOf(id, light), () => this.load(id, light))
      const from = await this.loads.track(file.coming)
      this.templates.giveBack(file)
      if (anim.disposed || this.closed) return
      if (from) this.renew?.(group)
      else this.waitForHead(id, light, group, anim)
    }
    this.empty.push({ anim, bare: false, again: () => void again() })
  }

  /** The pictures of a character that is on its way, dyed; null: they stay as they are. */
  private async dyed(id: string, coming: Promise<Template | null>, def: Skinned, rules: readonly DyeRule[], marks: readonly LaidMark[]): Promise<Dyed | null> {
    const { dyer, epoch } = this
    if (!dyer) return null
    const out = new Map<Texture, DyedPicture>()
    const held = coming.then((t) => t?.pictures.hold())
    // (without a file there is nothing to dye: it is asked for again as soon as the file is)
    if (!(await coming)) throw new Error('no file')
    try {
      const [t] = await Promise.all([coming, dyer.ready(rules), held])
      // (the models were dropped meanwhile, and what is freed is not to be drawn from)
      if (!t || epoch !== this.epoch) return null
      t.scene.traverse((o) => {
        const { geometry, material } = o as Mesh
        const map = t.coats?.has(material) && (material as MeshStandardMaterial).map
        if (!map || out.has(map)) return
        const picture = dyer.dye(geometry, map, t.pictures.sizeOf(map), def, rules, marks)
        const forget = t.pictures.dyedFrom(map, picture.draw)
        out.set(map, { ...picture, dispose: () => (forget(), picture.dispose()) })
      })
      return out
    } catch (e) {
      for (const p of out.values()) p.dispose()
      log.error(`dyes of "${id}":`, e)
      return null
    } finally {
      void coming.then((t) => t?.pictures.letGo())
    }
  }

  /** The character `id`; `light`: its lighter look, from the lighter file if it has one. */
  private async load(id: string, light: boolean): Promise<Template | null> {
    const def = this.models.get(id)
    const file = light ? def?.skinned?.light : undefined
    try {
      const url = file ? this.models.get(file)?.url : def?.url
      if (!def?.skinned || !url) throw new Error(`needs \`skinned\` and a .glb \`url\`${file ? ` (of "${file}")` : ''}`)
      // (its clips are read by themselves: whoever borrows them needs no body)
      const { scene, parser } = await readGltf(url, 'body')
      const pictures = await PictureSet.of(parser, url)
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
      const from = await this.motions.of(k.clipsFrom ?? id, k.clipsFrom && file ? lender?.light : file)
      if (!from) throw new Error(`no clips of "${k.clipsFrom ?? id}"`)
      const clips = k.clipsFrom ? borrowClips(from, root) : new Map(from.clips)
      const moves = { ...lender?.moves, ...k.moves }
      let roles = k.clips
      if (k.clipsFrom) {
        const own = Object.entries(roles).filter(
          ([role, clip]) => clips.has(clip) || clip in moves || void log.warn(`model "${id}": no clip "${clip}" for "${role}"`),
        )
        roles = { ...lender?.clips, ...Object.fromEntries(own) }
      }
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
      const trunk = room && trunkroomOf(scene, pose, room, k.soft ?? [])
      const asked = new Set(Object.values(roles))
      const make = (name: string, to = room) => {
        const move = moves[name]!
        return buildMove(name, move, scene, root!, idle, { palms, room: to, trunk: move.tool ? null : trunk, pose })
      }
      for (const [name, move] of Object.entries(moves)) {
        if (move.variant && !asked.has(name)) continue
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
      this.shown.add(pictures)
      return {
        scene,
        pictures,
        face: (as = k) => createSkinFace(as),
        coats,
        clips,
        fitted: root && room ? { room, moves: Object.keys(moves).filter((name) => clips.has(name) && movesArm(moves[name]!)), make, under: new Map() } : null,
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
      let gone = false
      this.loads.missed(e, () => {
        gone = true
        this.motions.forgetMissing()
      })
      // (it could not be had now: nobody keeps it in mind)
      if (gone) throw e
      return null
    }
  }
}

/** A shape of the file that is on its way (without one there is none: it is asked for again as soon as the file is). */
async function shaped(coming: Promise<Template | null>, girth: number, cut: boolean): Promise<Stout | null> {
  const t = await coming
  if (!t) throw new Error('no file')
  return stout(t, girth, cut)
}

const nameOf = (id: string, light: boolean) => (light ? `${id}|light` : id)

/** A skinned mesh among a view's meshes? (silhouettes must follow its skeleton) */
export const isSkinned = (m: Mesh): m is SkinnedMesh => (m as SkinnedMesh).isSkinnedMesh === true
