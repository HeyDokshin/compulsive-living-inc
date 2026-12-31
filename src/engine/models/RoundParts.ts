import type { SceneUniforms } from '../render/SceneUniforms'
import { BufferGeometry, Float32BufferAttribute, InstancedMesh, Mesh, type Material, type Object3D } from 'three'
import { createCharacterMaterial, createFaceUniforms, createFurMaterial, type FaceUniforms } from '../render/characterMaterial'
import type { ModelDef, RigDef } from './defs'
import type { ModelFabrics } from './ModelFabrics'
import type { ModelGeometries } from './ModelGeometries'
import { furTriangles, inScene, resolveColors, setGlow, smoothstep, toGeometry } from './modelGeometry'
import type { CharacterLook, FaceSlot } from './modelTypes'
import { buildSdfGeometry } from './sdfBody'
import { buildSmoothGeometry, softenNormals } from './smoothMesh'
import type { VoxelModel } from './voxelModel'

/** Round characters (`round` rigs): smooth parts, their fur shells (as many as the zoom shows) and drawn faces. */
export class RoundParts {
  private characterMaterial: Material
  private furMaterials = new Map<string, Material>()
  /** Fur shell meshes alive in the scene (their shell count follows the zoom). */
  private furMeshes = new Set<InstancedMesh>()
  private furShells = -1
  private furBudget = 0
  private furFrame = 0
  /** Drawn faces alive in the scene (the faces plugin paints them). */
  private faceSlots = new Set<FaceSlot>()

  constructor(
    private uniforms: SceneUniforms,
    private host: { look: CharacterLook },
    private geometries: ModelGeometries,
    private fabric: ModelFabrics,
    /** Materials of models with a fabric, by model id (shared with the library's other materials). */
    private fabricMaterials: Map<string, Material>,
  ) {
    this.characterMaterial = createCharacterMaterial(uniforms, undefined, undefined, undefined, true)
  }

  /** Drop the fur materials (content changed). */
  clear(): void {
    for (const m of this.furMaterials.values()) m.dispose()
    this.furMaterials.clear()
  }

  dispose(): void {
    this.characterMaterial.dispose()
    for (const m of this.furMeshes) {
      if (!m.userData.disposed) {
        m.userData.disposed = true
        m.dispose()
        if (m.userData.ownMat) (m.material as Material).dispose()
      }
    }
    this.furMeshes.clear()
    this.faceSlots.clear()
  }

  /**
   * A part of a round rig: the smooth body (with a face where the model has one) and its fur shells.
   * A face replaces the painted eyes and mouth (`face.erase`), so the plugin drawing faces owns them.
   */
  part(
    id: string,
    model: VoxelModel,
    pivot: [number, number, number],
    palette: Record<string, string> | undefined,
    def: ModelDef,
    round: NonNullable<RigDef['round']>,
    castShadow = true,
  ): Object3D[] {
    const face = this.host.look.faces ? def.face : undefined
    let colors = palette
    if (face && Object.keys(face.erase).length) {
      colors = { ...palette }
      for (const [from, to] of Object.entries(face.erase)) colors[from] = palette?.[to] ?? def.palette[to] ?? '#ff00ff'
    }
    const key = `round|${id}|${pivot.join(',')}|${colors ? JSON.stringify(colors) : ''}|${def.sdf ? `sdf:${def.sdf.res ?? 2.2}` : `${round.subdiv},${round.smooth},${round.iso}`}${this.fabric.key(def)}`
    let geo = this.geometries.cache.get(key)
    let furGeo = this.geometries.cache.get(key + '|fur')
    if (!geo) {
      const data = def.sdf ? buildSdfGeometry(def.sdf, def.palette, pivot) : buildSmoothGeometry(model, pivot, round)
      if (def.softNormals) softenNormals(data, def.softNormals)
      geo = toGeometry(data, resolveColors(model, def, colors))
      // fur amount per vertex from the palette character it was painted with
      const chars = Object.keys(def.palette)
      const amount = data.colorIndex.map((ci) => def.fur?.keys[chars[ci - 1] ?? ''] ?? 0)
      const gloss = data.colorIndex.map((ci) => def.gloss?.[chars[ci - 1] ?? ''] ?? 0.08)
      geo.setAttribute('fur', new Float32BufferAttribute(amount, 1))
      geo.setAttribute('gloss', new Float32BufferAttribute(gloss, 1))
      this.fabric.set(geo, data.colorIndex, model, def)
      setGlow(geo, data.colorIndex, def)
      this.geometries.cache.set(key, geo)
      // Shells: a coarser copy of the same surface (fluff hides the difference; ~half the
      // triangles, drawn many times over), only where fur grows.
      if (amount.some((a) => a > 0)) {
        const coarse = def.sdf
          ? buildSdfGeometry(def.sdf, def.palette, pivot, Math.max(1.2, (def.sdf.res ?? 2.2) * 0.65))
          : round.subdiv > 2
            ? buildSmoothGeometry(model, pivot, { ...round, subdiv: 2 })
            : data
        const shellGeo = coarse === data ? geo : toGeometry(coarse, resolveColors(model, def, colors))
        const shellFur = coarse === data ? amount : coarse.colorIndex.map((ci) => def.fur?.keys[chars[ci - 1] ?? ''] ?? 0)
        const idx = furTriangles(coarse.index, shellFur)
        if (idx.length) {
          furGeo = new BufferGeometry()
          for (const name of ['position', 'normal', 'color']) furGeo.setAttribute(name, shellGeo.getAttribute(name))
          furGeo.setAttribute('fur', new Float32BufferAttribute(shellFur, 1))
          furGeo.setIndex(idx)
          furGeo.computeBoundingSphere()
          furGeo.userData.shared = true
          this.geometries.cache.set(key + '|fur', furGeo)
        }
      }
    }
    if (!geo.index!.count) return []
    const faceUniforms: FaceUniforms | undefined = face
      ? createFaceUniforms(face.center[0] - pivot[0], face.center[1] - pivot[1], face.size[0], face.size[1], face.front - pivot[2] - 1.5)
      : undefined
    const fabric = this.fabric.slots(def, geo)
    let bodyMat: Material = this.characterMaterial
    if (faceUniforms) bodyMat = createCharacterMaterial(this.uniforms, faceUniforms, fabric, undefined, true)
    else if (fabric) {
      bodyMat = this.fabricMaterials.get(id + '|figure') ?? createCharacterMaterial(this.uniforms, undefined, fabric, undefined, true)
      this.fabricMaterials.set(id + '|figure', bodyMat)
    }
    const body = new Mesh(geo, bodyMat)
    body.castShadow = castShadow
    body.receiveShadow = true
    if (face && faceUniforms) {
      const slot: FaceSlot = {
        mesh: body,
        face,
        model: id,
        get root() {
          let o: Object3D = body
          while (o.parent && !o.userData.rig) o = o.parent
          return o
        },
        picture(tex) {
          faceUniforms.uFace.value = tex
          faceUniforms.uFaceOn.value = tex ? 1 : 0
        },
        fadeFrom(tex, mix) {
          faceUniforms.uFacePrev.value = tex
          faceUniforms.uFaceMix.value = tex ? mix : 1
        },
      }
      body.userData.face = slot
      this.faceSlots.add(slot)
    }
    const out: Object3D[] = [body]
    if (furGeo && def.fur && this.host.look.fur) {
      let mat = faceUniforms ? undefined : this.furMaterials.get(id)
      if (!mat) {
        mat = createFurMaterial(this.uniforms, def.fur, faceUniforms)
        if (!faceUniforms) this.furMaterials.set(id, mat)
      }
      const shells = new InstancedMesh(furGeo, mat, this.host.look.maxShells)
      shells.count = Math.max(0, this.furShells)
      shells.visible = this.furShells > 0
      // (its copies have no places of their own to measure: it is in the picture whenever the body under it is)
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      shells.boundingSphere = geo.boundingSphere
      shells.userData.fur = true
      if (faceUniforms) shells.userData.ownMat = true
      this.furMeshes.add(shells)
      out.push(shells)
    }
    return out
  }

