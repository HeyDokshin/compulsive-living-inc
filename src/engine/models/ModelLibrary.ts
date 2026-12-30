import type { SceneUniforms } from '../render/SceneUniforms'
import type { Finish } from '../items/finish'
import { Group, InstancedMesh, Mesh, type BufferGeometry, type Material, type Object3D, type Texture } from 'three'
import type { Registry } from '../registry/Registry'
import type { ModelSpec } from '../types'
import type { FabricTextures } from '../render/fabric'
import { weathered, disposeWeathered } from '../render/surfaceWeather'
import { TINY_NO_SHADOW_PARTS } from '../render/lod'
import type { ModelDef, RigDef } from './defs'
import type { ModelBuild } from './thingMesh'
import { addShutters } from './shutters'
import { defaultPivot, type VoxelModel } from './voxelModel'
import { voxelModelOf, withoutFiles } from './voxelModelOf'
import { createLogger } from '../util/log'
import { hashText } from '../util/hashText'
import { Loads } from './loads'
import { Pictures } from './pictures'
import { SkinnedLibrary } from './SkinnedLibrary'
import { furAt } from './skinFur'
import { leafShadow } from './leafMaterial'
import { aFewAtATime } from './fishMesh'
import { insectOnBones } from './insectMesh'
import { MeshLibrary, type MeshModel } from './MeshLibrary'
import { addStill, shadedMesh, sortedMesh, type StillThing } from './still'
import { paintKey } from './paintMaterial'
import { drawTogether, type TogetherThing } from './together'
import type { DrawingDef } from './drawings'
import { CutModels } from './CutModels'
import { FaceAtlas } from './FaceAtlas'
import { MadeModels, type MadePiece } from './MadeModels'
import { ModelFabrics } from './ModelFabrics'
import { aboutPivot, ModelGeometries } from './ModelGeometries'
import { ModelMaterials } from './ModelMaterials'
import { ModelSpots } from './modelSpots'
import { chimneysFor, lampsFor, leafKey, placeMatrices, resolveColors } from './modelGeometry'
import { PLUSH_LOOK, type CharacterLook, type Copy, type FaceSlot, type ModelLamp, type ModelSpot, type Pattern } from './modelTypes'
import { RoundParts } from './RoundParts'

export type { CharacterLook, FaceSlot, ModelLamp, ModelSpot } from './modelTypes'
export { surfaceFor } from './thingMesh'

const log = createLogger('models')

/**
 * Turns `models` / `rigs` registry entries into three.js objects.
 * Parsed models and geometries are cached; `.vox` files load asynchronously and appear when ready.
 */
export class ModelLibrary {
  private parsed = new Map<string, Promise<VoxelModel | null>>()
  private ready = new Map<string, VoxelModel | null>()
  microBevel = false
  surfaceDetail = false
  /** Round characters (`round` rigs): smooth parts, fur and drawn faces. Set from the engine config. */
  look: CharacterLook = { ...PLUSH_LOOK }
  /** How things are built from voxels (`render.models`). Set from the engine config. */
  build: ModelBuild = { style: 'auto', bevel: 0.45, maxBoxes: 36, merge: 70 }

  /** Still glTF things (`mesh` on a model). */
  readonly meshes: MeshLibrary
  private meshModels = new Map<string, MeshModel>()
  /** Skinned glTF characters (`skin` on a rig's model). */
  readonly skinned: SkinnedLibrary
  private readonly fabric = new ModelFabrics(this)
  private readonly geometries = new ModelGeometries(this, this.fabric, this.meshModels)
  private readonly round: RoundParts
  readonly materials: ModelMaterials
  /** The pictures on made things (`drawings`), all in one. */
  private readonly atlas: FaceAtlas
  private readonly made: MadeModels
  private readonly cut = new CutModels()
  /** What a plain thing is drawn with. */
  get material(): Material {
    return this.materials.plain
  }

  /** Fabric detail textures (set by the game once materials exist). */
  get fabrics(): FabricTextures | null {
    return this.fabric.textures
  }
  set fabrics(textures: FabricTextures | null) {
    this.fabric.textures = textures
  }

