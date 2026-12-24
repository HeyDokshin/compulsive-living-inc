import type { SceneUniforms } from '../render/SceneUniforms'
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Matrix4,
  MeshDepthMaterial,
  MeshLambertMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Registry } from '../registry/Registry'
import { stylize } from '../render/style'
import { WIND_DELAY, WIND_DIR } from '../render/wind'
import type { ModelDef } from './defs'

const ANISOTROPY = 4

/** A thing from a glTF file, in voxel units with its least corner at 0 (as voxel models are built). */
export interface MeshModel {
  geometry: BufferGeometry
  size: [number, number, number]
  material: Material
  /** The same thing, coarser, for far away (`mesh.lod`). */
  lod?: BufferGeometry
  /** Its picture, if it has one (else the colours are in the vertices). */
  map: Texture | null
  /** The fine relief of its surface, if it has one. */
  normalMap: Texture | null
  /** Which zone each point of it is in (`mesh.paint`), and how light each zone is in the picture (linear). */
  mask: Texture | null
  mean: [number, number, number]
}

/**
 * Still things from glTF files (`mesh` on a model): a file holds a whole pack, a node per thing, one
 * picture for all of them (tools/models/split_pack.py). The things of a file share one material (per brightness).
 */
export class MeshLibrary {
  private files = new Map<string, Promise<{ scene: Object3D; materials: Map<string, Material> }>>()
  private loaded: Array<{ scene: Object3D; materials: Map<string, Material> }> = []
  private epoch = 0

  constructor(
    private uniforms: SceneUniforms,
    private models: Registry<ModelDef>,
  ) {}

  /** Files are read again next time (content changed). */
  clear(): void {
    this.epoch++
    for (const f of this.loaded) disposeGltfPack(f)
    this.loaded.length = 0
    this.files.clear()
  }

  dispose(): void {
    this.clear()
  }

  async load(spec: NonNullable<ModelDef['mesh']>): Promise<MeshModel> {
    const { scene, materials } = await this.file(spec.file)
    const mesh = scene.getObjectByName(spec.node) as Mesh | undefined
    if (!mesh?.isMesh) throw new Error(`no mesh "${spec.node}" in "${spec.file}"`)
    const geometry = plainGeometry(mesh)
    const ends = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute)
    const shaped = (g: BufferGeometry) => (spec.longer ? longer(g, ends.min.z, ends.max.z, spec.longer) : g)
    shaped(geometry)
    const box = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute)
    const size = box.getSize(new Vector3())
    const k = spec.size / Math.max(1e-6, size.x, size.y, size.z)
    const fit = new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-box.min.x, -box.min.y, -box.min.z))
    geometry.applyMatrix4(fit)
    const far = spec.lod ? (scene.getObjectByName(spec.lod) as Mesh | undefined) : undefined
    if (spec.lod && !far?.isMesh) throw new Error(`no mesh "${spec.lod}" in "${spec.file}"`)
    const lod = far && shaped(plainGeometry(far)).applyMatrix4(fit)
    const src = mesh.material as MeshStandardMaterial
    const mask = src.roughnessMap
    if (spec.paint && !mask) throw new Error(`no mask of zones in "${spec.file}"`)
    const [a = 0, b = 0, c = 0] = (mesh.userData.mean as number[] | undefined) ?? []
    const key = `${src.uuid}|${spec.bright}`
    let material = materials.get(key)
    if (!material) {
      if (src.map) src.map.colorSpace = SRGBColorSpace
      // seen from the side and from afar: the pictures stay crisp
      for (const t of [src.map, src.normalMap]) if (t) t.anisotropy = ANISOTROPY
      material = stylize(this.uniforms, plainMaterial({ map: src.map, normalMap: src.normalMap, geometry }, spec.bright))
      materials.set(key, material)
    }
    return { geometry, lod, size: [size.x * k, size.y * k, size.z * k], material, map: src.map, normalMap: src.normalMap, mask, mean: [a, b, c] }
  }

  private file(id: string): Promise<{ scene: Object3D; materials: Map<string, Material> }> {
    let p = this.files.get(id)
    if (!p) {
      const epoch = this.epoch
      p = (async (): Promise<{ scene: Object3D; materials: Map<string, Material> }> => {
        const url = this.models.get(id)?.url
        if (!url) throw new Error(`no .glb file "${id}"`)
        const data = await (await fetch(url)).arrayBuffer()
        const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')
        scene.updateMatrixWorld(true)
        const pack = { scene, materials: new Map<string, Material>() }
        if (epoch === this.epoch) this.loaded.push(pack)
        else {
          // the content was read again while this file was on its way: what it brought is nobody's to free later,
          // so it is freed now and the file is read as the new content has it
          disposeGltfPack(pack)
          return this.file(id)
        }
        return pack
      })()
      this.files.set(id, p)
    }
    return p
  }
}

