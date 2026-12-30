import { Euler, Float32BufferAttribute, Matrix4, Uint8BufferAttribute, type BufferGeometry, type Texture } from 'three'
import { setHardSurfaceAttributes } from '../render/hardSurface'
import { LOD_MIN_TRIANGLES } from '../render/lod'
import { setScratchCoordinates } from '../render/opticalFinish'
import type { ModelDef, RigDef } from './defs'
import { buildCanvas } from './canvas'
import { addLeaves } from './leaves'
import type { MeshModel } from './MeshLibrary'
import type { ModelFabrics } from './ModelFabrics'
import { flatGeometry, pictureTexture, PLAIN_GLOSS, resolveColors, setGlow, toGeometry } from './modelGeometry'
import type { CharacterLook } from './modelTypes'
import { buildPlant, type PlantDef } from './plantMesh'
import { fishGeometry } from './fishMesh'
import { insectGeometry } from './insectMesh'
import { buildSdfGeometry } from './sdfBody'
import { buildSmoothGeometry, softenNormals } from './smoothMesh'
import { buildThing, flatAxis, flatPicture, type ModelBuild } from './thingMesh'
import { buildVoxelGeometry, defaultPivot, type VoxelModel } from './voxelModel'
import { wingGeometry } from './wing'

/** How fine a plant is on quick graphics, and its copy seen from far away (see `buildPlant`). */
const QUICK = 0.6
const FAR = 0.45