  constructor(
    /** What every material made here shares with the rest of the picture. */
    readonly uniforms: SceneUniforms,
    private models: Registry<ModelDef>,
    private rigs: Registry<RigDef>,
    private drawn?: Registry<DrawingDef>,
  ) {
    this.atlas = new FaceAtlas(drawn)
    this.materials = new ModelMaterials(uniforms, this.fabric, this.meshModels, this.atlas)
    this.made = new MadeModels(this, this.geometries, this.materials, this.atlas)
    this.round = new RoundParts(uniforms, this, this.geometries, this.fabric, this.materials.byLook)
    this.skinned = new SkinnedLibrary(uniforms, models, this.loads, this.pictures)
    this.meshes = new MeshLibrary(uniforms, models, this.pictures)
  }

  private built = ''
  /**
   * The models or rigs were registered again: forget what was built from them, unless they are what they were
   * (plugins reloading put the same content back). Clearing for nothing would rebuild every view, and what plugins
   * still hold of the freed pictures would go back to the graphics card with nobody left to free it.
   * `files` tells a new set of files apart: one may have changed behind the same address. False: nothing changed.
   */
  refresh(files: number): boolean {
    // (told by its number: the text itself is megabytes)
    const now = [files, ...[this.models, this.rigs, this.drawn].map((r) => hashText(JSON.stringify(r?.all() ?? [], withoutFiles)))].join('|')
    if (now === this.built) return false
    this.built = now
    this.clear()
    return true
  }

  /** Drop caches (content changed). Objects still showing an old geometry upload it again by themselves. */
  clear(): void {
    this.geometries.clear()
    this.round.clear()
    this.made.clear()
    this.cut.clear()
    this.atlas.clear()
    this.materials.clear()
    for (const mm of this.meshModels.values()) for (const own of [mm.geometry, mm.lod]) own?.dispose()
    for (const mm of this.meshModels.values()) disposeWeathered(mm.material)
    this.parsed.clear()
    this.ready.clear()
    this.skinned.clear()
    this.meshes.clear()
    this.meshModels.clear()
    for (const spots of [this.lamps, this.chimneys]) spots.clear()
  }

  dispose(): void {
    this.clear()
    this.materials.dispose()
    this.atlas.dispose()
    this.round.dispose()
    this.skinned.dispose()
    this.meshes.dispose()
    this.fabrics = null
  }

  /** Is this piece cut out of the model only once it turns? */
  cuts = (id: string, part: string): boolean => this.cut.has(this.defOf(id), part)

  /** A single voxel model, scaled to world units. Empty group first if it is still loading. `turned`: pieces of it that turn apart. */
  createVoxel(
    id: string,
    opts: {
      scale?: number
      palette?: Record<string, string>
      finish?: Finish
      pattern?: Pattern
      shadow?: boolean
      weather?: boolean
      far?: boolean
      turned?: readonly string[]
    } = {},
  ): Object3D {
    const group = new Group()
    group.name = id
    this.withModel(id, (model, def) => {
      // (its wings are sheets of their own there)
      if (def.winged) return void group.add(this.createRig(id, { scale: opts.scale ?? def.scale, shadow: opts.shadow, bones: false }))
      const s = opts.scale ?? def.scale
      const pivot = def.pivot ?? defaultPivot(model)
      const whole = def.made
        ? this.made.object(id, def, pivot, opts, opts.far)
        : this.mesh(id, model, pivot, opts.palette, def, opts.pattern, opts.finish, opts.far)
      if (!whole) return
      const o = opts.turned ? this.cut.apart(def, whole, opts.turned, this.materials.glow) : whole
      group.userData.dispose = o.userData.dispose
      o.scale.setScalar(s)
      o.traverse((part) => {
        if (!(part instanceof Mesh)) return
        if (opts.shadow === false) part.castShadow = false
        if (opts.weather && !part.userData.dry) part.material = weathered(this.uniforms, part.material as Material)
      })
      group.add(o)
    })
    return group
  }

  /**
   * Many copies of one voxel model standing still (props in a room, a row of pedestals): one instanced
   * draw per piece of the model, however many there are. Places are in world units; `dispose()` on the
   * returned object's userData frees the instance buffers (the model's geometry stays shared).
   */
  createInstanced(
    id: string,
    places: ReadonlyArray<{ x: number; y: number; z: number; rotY?: number; scale?: number }>,
    opts: { palette?: Record<string, string> } = {},
  ): Object3D {
    const group = new Group()
    group.name = id
    const meshes: InstancedMesh[] = []
    group.userData.dispose = () => {
      for (const m of meshes) {
        m.removeFromParent()
        m.dispose()
      }
      meshes.length = 0
    }
    if (!places.length) return group
    this.voxelGeometry(id, opts.palette, (geo, scale, _key, material) => {
      if (material.transparent) {
        for (const place of places) group.add(sortedMesh(geo, material, place, scale))
        return
      }
      const mesh = new InstancedMesh(geo, material, places.length)
      const m = mesh.instanceMatrix.array
      placeMatrices(m, places, scale)
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
      mesh.castShadow = !geo.userData.map
      mesh.receiveShadow = true
      meshes.push(mesh)
      group.add(mesh)
    })
    return group
  }