  /** Every drawn face in the scene (rig heads with a `face`), for the plugin that paints them. */
  eachFace(fn: (slot: FaceSlot) => void): void {
    const prune = this.furFrame % 60 === 30
    for (const s of this.faceSlots) {
      if (prune && !inScene(s.mesh)) {
        this.faceSlots.delete(s)
        continue
      }
      fn(s)
    }
  }

  /** Current global fur shell ceiling for the active camera zoom. */
  get currentFurShells(): number {
    return this.furBudget
  }

  /**
   * Once a frame: how many fur shells to draw for this many screen pixels per voxel. Fur grows in
   * smoothly as the camera comes closer and disappears far away (where it would only shimmer).
   */
  updateFur(pixelsPerVoxel: number): void {
    const l = this.host.look
    const t = l.fur ? smoothstep(l.furFrom, l.furFull, pixelsPerVoxel) : 0
    this.furBudget = t > 0 ? Math.min(l.maxShells, Math.max(3, l.maxShells * t)) : 0
    const shells = Math.ceil(this.furBudget)
    this.uniforms.fur.uFurFade.value = t
    this.uniforms.fur.uFurShells.value = this.furBudget
    this.uniforms.plush.uRim.value = l.rim
    this.uniforms.plush.uRimBack.value = l.rimBack
    this.uniforms.plush.uSheen.value = l.sheen
    this.uniforms.plush.uBump.value = l.bump
    this.uniforms.plush.uShade.value = l.shade
    this.uniforms.plush.uFill.value = l.fill
    this.uniforms.plush.uFillFeet.value = l.fillFeet
    this.uniforms.plush.uFillDark.value = l.fillDark
    this.uniforms.plush.uRimSun.value = l.rimSun
    this.uniforms.plush.uRimLamp.value = l.rimLamp
    this.uniforms.plush.uEarGlow.value = l.earGlow
    // Keep a stable mip chain as the zoom changes so regenerated fibers cannot jump between sizes.
    const near = l.fabric ? smoothstep(l.furFrom, l.furFull, pixelsPerVoxel) : 0
    this.uniforms.fabric.uMatFade.value = near
    if (this.fabric.textures && near > 0) this.fabric.textures.setLevel(128)
    const prune = ++this.furFrame % 60 === 0
    const changed = shells !== this.furShells
    if (!changed && !prune) return
    this.furShells = shells
    for (const m of this.furMeshes) {
      if (prune && !inScene(m)) {
        this.furMeshes.delete(m)
        if (!m.userData.disposed) {
          m.userData.disposed = true
          m.dispose()
          if (m.userData.ownMat) (m.material as Material).dispose()
        }
        continue
      }
      if (!changed) continue
      m.count = Math.min(shells, m.instanceMatrix.count)
      m.visible = shells > 0
    }
  }
}
