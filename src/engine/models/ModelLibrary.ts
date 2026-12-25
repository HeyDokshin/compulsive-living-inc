import type { SceneUniforms } from '../render/SceneUniforms'
import { FinishMaterials } from './finishMaterial'
import type { Finish } from '../items/finish'
import { Group, InstancedMesh, Mesh, MeshLambertMaterial, type BufferGeometry, type Material, type Object3D, type Texture } from 'three'
import type { Registry } from '../registry/Registry'
import { createCharacterMaterial } from '../render/characterMaterial'
import { opticalMaterial } from '../render/opticalFinish'
import type { ModelSpec } from '../types'
import type { FabricTextures } from '../render/fabric'
import { stylize } from '../render/style'
import { withHardSurface } from '../render/hardSurface'
import { withGlow } from '../render/glow'
import { weathered, disposeWeathered } from '../render/surfaceWeather'
import { TINY_NO_SHADOW_PARTS } from '../render/lod'
import type { ModelDef, RigDef } from './defs'
import type { ModelBuild } from './thingMesh'
import { sdfToVoxelModel } from './sdfBody'
import { addShutters } from './shutters'
import { defaultPivot, parseLayers, parseVox, type VoxelModel } from './voxelModel'
import { createLogger } from '../util/log'
import { SkinnedLibrary } from './SkinnedLibrary'
import { furAt } from './skinFur'
import { leafMaterial, leafShadow } from './leafMaterial'
import { insectModel, insectOnBones } from './insectMesh'
import { MeshLibrary, type MeshModel } from './MeshLibrary'
import { addStill, sortedMesh, type StillThing } from './still'
import { paintKey, paintMaterial } from './paintMaterial'
import { createPlantMaterial } from './plantMaterial'
import { ModelFabrics } from './ModelFabrics'
import { ModelGeometries } from './ModelGeometries'
import { ModelSpots } from './modelSpots'
import { chimneysFor, lampsFor, leafColors, leafKey, placeMatrices, resolveColors } from './modelGeometry'
import { PLUSH_LOOK, type CharacterLook, type FaceSlot, type ModelLamp, type ModelSpot, type Pattern } from './modelTypes'
import { RoundParts } from './RoundParts'
import { wingMaterial } from './wing'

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
  private readonly crisp: Material
  readonly material: Material
  /** The same, for models with parts that light up at dusk (`glow`). */
  private glowMaterial: Material
  /** Round characters (`round` rigs): smooth parts, fur and drawn faces. Set from the engine config. */
  look: CharacterLook = { ...PLUSH_LOOK }
  /** How things are built from voxels (`render.models`). Set from the engine config. */
  build: ModelBuild = { style: 'auto', bevel: 0.45, maxBoxes: 36, merge: 70 }
  private finishes = new FinishMaterials()
  private fabricMaterials = new Map<string, Material>()

  /** Still glTF things (`mesh` on a model). */
  private meshes: MeshLibrary
  private meshModels = new Map<string, MeshModel>()
  /** Skinned glTF characters (`skin` on a rig's model). */
  readonly skinned: SkinnedLibrary
  private readonly fabric = new ModelFabrics(this)
  private readonly geometries = new ModelGeometries(this, this.fabric, this.meshModels)
  private readonly round: RoundParts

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
  ) {
    this.crisp = stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, userData: { microBevel: true, shared: true } }))
    // (lent to every model: `shared`, so a plugin's object being released leaves them)
    this.material = stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, userData: { shared: true } }))
    this.glowMaterial = withGlow(uniforms, stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, userData: { shared: true } })))
    this.round = new RoundParts(uniforms, this, this.geometries, this.fabric, this.fabricMaterials)
    this.skinned = new SkinnedLibrary(uniforms, models)
    this.meshes = new MeshLibrary(uniforms, models)
  }

  /** Drop caches (content changed). Objects still showing an old geometry upload it again by themselves. */
  private built = ''
  /**
   * The models or rigs were registered again: forget what was built from them, unless they are what they were
   * (plugins reloading put the same content back). Clearing for nothing would rebuild every view, and what plugins
   * still hold of the freed pictures would go back to the graphics card with nobody left to free it.
   * `files` tells a new set of files apart: one may have changed behind the same address. False: nothing changed.
   */
  refresh(files: number): boolean {
    const now = `${files}|${JSON.stringify(this.models.all())}|${JSON.stringify(this.rigs.all())}`
    if (now === this.built) return false
    this.built = now
    this.clear()
    return true
  }

  clear(): void {
    this.geometries.clear()
    this.round.clear()
    for (const m of this.fabricMaterials.values()) {
      disposeWeathered(m)
      m.dispose()
    }
    this.fabricMaterials.clear()
    this.finishes.clear()
    for (const mm of this.meshModels.values()) {
      disposeWeathered(mm.material)
      mm.geometry.dispose()
      mm.lod?.dispose()
    }
    this.parsed.clear()
    this.ready.clear()
    this.skinned.clear()
    this.meshes.clear()
    this.meshModels.clear()
    for (const spots of [this.lamps, this.chimneys]) spots.clear()
  }

  dispose(): void {
    this.clear()
    disposeWeathered(this.material)
    this.material.dispose()
    disposeWeathered(this.crisp)
    this.crisp.dispose()
    disposeWeathered(this.glowMaterial)
    this.glowMaterial.dispose()
    this.round.dispose()
    this.skinned.dispose()
    this.meshes.dispose()
    this.fabrics = null
  }

  /** A single voxel model, scaled to world units. Empty group first if it is still loading. */
  createVoxel(
    id: string,
    opts: { scale?: number; palette?: Record<string, string>; finish?: Finish; pattern?: Pattern; shadow?: boolean; weather?: boolean } = {},
  ): Object3D {
    const group = new Group()
    group.name = id
    this.withModel(id, (model, def) => {
      // (its wings are sheets of their own there)
      if (def.winged) return void group.add(this.createRig(id, { scale: opts.scale ?? def.scale, shadow: opts.shadow, bones: false }))
      const mesh = this.mesh(id, model, def.pivot ?? defaultPivot(model), opts.palette, def, opts.pattern, opts.finish)
      if (!mesh) return
      const s = opts.scale ?? def.scale
      mesh.scale.setScalar(s)
      if (opts.shadow === false) mesh.castShadow = false
      if (opts.weather) mesh.material = weathered(this.uniforms, mesh.material as Material)
      group.add(mesh)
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
   */
  createStill(things: readonly StillThing[]): Object3D {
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
    ).then(() => {
      if (gone) return
      addStill(group, things, merged, (t, cb) => this.voxelGeometry(t.model, t.palette, (geo, scale, _key, material) => cb(geo, scale, material)))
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
            if (f && o instanceof Mesh) o.material = this.finishes.get(o.material, f)
            g.add(o)
            // A first frame may have cached an empty list while the part was loading.
            if (o.userData.fur) delete root.userData.furShells
          }
          return
        }
        const mesh = this.mesh(modelId, model, part.pivot, opts.palette, def, undefined, opts.clothing?.[part.name])
        if (mesh && def.insect && opts.bones !== false) {
          const walks = insectOnBones(mesh, def.insect, this.insectMaterial())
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

  /** Done when every model asked for so far has loaded (or failed to). */
  async settled(): Promise<void> {
    await Promise.all(this.parsed.values())
  }

  /** A still glTF thing's geometry (world units, standing on its middle) and picture, for a plugin that draws it its own way. */
  async meshParts(id: string, light = false): Promise<{ geometry: BufferGeometry; far: BufferGeometry | null; map: Texture | null } | null> {
    const got = await this.getModel(id)
    const own = this.meshModels.get(id)
    if (!got || !own) return null
    const [x, y, z] = got.def.pivot ?? defaultPivot(got.model)
    const s = got.def.scale
    const placed = (g: BufferGeometry) => g.clone().translate(-x, -y, -z).scale(s, s, s)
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
    let p = this.parsed.get(id)
    if (!p) {
      p = (async () => {
        try {
          if (def.mesh) {
            const m = await this.meshes.load(def.mesh)
            this.meshModels.set(id, m)
            // no voxels: only how big it is
            return { size: m.size, voxels: new Uint8Array(0), colors: [''] }
          }
          if (def.insect) return insectModel(def.insect, def.palette)
          if (def.layers) return parseLayers(def.layers, def.palette)
          if (def.sdf) return sdfToVoxelModel(def.sdf, def.palette)
          if (def.url) return parseVox(await (await fetch(def.url)).arrayBuffer())
          throw new Error('needs `layers`, `insect`, `sdf`, `mesh` or `url`')
        } catch (e) {
          log.error(`model "${id}":`, e)
          return null
        }
      })().then((m) => {
        this.ready.set(id, m)
        return m
      })
      this.parsed.set(id, p)
    }
    return p
  }

  /** Geometry of a voxel model (voxel units), its scale and a key naming this exact look — for instancing. */
  voxelGeometry(
    id: string,
    palette: Record<string, string> | undefined,
    cb: (geo: BufferGeometry, scale: number, key: string, material: Material, lod?: { geo: BufferGeometry; key: string }) => void,
    pattern?: Pattern,
    finish?: Finish,
  ): void {
    this.withModel(id, (model, def) => {
      if (def.winged)
        for (const { model: wing, pivot, at, hidden, turn } of this.rigs.get(id)?.parts ?? [])
          if (wing && wing !== id && !hidden)
            this.withModel(wing, (m, d) => {
              const { geo, key } = this.geometries.placed(this.geometries.of(wing, m, pivot, palette, d), at, turn)
              cb(geo, def.scale, key, this.materialOf(wing, d, geo))
            })
      const pivot = def.pivot ?? defaultPivot(model)
      const { geo, key } = this.geometries.of(id, model, pivot, palette, def)
      if (!geo.index!.count) return
      const fullKey = key + (pattern ? JSON.stringify(pattern) : '') + (finish ? JSON.stringify(finish) : '')
      const lod = this.geometries.lod(id, model, pivot, palette, def, undefined, geo, fullKey)
      const look = leafKey(def, palette) + paintKey(def, palette)
      if (look && lod) lod.key += look
      cb(geo, def.scale, fullKey + look, this.finishes.get(this.materialOf(id, def, geo, pattern, palette), finish), lod)
    })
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
      lod?: { geo: BufferGeometry; key: string },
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
        const { geo, key } = this.geometries.of(modelId, model, part.pivot, opts.palette, def, rig.round)
        if (!geo.index!.count) return
        const lod = this.geometries.lod(modelId, model, part.pivot, opts.palette, def, rig.round, geo, key)
        const f = opts.clothing?.[part.name]
        const look = leafKey(def, opts.palette) + paintKey(def, opts.palette) + (f ? JSON.stringify(f) : '')
        if (look && lod) lod.key += look
        const material = this.finishes.get(this.materialOf(modelId, def, geo, undefined, opts.palette), f)
        cb(geo, scale, key + look, [part.at[0] * scale, part.at[1] * scale, part.at[2] * scale], material, where, lod)
      })
    }
  }

  /** What insects on bones are drawn with, one for all of them (drawn still, they share the glossy things'). */
  private insectMaterial(): Material {
    let m = this.fabricMaterials.get('insect')
    if (!m) this.fabricMaterials.set('insect', (m = createCharacterMaterial(this.uniforms)))
    return m
  }

  /** Plain voxel color, or the weave / leaves of the model's `fabric` (shown at every distance unless it is clothing). */
  private materialOf(id: string, def: ModelDef, geo: BufferGeometry, pattern?: Pattern, palette?: Record<string, string>): Material {
    const pat = pattern && this.fabrics ? this.fabric.pattern(pattern) : undefined
    if (def.mesh) {
      const own = this.meshModels.get(id)
      if (own && def.mesh.paint) {
        const key = id + paintKey(def, palette, pat && pattern)
        let m = this.fabricMaterials.get(key)
        if (!m) this.fabricMaterials.set(key, (m = paintMaterial(this.uniforms, own, def, palette, pat)))
        return m
      }
      const look = leafKey(def, palette)
      if (!own || !look) return own?.material ?? this.material
      const key = id + look
      let m = this.fabricMaterials.get(key)
      if (!m) {
        this.fabricMaterials.set(key, (m = leafMaterial(this.uniforms, own, def.mesh, leafColors(palette!))))
      }
      return m
    }
    if (def.plant?.still === false && this.look.round) {
      const m = this.fabricMaterials.get('plant') ?? createPlantMaterial(this.uniforms)
      this.fabricMaterials.set('plant', m)
      return m
    }
    if (geo.userData.wing) return wingMaterial(this.uniforms, geo, this.fabricMaterials)
    if (def.opticalFinish) {
      let material = this.fabricMaterials.get(id + '|optical')
      if (!material) {
        material = opticalMaterial(this.uniforms, def.opticalFinish)
        if (geo.hasAttribute('glow')) withGlow(this.uniforms, material)
        this.fabricMaterials.set(id + '|optical', material)
      }
      return material
    }
    const hard = geo.hasAttribute('hardSurface')
    if (!hard && geo.hasAttribute('rimDistance') && !pattern) return this.crisp
    const fabric = this.fabric.slots(def, geo)
    const map = geo.userData.map as Texture | undefined
    const glow = !!geo.getAttribute('glow')
    const gloss = !!def.gloss || !!def.sdf
    if (!hard && !fabric && !pat && !map && !gloss) return glow ? this.glowMaterial : this.material
    // a flat thing's picture is its own (each palette has one): its material too
    // (what is made of hard surfaces alone tells them by its corners: one material for every such thing)
    const own = !hard || fabric || pat || map
    const soft = hard && geo.hasAttribute('seam')
    const key = `${own ? id : ''}${hard ? '|hard' : ''}${soft ? ':soft' : ''}${map ? `|${geo.uuid}` : ''}${pat ? `|${JSON.stringify(pattern)}` : ''}${glow ? '|glow' : ''}${gloss ? '|gloss' : ''}${fabric ? '|fabric' : ''}`
    let m = this.fabricMaterials.get(key)
    if (!m) {
      const mat =
        fabric || pat || map || gloss
          ? createCharacterMaterial(this.uniforms, undefined, fabric, pat)
          : stylize(this.uniforms, new MeshLambertMaterial({ vertexColors: true }))
      if (hard) {
        mat.userData.microBevel = !soft
        withHardSurface(this.uniforms, mat, soft)
      }
      if (glow) withGlow(this.uniforms, mat)
      if (map) {
        mat.map = map
        mat.alphaTest = 0.5
      }
      this.fabricMaterials.set(key, (m = mat))
    }
    return m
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
  ): Mesh | null {
    const { geo } = this.geometries.of(id, model, pivot, palette, def)
    if (!geo.index!.count) return null
    const material = this.materialOf(id, def, geo, pattern, palette)
    const mesh = new Mesh(geo, this.finishes.get(material, finish))
    const shadow = leafShadow(material)
    if (shadow) mesh.customDepthMaterial = shadow
    mesh.castShadow = !geo.userData.map && !(mesh.material as Material).transparent
    mesh.receiveShadow = true
    return mesh
  }
}