  /**
   * Different things standing still, drawn together: one draw per material, however many models (the things of
   * a `mesh` pack share one). Comes in when all of them are loaded. `dispose()` on the returned object's userData.
   * `material`: all of them in one draw with this (see `addStill`); `light`: by their light copies, where they have such.
   */
  createStill(things: readonly StillThing[], { material, light }: { material?: Material; light?: boolean } = {}): Object3D {
    const group = new Group()
    const merged: BufferGeometry[] = []
    let gone = false
    group.userData.dispose = () => {
      gone = true
      for (const g of merged) g.dispose()
      merged.length = 0
      group.clear()
    }
    const ids = [...new Set(things.map((t) => t.model))]
    void Promise.all(
      ids.map((id) => {
        const def = this.defOf(id)
        if (!def) log.warn(`unknown model "${id}"`)
        return def && this.load(id, def)
      }),
    ).then(async () => {
      if (light)
        await aFewAtATime(things, (t) => this.withModel(t.model, (model, def) => def.fish && this.geometries.fish(t.model, model, t.palette, def, true)))
      if (gone) return
      const of = (t: StillThing, cb: (geo: BufferGeometry, scale: number, material: Material) => void) =>
        this.withModel(t.model, (model, def) => {
          if (!light || !def.fish) return this.voxelGeometry(t.model, t.palette, (geo, scale, _key, own) => cb(geo, scale, own))
          const { geo } = this.geometries.fish(t.model, model, t.palette, def, true)
          cb(geo, def.scale, this.materials.of(t.model, def, geo))
        })
      addStill(group, things, merged, of, this.material, material)
    })
    return group
  }

  /** Rigs and models that are moved each by its own code, drawn together (see `drawTogether`), once all of them are loaded. */
  createTogether(things: readonly TogetherThing[]): Object3D {
    const group = new Group()
    let free: (() => void) | null = null
    let gone = false
    group.userData.dispose = () => {
      gone = true
      free?.()
      free = null
      group.clear()
    }
    void this.settled().then(() => {
      if (!gone) free = drawTogether(this.uniforms, group, things)
    })
    return group
  }

  /** A rig: one pivot group per part (named after the part) holding that part's mesh. */
  createRig(
    id: string,
    opts: {
      scale?: number
      palette?: Record<string, string>
      clothing?: ModelSpec['clothing']
      parts?: Record<string, string>
      face?: Record<string, string | number | boolean>
      shadow?: boolean
      /** An insect on its bones (default) or standing still. */
      bones?: boolean
    } = {},
  ): Object3D {
    const root = new Group()
    root.name = id
    // the drawn face's own style over the head's (read by whoever paints faces)
    if (opts.face) root.userData.faceStyle = opts.face
    const rig = this.rigs.get(id)
    if (!rig) {
      log.warn(`unknown rig "${id}"`)
      return root
    }
    const scale = opts.scale ?? rig.scale
    const round = rig.round && this.look.round ? rig.round : null
    root.userData.rig = id
    const inner = new Group() // voxel space → world units
    inner.scale.setScalar(scale)
    root.add(inner)
    const byName = new Map<string, Group>()
    for (const part of rig.parts) {
      const pivotGroup = new Group()
      pivotGroup.name = part.name
      pivotGroup.position.set(...part.at)
      if (part.turn) pivotGroup.rotation.set(...part.turn)
      byName.set(part.name, pivotGroup)
    }
    for (const part of rig.parts) {
      const g = byName.get(part.name)!
      const parent = part.parent ? byName.get(part.parent) : undefined
      if (parent) {
        const p = rig.parts.find((q) => q.name === part.parent)!
        g.position.set(part.at[0] - p.at[0], part.at[1] - p.at[1], part.at[2] - p.at[2])
        parent.add(g)
      } else inner.add(g)
      const modelId = opts.parts?.[part.name] ?? part.model
      if (part.hidden) g.visible = false
      if (!modelId || modelId === 'none' || (part.hidden && opts.bones === false)) continue
      this.withModel(modelId, (model, def) => {
        const castShadow = opts.shadow !== false && !TINY_NO_SHADOW_PARTS.has(part.name)
        if (round && !def.mesh) {
          // a part's own model can be rounder or crisper than the rig (a soft body under a round head)
          for (const o of this.round.part(modelId, model, part.pivot, opts.palette, def, def.round ?? round, castShadow)) {
            const f = opts.clothing?.[part.name]
            if (f && o instanceof Mesh) o.material = this.materials.finishes.get(o.material as Material, f)
            g.add(o)
            // A first frame may have cached an empty list while the part was loading.
            if (o.userData.fur) delete root.userData.furShells
          }
          return
        }
        if (def.made) {
          const look = { palette: opts.palette, finish: opts.clothing?.[part.name] }
          const o = this.made.object(modelId, def, part.pivot, look, false)
          for (const mesh of o.children) mesh.castShadow &&= castShadow
          g.add(o)
          return
        }
        const mesh = this.mesh(modelId, model, part.pivot, opts.palette, def, undefined, opts.clothing?.[part.name])
        if (mesh && def.insect && opts.bones !== false) {
          const walks = insectOnBones(mesh, def.insect, this.materials.insect())
          walks.castShadow = castShadow
          g.add(walks)
          root.userData.dispose = () => walks.skeleton.dispose()
        } else if (mesh) {
          // (a see-through wing throws no shade worth a program of its own)
          mesh.castShadow = castShadow && !(mesh.material as Material).transparent
          g.add(mesh)
        }
      })
    }
    return root
  }