/** The size of a plant without `layers`: the box round it and where its foot is in that; it has no voxels. */
export function plantModel(def: ModelDef): VoxelModel {
  const { position } = buildPlant(def.plant!, def.palette, QUICK)
  if (!position.length) throw new Error('`plant` has nothing in it')
  const min: [number, number, number] = [Infinity, 0, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  position.forEach((v, i) => {
    const k = i % 3
    if (v < min[k]!) min[k] = v
    if (v > max[k]!) max[k] = v
  })
  // (its roots are in the ground)
  min[1] = 0
  return { size: [max[0]! - min[0], max[1]!, max[2]! - min[2]], min, voxels: new Uint8Array(0), colors: ['', ...Object.values(def.palette)] }
}

/** Geometries of models as they are drawn (blocks, soft-edged, round, from shapes, flat pictures, glTF), cached by look. */
export class ModelGeometries {
  /** Every geometry made, by the key that names its look (round parts and fur shells keep theirs here too). */
  readonly cache = new Map<string, BufferGeometry>()
  private lodMisses = new Set<string>()

  constructor(
    private host: { look: CharacterLook; build: ModelBuild; microBevel: boolean; surfaceDetail: boolean },
    private fabric: ModelFabrics,
    private meshModels: Map<string, MeshModel>,
  ) {}

  /** Drop every geometry (content changed). */
  clear(): void {
    for (const geo of this.cache.values()) {
      ;(geo.userData.map as Texture | undefined)?.dispose()
      geo.dispose()
    }
    this.cache.clear()
    this.lodMisses.clear()
  }

  /** Is it drawn as a plant? (One with `layers` is of voxels where things are blocky.) */
  private drawsPlant(def: ModelDef): def is ModelDef & { plant: PlantDef } {
    return !!def.plant && (this.host.look.round || !def.layers)
  }

  private plant(
    model: VoxelModel,
    pivot: readonly [number, number, number],
    palette: Record<string, string> | undefined,
    def: ModelDef & { plant: PlantDef },
    fine: number,
  ): BufferGeometry {
    const data = buildPlant(def.plant, def.palette, fine)
    const geo = toGeometry(data, resolveColors(model, def, palette))
    const color = geo.getAttribute('color')
    data.tone.forEach((k, i) => color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k))
    geo.setAttribute('living', new Uint8BufferAttribute(data.living.map((v) => v * 255), 3, true)) // prettier-ignore
    // (it is drawn from where it stands, a voxel model from its corner)
    const [x, y, z] = defaultPivot(model)
    geo.translate(x - pivot[0], y - pivot[1], z - pivot[2])
    geo.computeBoundingSphere()
    return geo
  }

  /** The geometry of a model in this look (cached), and the key that names it. */
  of(id: string, model: VoxelModel, pivot: [number, number, number], palette: Record<string, string> | undefined, def: ModelDef, rigRound?: RigDef['round']) {
    const own = def.mesh && this.meshModels.get(id)
    if (own) {
      const key = `${id}|mesh|${pivot.join(',')}`
      let geo = this.cache.get(key)
      if (!geo) {
        geo = aboutPivot(own.geometry, pivot)
        this.cache.set(key, geo)
      }
      return { geo, key }
    }
    if (this.drawsPlant(def)) {
      const key = `${id}|plant|${pivot.join(',')}|${palette ? JSON.stringify(palette) : ''}`
      let geo = this.cache.get(key)
      if (!geo) this.cache.set(key, (geo = this.plant(model, pivot, palette, def, this.host.build.style === 'blocks' ? QUICK : 1)))
      return { geo, key }
    }
    if (def.insect) {
      const key = `${id}|insect|${palette ? JSON.stringify(palette) : ''}`
      let geo = this.cache.get(key)
      if (!geo) this.cache.set(key, (geo = insectGeometry(def.insect, def, resolveColors(model, def, palette))))
      return { geo, key }
    }
    if (def.fish) return this.fish(id, model, palette, def, false)
    if (def.wing && this.host.look.round) {
      const key = `${id}|wing|${pivot.join(',')}|${palette ? JSON.stringify(palette) : ''}`
      let geo = this.cache.get(key)
      if (!geo) this.cache.set(key, (geo = wingGeometry(model, pivot, resolveColors(model, def, palette), def.palette, def.wing)))
      return { geo, key }
    }
    // soft and round (low-poly: a sample per voxel) where the model or its rig asks for it
    const round = this.host.look.round ? (def.round ?? rigRound) : undefined
    const useSdf = this.host.look.round && !!def.sdf
    const b = this.host.build
    const style = useSdf ? 'sdf' : round ? 'round' : b.style === 'blocks' ? 'blocks' : def.style
    const surface = this.host.surfaceDetail && style === 'blocks' ? def.surface : undefined
    // (heads and faces on rigs keep clean skin, as they do from fabrics)
    const detail = this.host.surfaceDetail && !rigRound && !def.face && (style === 'auto' || style === 'bevel' || !!surface)
    const rim = this.host.microBevel && style === 'blocks' && !def.fabric && !def.gloss && !def.glow
    const key = `${id}|${detail ? 'hard' : rim ? 'rim' : ''}|${pivot.join(',')}|${palette ? JSON.stringify(palette) : ''}|${useSdf ? `sdf:${def.sdf!.res ?? 2.2}` : round ? JSON.stringify(round) : `${style},${b.bevel},${b.maxBoxes},${b.merge}`}${this.fabric.key(def)}`
    let geo = this.cache.get(key)
    if (!geo && useSdf) {
      const data = buildSdfGeometry(def.sdf!, def.palette, pivot)
      if (def.softNormals) softenNormals(data, def.softNormals)
      if (def.leaves) addLeaves(data, def.leaves)
      geo = toGeometry(data, resolveColors(model, def, palette))
      const chars = Object.keys(def.palette)
      const gloss = data.colorIndex.map((ci) => def.gloss?.[chars[ci - 1] ?? ''] ?? 0.12)
      geo.setAttribute('gloss', new Float32BufferAttribute(gloss, 1))
      this.fabric.set(geo, data.colorIndex, model, def)
      setGlow(geo, data.colorIndex, def)
      this.cache.set(key, geo)
    }
    if (!geo && round) {
      const data = buildSmoothGeometry(model, pivot, { ...round, keep: round.keep ?? 0.62 })
      if (def.softNormals) softenNormals(data, def.softNormals)
      geo = toGeometry(data, resolveColors(model, def, palette))
      this.fabric.set(geo, data.colorIndex, model, def)
      setGlow(geo, data.colorIndex, def)
      this.cache.set(key, geo)
    }
    if (!geo && style === 'auto') {
      // flat things (rugs, pictures, wall clocks): one smooth picture with a soft outline
      const axis = flatAxis(model)
      if (axis) {
        const pic = flatPicture(model, axis, resolveColors(model, def, palette))
        geo = flatGeometry(model, pivot, axis)
        geo.userData.map = pictureTexture(pic)
        // knit on rugs, canvas on pictures, unless the model has its own
        const chars = Object.keys(def.palette)
        const fabric = def.fabric ?? {
          keys: Object.fromEntries(chars.map((c) => [c, axis === 'y' ? 'core:knit' : 'core:linen'])),
          tile: 4,
          strength: 0.55,
          always: true,
        }
        this.fabric.set(geo, [pic.main, pic.main, pic.main, pic.main], model, { ...def, fabric })
        geo.setAttribute('gloss', new Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count).fill(PLAIN_GLOSS), 1))
        this.cache.set(key, geo)
      }
    }
    if (!geo && (style === 'auto' || style === 'bevel' || detail)) {
      const data = def.canvas ? buildCanvas(def.canvas, Object.keys(def.palette), pivot) : buildThing(model, pivot, { ...def, style: def.style }, b, detail)
      geo = toGeometry(data, resolveColors(model, def, palette))
      if (data.rimDistance) setRims(geo, data.rimDistance)
      if (data.kind && detail) setHardSurfaceAttributes(geo, data.kind, def.scale, data)
      this.fabric.set(geo, data.colorIndex, model, def)
      setGlow(geo, data.colorIndex, def)
      this.cache.set(key, geo)
    }
    if (!geo) {
      // faces merge up to one block: longer quads would cut corners on the curved world
      const maxMerge = Math.max(1, Math.round(1 / def.scale))
      const data = buildVoxelGeometry(model, pivot, maxMerge, rim && maxMerge <= 255)
      geo = toGeometry(data, resolveColors(model, def, palette))
      if (data.rimDistance) setRims(geo, data.rimDistance)
      this.fabric.set(geo, data.colorIndex, model, def)
      setGlow(geo, data.colorIndex, def)
      this.cache.set(key, geo)
    }
    if (def.opticalFinish?.kind === 'metal' && !geo.hasAttribute('scratchPosition')) setScratchCoordinates(geo)
    return { geo, key }
  }

  /** A fish, or its light copy. */
  fish(id: string, model: VoxelModel, palette: Record<string, string> | undefined, def: ModelDef, light: boolean): { geo: BufferGeometry; key: string } {
    const key = `${id}|fish|${light ? 'light' : ''}|${palette ? JSON.stringify(palette) : ''}`
    let geo = this.cache.get(key)
    if (!geo) this.cache.set(key, (geo = fishGeometry(def.fish!, def, resolveColors(model, def, palette), light)))
    return { geo, key }
  }

  /** A rig's part standing still where it hangs, turned as it rests: a wing of an insect that lies as a thing. */
  placed({ geo, key }: { geo: BufferGeometry; key: string }, at: readonly [number, number, number], turn: readonly [number, number, number] = [0, 0, 0]) {
    const name = `${key}|at:${at.join(',')}|${turn.join(',')}`
    let own = this.cache.get(name)
    if (!own) {
      own = geo.clone().applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(...turn)).setPosition(...at))
      own.computeBoundingSphere()
      this.cache.set(name, own)
    }
    return { geo: own, key: name }
  }

  /** Build a coarse distance-LOD proxy (~4–5× fewer triangles) for high-poly instanced smooth/SDF models (E7). */
  lod(
    id: string,
    model: VoxelModel,
    pivot: [number, number, number],
    palette: Record<string, string> | undefined,
    def: ModelDef,
    rigRound: RigDef['round'] | undefined,
    baseGeo: BufferGeometry,
    baseKey: string,
  ): { geo: BufferGeometry; key: string } | undefined {
    if (def.mesh) {
      const far = this.meshModels.get(id)?.lod
      if (!far) return undefined
      const key = `${baseKey}|lod`
      let geo = this.cache.get(key)
      if (!geo) {
        geo = aboutPivot(far, pivot)
        this.cache.set(key, geo)
      }
      return { geo, key }
    }
    if (this.drawsPlant(def)) {
      if (baseGeo.index!.count < LOD_MIN_TRIANGLES * 3) return undefined
      const key = `${baseKey}|lod`
      let geo = this.cache.get(key)
      if (!geo) this.cache.set(key, (geo = this.plant(model, pivot, palette, def, FAR)))
      return { geo, key }
    }
    if (def.fish) return this.fish(id, model, palette, def, true)
    if (def.insect || !this.host.look.round || (baseGeo.index?.count ?? 0) < LOD_MIN_TRIANGLES * 3) return undefined
    const lodKey = `${baseKey}|lod`
    if (this.lodMisses.has(lodKey)) return undefined
    let lodGeo = this.cache.get(lodKey)
    if (!lodGeo) {
      if (def.sdf) {
        // (its layers are only a stand-in: the coarse one comes from its shapes too)
        const res = def.sdf.res ?? 2.2
        const data = buildSdfGeometry(def.sdf, def.palette, pivot, res >= 1.7 ? Math.max(1, res * 0.52) : res * 0.65)
        if (def.softNormals) softenNormals(data, def.softNormals)
        lodGeo = toGeometry(data, resolveColors(model, def, palette))
        this.fabric.set(lodGeo, data.colorIndex, model, def)
        setGlow(lodGeo, data.colorIndex, def)
      } else {
        const round = def.round ?? rigRound
        if (!round || (round.subdiv ?? 1) < 2) {
          this.lodMisses.add(lodKey)
          return undefined
        }
        const data = buildSmoothGeometry(model, pivot, { ...round, subdiv: 1, smooth: Math.min(1, round.smooth ?? 1), keep: round.keep ?? 0.62 })
        if (def.softNormals) softenNormals(data, def.softNormals)
        lodGeo = toGeometry(data, resolveColors(model, def, palette))
        this.fabric.set(lodGeo, data.colorIndex, model, def)
        setGlow(lodGeo, data.colorIndex, def)
      }
      if (!lodGeo.index?.count || lodGeo.index.count >= (baseGeo.index?.count ?? 0) * 0.75) {
        lodGeo.dispose()
        this.lodMisses.add(lodKey)
        return undefined
      }
      lodGeo.userData.shared = true
      if (def.opticalFinish?.kind === 'metal') setScratchCoordinates(lodGeo)
      this.cache.set(lodKey, lodGeo)
    }
    return { geo: lodGeo, key: lodKey }
  }
}

/** Distances to the outer edges (a byte each while they fit). */
function setRims(geo: BufferGeometry, rims: number[]): void {
  const Attribute = rims.every((d) => d <= 255) ? Uint8BufferAttribute : Float32BufferAttribute
  geo.setAttribute('rimDistance', new Attribute(rims, 4))
}

/** Which point of a glTF thing its shape stands on now (it comes with its least corner there). */
const standsOn = new WeakMap<BufferGeometry, readonly [number, number, number]>()

/**
 * A glTF thing about its pivot. The first who asks gets the shape itself, moved: nearly everything is drawn about one
 * pivot, and a second copy of a wood is tens of megabytes. Whoever wants another pivot, or a shape of their `own`, gets a copy.
 */
export function aboutPivot(shape: BufferGeometry, pivot: readonly [number, number, number], own = false): BufferGeometry {
  const at = standsOn.get(shape)
  const [x, y, z] = at ?? [0, 0, 0]
  if (!own && at && x === pivot[0] && y === pivot[1] && z === pivot[2]) return shape
  if (own || at) return shape.clone().translate(x - pivot[0], y - pivot[1], z - pivot[2])
  standsOn.set(shape, [...pivot])
  return shape.translate(-pivot[0], -pivot[1], -pivot[2])
}