function disposeGltfPack(pack: { scene: Object3D; materials: Map<string, Material> }): void {
  for (const m of pack.materials.values()) m.dispose()
  pack.materials.clear()
  pack.scene.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mat of mats) {
      if (!mat) continue
      const std = mat as MeshStandardMaterial
      std.map?.dispose()
      std.normalMap?.dispose()
      std.roughnessMap?.dispose()
      mat.dispose()
    }
  })
}

/** What the season does to a tree's leaves. */
export interface LeafColors {
  /** The colour they lean to, and how much (0: their own). */
  l: string
  tint: number
  /** How full the crown is (0…1): bare boughs in winter, all leaves in summer. Clumps go first, not single leaves. */
  fill: number
}

/**
 * A thing's picture with its leaves turned towards other colours (the seasons): leaves are what is green
 * or pink in it, and keep their own light and dark.
 */
export function leafMaterial(uniforms: SceneUniforms, model: MeshModel, spec: NonNullable<ModelDef['mesh']>, colors: LeafColors): Material {
  const own = {
    uLeaf: { value: new Color(colors.l) },
    uLeafTone: { value: new Vector2((spec.leaf ?? 1) * spec.bright, colors.tint) },
    uLeafFill: { value: colors.fill },
    uNoon: uniforms.style.uNoon,
    uTrunkMoss: uniforms.style.uTrunkMoss,
    uLeafThickness: { value: spec.leafThickness ?? 1 },
  }
  const material = plainMaterial(model, spec.bright)
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFoliageLight;\nuniform vec2 uNoon;\nvarying vec3 vLeafAt;\nvarying float vMossSide;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafAt = position;\n' + MOSS_SIDE)
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        #ifdef USE_INSTANCING
        {
          // The island's gusts lean the crowns (see render/wind.ts): the front reaches each tree in its turn,
          // the top a moment before the lower boughs. The boughs are heavy (they swing back past their rest
          // as a gust dies away), the lower ones stiff and the twigs at the top giving and fluttering faster
          // (boughLean). Undo instance rotation for the common wind direction.
          vec2 anchor = (modelMatrix * instanceMatrix[3]).xz;
          float delay = ${WIND_DELAY.crowns.toFixed(2)} + 0.5 - position.y * 0.03;
          float gust = windGust(anchor, delay);
          float tier = smoothstep(6.0, 26.0, position.y);
          float lean = boughLean(gust, windGust(anchor, delay + BOUGH_LAG), tier);
          float flutter = sin(uTime * (2.3 + 1.6 * tier) + anchor.x * 0.7 + anchor.y * 0.5 + position.y * 0.16);
          float bend = max(position.y,0.0)*smoothstep(0.0,12.0,position.y);
          vec3 wind = vec3(${WIND_DIR[0].toFixed(4)},0.0,${WIND_DIR[1].toFixed(4)}) * mat3(instanceMatrix);
          transformed += normalize(wind) * bend * (0.004 + uGust.w * 0.05 * lean + 0.006 * flutter * (0.3 + gust) * (0.6 + 0.8 * tier)) * uWind;
        }
        #endif`,
    )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uFoliageLight, uLeafThickness;\nuniform vec3 uLeaf;\nuniform vec2 uLeafTone;\nuniform float uLeafFill;\nuniform float uTrunkMoss;\nvarying vec3 vLeafAt;\nvarying float vMossSide;\n' +
          LEAF_CLUMPS,
      )
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + LEAF_FRAGMENT + TRUNK_MOSS)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        if (uFoliageLight > 0.0 && leafMask > 0.0) {
          vec3 towardSun = directionalLights[0].direction;
          float through = max(0.0, -dot(normal, towardSun));
          float rim = 1.0 - abs(dot(normal, geometryViewDir));
          float back = smoothstep(-0.2, 0.95, -dot(geometryViewDir, towardSun));
          vec3 scatterTint = sqrt(max(diffuseColor.rgb,vec3(0.0))) * vec3(1.0,0.98,0.55);
          float path = uLeafThickness * mix(1.28,0.68,leafThinness) / max(0.44,through);
          vec3 transmitted = exp(-path * vec3(0.55,0.75,1.28));
          reflectedLight.indirectDiffuse += transmitted * scatterTint * directionalLights[0].color * clSunLight * leafMask * uFoliageLight
            * (0.05+back*0.32) * (through*0.75+rim*rim*0.65);
        }
        #endif`,
      )
  }
  material.customProgramCacheKey = () => 'leaf'
  const drawn = stylize(uniforms, material)
  if (colors.fill < 1) LEAF_SHADOWS.set(drawn, leafDepth(own, model.map))
  return drawn
}