  /** Every drawn face in the scene (rig heads with a `face`), for the plugin that paints them. */
  eachFace(fn: (slot: FaceSlot) => void): void {
    this.round.eachFace(fn)
  }

  /** Current global fur shell ceiling for the active camera zoom. */
  get currentFurShells(): number {
    return this.round.currentFurShells
  }

  /** Once a frame: how many fur shells to draw for this many screen pixels per voxel (see `RoundParts.updateFur`). */
  updateFur(pixelsPerVoxel: number): void {
    this.round.updateFur(pixelsPerVoxel)
    const l = this.look
    furAt(this.skinned.fur, pixelsPerVoxel, l.fur ? l.maxShells * l.skinShells : 0, l.skinFurFrom, l.skinFurFull)
  }

  private readonly expanded = new WeakMap<ModelDef, ModelDef>()
  needsDepthSort(id: string): boolean {
    const def = this.models.get(id)
    return !def?.mesh && def?.opticalFinish?.kind === 'glass'
  }
  /** A model's definition as it is drawn: with what it asks to be added (shutters). */
  private defOf(id: string): ModelDef | undefined {
    const def = this.models.get(id)
    if (!def?.shutters || !def.layers) return def
    let d = this.expanded.get(def)
    if (!d) {
      const s = def.shutters
      d = { ...def, layers: addShutters(def.layers, s), palette: { ...def.palette, [s.key]: def.palette[s.key] ?? s.color ?? '#ffffff' } }
      this.expanded.set(def, d)
    }
    return d
  }

  /** Parsed model + its definition (for icons, tools, previews). */
  async getModel(id: string, palette?: Record<string, string>): Promise<{ model: VoxelModel; def: ModelDef; colors: string[] } | null> {
    const def = this.defOf(id)
    if (!def) return null
    const model = this.ready.get(id) ?? (await this.load(id, def))
    if (def.winged) await this.preload(this.rigs.get(id)?.parts.flatMap((p) => p.model ?? []) ?? [])
    return model ? { model, def, colors: resolveColors(model, def, palette) } : null
  }

  /** Load these models now, so they show at once when something takes them on (unknown ids are skipped). */
  async preload(ids: readonly string[]): Promise<void> {
    await Promise.all(
      ids.map((id) => {
        const def = this.defOf(id)
        return def && this.load(id, def)
      }),
    )
  }

  /** Models and characters on their way: `pending` of them are still to come, `done` have (or failed to). */
  readonly loads = new Loads()
  readonly pictures = new Pictures(this.loads)

  /** Done when every model and character asked for so far has loaded (or failed to). */
  async settled(): Promise<void> {
    await Promise.all([...this.parsed.values(), this.skinned.settled()])
  }

  /** Its size and where it is drawn from, counted from its least corner (voxels). */
  async info(id: string): Promise<{ size: [number, number, number]; pivot: [number, number, number]; scale: number } | null> {
    const got = await this.getModel(id)
    if (!got) return null
    const [x, y, z] = got.def.pivot ?? defaultPivot(got.model)
    const [x0, y0, z0] = got.model.min ?? [0, 0, 0]
    return { size: got.model.size, pivot: [x - x0, y - y0, z - z0], scale: got.def.scale }
  }

  /** A still glTF thing's geometry (world units, standing on its middle) and picture, for a plugin that draws it its own way. */
  async meshParts(id: string, light = false): Promise<{ geometry: BufferGeometry; far: BufferGeometry | null; map: Texture | null } | null> {
    const got = await this.getModel(id)
    const own = this.meshModels.get(id)
    if (!got || !own) return null
    const pivot = got.def.pivot ?? defaultPivot(got.model)
    const s = got.def.scale
    const placed = (g: BufferGeometry) => aboutPivot(g, pivot, true).scale(s, s, s)
    return { geometry: placed((light && own.lod) || own.geometry), far: !light && own.lod ? placed(own.lod) : null, map: own.map }
  }

  private readonly lamps = new ModelSpots((d) => !!d.lights?.length, lampsFor)
  private readonly chimneys = new ModelSpots((d) => !!d.smoke?.length, chimneysFor)
  /** The lamps on a model (`lights` in its def), in blocks from where it stands; none while it loads. */
  lampsOf(id: string): readonly ModelLamp[] {
    return this.lamps.of(id, this.defOf(id), this.ready.get(id))
  }
  /** Where smoke leaves a model (`smoke` in its def: chimney tops), in blocks from where it stands; none while it loads. */
  chimneysOf(id: string): readonly ModelSpot[] {
    return this.chimneys.of(id, this.defOf(id), this.ready.get(id))
  }

  private withModel(id: string, cb: (model: VoxelModel, def: ModelDef) => void): void {
    const def = this.defOf(id)
    if (!def) {
      log.warn(`unknown model "${id}"`)
      return
    }
    const cached = this.ready.get(id)
    if (cached) return cb(cached, def)
    if (cached === null) return
    this.load(id, def).then((m) => {
      if (m) cb(m, def)
    })
  }

  private load(id: string, def: ModelDef): Promise<VoxelModel | null> {
    const known = this.parsed.get(id)
    if (known) return known
    const come: Promise<MeshModel | { voxels: VoxelModel }> = def.mesh ? this.meshes.load(def.mesh) : voxelModelOf(def).then((voxels) => ({ voxels }))
    const p: Promise<VoxelModel | null> = this.loads.track(come).then(
      (m) => {
        // (the library was cleared meanwhile: this one is of the old content, and whoever asked gets the new one)
        const now = this.parsed.get(id)
        if (now && now !== p) return now
        if ('geometry' in m) this.meshModels.set(id, m)
        // (a mesh has no voxels: only how big it is)
        const model = 'geometry' in m ? { size: m.size, voxels: new Uint8Array(0), colors: [''] } : m.voxels
        this.ready.set(id, model)
        return model
      },
      (e: unknown) => {
        log.error(`model "${id}":`, e)
        if (!this.loads.isLost(e, () => this.parsed.delete(id))) this.ready.set(id, null)
        return null
      },
    )
    this.parsed.set(id, p)
    return p
  }

  /** Geometry of a voxel model (voxel units), its scale and a key naming this exact look — for instancing. */
  voxelGeometry(
    id: string,
    palette: Record<string, string> | undefined,
    cb: (geo: BufferGeometry, scale: number, key: string, material: Material, lod?: Copy, shade?: Copy | null) => void,
    pattern?: Pattern,
    finish?: Finish,
  ): void {
    this.withModel(id, (model, def) => {
      if (def.winged)
        for (const { model: wing, pivot, at, hidden, turn } of this.rigs.get(id)?.parts ?? [])
          if (wing && wing !== id && !hidden)
            this.withModel(wing, (m, d) => {
              const { geo, key } = this.geometries.placed(this.geometries.of(wing, m, pivot, palette, d), at, turn)
              cb(geo, def.scale, key, this.materials.of(wing, d, geo))
            })
      const pivot = def.pivot ?? defaultPivot(model)
      if (def.made) return this.eachMade(id, def, pivot, { palette, pattern, finish }, (p, lod, shade) => cb(p.geo, def.scale, p.key, p.material, lod, shade))
      const { geo, key } = this.geometries.of(id, model, pivot, palette, def)
      if (!geo.index!.count) return
      const fullKey = key + (pattern ? JSON.stringify(pattern) : '') + (finish ? JSON.stringify(finish) : '')
      const lod = this.geometries.lod(id, model, pivot, palette, def, undefined, geo, fullKey)
      const look = leafKey(def, palette) + paintKey(def, palette)
      if (look && lod) lod.key += look
      cb(geo, def.scale, fullKey + look, this.materials.finishes.get(this.materials.of(id, def, geo, pattern, palette), finish), lod)
    })
  }