const LEAF_SHADOWS = new WeakMap<Material, Material>()

/** What a thinned crown drawn with `material` casts its shadow with (the same clumps gone); none for a full one. */
export const leafShadow = (material: Material): Material | undefined => LEAF_SHADOWS.get(material)

/** The shadow pass of a thinned crown: the plain depth, but for the clumps the crown has lost (LEAF_FRAGMENT). */
function leafDepth(own: Record<string, { value: unknown }>, map: Texture | null): Material {
  // with the picture: what is a leaf is read off it, and without it nothing would be cut out of the shadow
  const depth = new MeshDepthMaterial({ map })
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafAt = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uLeaf;\nuniform vec2 uLeafTone;\nuniform float uLeafFill;\nvarying vec3 vLeafAt;\n' + LEAF_CLUMPS,
      )
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + LEAF_FRAGMENT)
  }
  depth.customProgramCacheKey = () => 'leaf-depth'
  return depth
}

export const plainMaterial = (model: Pick<MeshModel, 'map' | 'normalMap' | 'geometry'>, bright: number) =>
  new MeshLambertMaterial({
    color: new Color().setScalar(bright),
    map: model.map,
    normalMap: model.normalMap,
    vertexColors: !!model.geometry.getAttribute('color'),
    flatShading: !model.geometry.getAttribute('normal'),
    side: DoubleSide,
    userData: { shared: true },
  })

/** Which way a face of the tree looks against the midday sun (1: right at it, -1: away). */
const MOSS_SIDE = `
#ifdef USE_INSTANCING
  vMossSide = dot(normalize((modelMatrix * instanceMatrix * vec4(objectNormal, 0.0)).xyz).xz, uNoon);
#else
  vMossSide = dot(normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz).xz, uNoon);
#endif
`

/** Moss low on the bark, in patches, on the side the midday sun misses (after LEAF_FRAGMENT: not on leaves). */
const TRUNK_MOSS = `
if (uTrunkMoss > 0.0 && leafMask < 0.5) {
  float low = 1.0 - smoothstep(1.0, 9.0, vLeafAt.y);
  float shade = smoothstep(-0.5, 0.6, -vMossSide);
  float patches = smoothstep(0.3, 0.6, 0.5 + 0.5 * sin(vLeafAt.x * 1.7 + vLeafAt.y * 0.9) * sin(vLeafAt.z * 1.3 - vLeafAt.y * 0.6));
  float moss = clamp(low * (0.15 + 0.85 * shade) * patches * uTrunkMoss, 0.0, 1.0);
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.55, 0.26) * clamp(lum * 2.6, 0.65, 1.2), moss);
}
`

/**
 * Clumps of a crown (after `common`): a soft field of lumps a few voxels across, 0…1, with a finer one over it for
 * a ragged rim; and the level of it a crown of this `fill` keeps what lies under (the field is bell-shaped round 0.5).
 */