  /** The draws of a made thing as it stands, each with its coarse copy; the first casts the shadow of all of it, the others none. */
  private eachMade(
    id: string,
    def: ModelDef,
    pivot: [number, number, number],
    look: Parameters<MadeModels['pieces']>[3],
    cb: (piece: MadePiece, lod: Copy | undefined, shade: Copy | null) => void,
  ): void {
    const pieces = this.made.pieces(id, def, pivot, look)
    const far = this.made.far(id, def, pivot, look, pieces)
    let shade = this.made.shade(far?.values() ?? pieces)
    for (const p of pieces) {
      cb(p, far?.get(p.finish), shade)
      shade = null
    }
  }

  /** Every part of a rig standing still: geometry, scale, key and where it goes (world units) — for instancing. */
  rigGeometry(
    id: string,
    opts: { scale?: number; palette?: Record<string, string>; clothing?: ModelSpec['clothing']; parts?: Record<string, string> },
    cb: (
      geo: BufferGeometry,
      scale: number,
      key: string,
      at: [number, number, number],
      material: Material,
      part: { root: string; pivot: [number, number, number]; hangs: boolean },
      lod?: Copy,
      shade?: Copy | null,
    ) => void,
  ): void {
    const rig = this.rigs.get(id)
    if (!rig) return void log.warn(`unknown rig "${id}"`)
    const scale = opts.scale ?? rig.scale
    for (const part of rig.parts) {
      // the top part it hangs from: leaning that one moves this one too
      let root = part
      while (root.parent) root = rig.parts.find((q) => q.name === root.parent) ?? { ...root, parent: undefined }
      const where = { root: root.name, hangs: root !== part, pivot: [root.at[0] * scale, root.at[1] * scale, root.at[2] * scale] as [number, number, number] }
      const modelId = opts.parts?.[part.name] ?? part.model
      if (!modelId || modelId === 'none') continue
      this.withModel(modelId, (model, def) => {
        const at: [number, number, number] = [part.at[0] * scale, part.at[1] * scale, part.at[2] * scale]
        const f = opts.clothing?.[part.name]
        if (def.made) {
          const look = { palette: opts.palette, finish: f }
          return this.eachMade(modelId, def, part.pivot, look, (p, lod, shade) => cb(p.geo, scale, p.key, at, p.material, where, lod, shade))
        }
        const { geo, key } = this.geometries.of(modelId, model, part.pivot, opts.palette, def, rig.round)
        if (!geo.index!.count) return
        const lod = this.geometries.lod(modelId, model, part.pivot, opts.palette, def, rig.round, geo, key)
        const look = leafKey(def, opts.palette) + paintKey(def, opts.palette) + (f ? JSON.stringify(f) : '')
        if (look && lod) lod.key += look
        const material = this.materials.finishes.get(this.materials.of(modelId, def, geo, undefined, opts.palette), f)
        cb(geo, scale, key + look, at, material, where, lod)
      })
    }
  }

  /** Null for empty models (a tree's missing fruit): nothing to draw. */
  private mesh(
    id: string,
    model: VoxelModel,
    pivot: [number, number, number],
    palette: Record<string, string> | undefined,
    def: ModelDef,
    pattern?: Pattern,
    finish?: Finish,
    far = false,
  ): Mesh | null {
    const { geo } = far && def.fish ? this.geometries.fish(id, model, palette, def, true) : this.geometries.of(id, model, pivot, palette, def)
    if (!geo.index!.count) return null
    const material = this.materials.of(id, def, geo, pattern, palette)
    return shadedMesh(geo, this.materials.finishes.get(material, finish), leafShadow(material))
  }
}