const LEAF_CLUMPS = `
#define LEAF_CLUMP_BIAS 4.5
float leafHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float leafNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 o = vec2(0.0, 1.0);
  return mix(
    mix(mix(leafHash(i), leafHash(i + o.yxx), f.x), mix(leafHash(i + o.xyx), leafHash(i + o.yyx), f.x), f.y),
    mix(mix(leafHash(i + o.xxy), leafHash(i + o.yxy), f.x), mix(leafHash(i + o.xyy), leafHash(i + o.yyy), f.x), f.y),
    f.z);
}
float leafClump(vec3 at) { return leafNoise(at / 3.4) * 0.9 + leafNoise(at / 1.1 + 11.3) * 0.1; }
float leafKeep(float fill) { return mix(0.3, 0.7, fill); }
`

const LEAF_FRAGMENT = `
float leafMask, leafThinness;
{
  vec3 own = diffuseColor.rgb;
  float most = max(max(own.r, own.g), max(own.b, 1e-4));
  float green = smoothstep(0.04, 0.14, (own.g - own.r) / most);
  float pink = smoothstep(0.02, 0.1, (min(own.r, own.b) - own.g) / most);
  float leaf = max(green, pink);
  leafMask = leaf;
  float tone = clamp(dot(own, vec3(0.2126, 0.7152, 0.0722)) / uLeafTone.x, 0.35, 1.7);
  leafThinness = smoothstep(0.48,1.32,tone);
  vec3 turned = mix(own, uLeaf * tone, uLeafTone.y);
  diffuseColor.rgb = mix(own, turned, leaf);
  // a thinner crown out of season: whole clumps of leaves are gone. What is a leaf is asked of the picture
  // seen from afar (a coarse level of it), so a clump goes with the dark lines and specks drawn into it, and
  // the clumps are soft lumps of noise with a ragged rim, not cubes: neither leaves rings nor straight cuts
  if (uLeafFill < 1.0) {
    #ifdef USE_MAP
      vec3 far = texture2D(map, vMapUv, LEAF_CLUMP_BIAS).rgb;
      float farMost = max(max(far.r, far.g), max(far.b, 1e-4));
      float crown = max(smoothstep(0.04, 0.14, (far.g - far.r) / farMost), smoothstep(0.02, 0.1, (min(far.r, far.b) - far.g) / farMost));
    #else
      float crown = leaf;
    #endif
    if (max(crown * 1.6, leaf) > 0.5 && leafClump(vLeafAt) > leafKeep(uLeafFill)) discard;
  }
}
`

/** Where a point at `z` of a thing lying from `z0` to `z1` goes when its middle part is drawn longer. */
export function longerAt(z: number, z0: number, z1: number, part: { from: number; to: number; by: number }): number {
  const a = z0 + (z1 - z0) * part.from
  const b = z0 + (z1 - z0) * part.to
  return z + (Math.min(b, Math.max(a, z)) - a) * (part.by - 1)
}

function longer(g: BufferGeometry, z0: number, z1: number, part: { from: number; to: number; by: number }): BufferGeometry {
  const at = g.getAttribute('position') as BufferAttribute
  for (let i = 0; i < at.count; i++) at.setZ(i, longerAt(at.getZ(i), z0, z1, part))
  return g
}

/** A copy with plain float attributes (files pack them into small integers), where its node puts it. */
function plainGeometry(mesh: Mesh): BufferGeometry {
  const out = new BufferGeometry()
  out.userData.shared = true
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = mesh.geometry.getAttribute(name)
    if (!a) continue
    const n = name === 'uv' ? 2 : 3
    const data = new Float32Array(a.count * n)
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) data[i * n + c] = a.getComponent(i, c)
    out.setAttribute(name, new BufferAttribute(data, n))
  }
  if (mesh.geometry.index) out.setIndex(Array.from(mesh.geometry.index.array))
  else out.setIndex(Array.from({ length: out.getAttribute('position').count }, (_, i) => i))
  out.applyMatrix4(mesh.matrixWorld)
  return out
}
