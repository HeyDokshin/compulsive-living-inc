/** Trees for page.ts, as the game draws them in batches (Batches.ts): a crown and a trunk grown from plain shapes. */
import {
  BufferAttribute,
  ClampToEdgeWrapping,
  CylinderGeometry,
  Data3DTexture,
  DataTexture,
  FloatType,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { growCrown } from '../../../src/engine/models/crownJob'
import { keepLeaves, leafCards, leafMaterial, leafShadow } from '../../../src/engine/models/leafMaterial'
import { treeNodes } from '../../../src/engine/models/leafNodes'
import { transitionMaterial } from '../../../src/engine/render/lodTransition'
import type { SceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { weathered } from '../../../src/engine/render/surfaceWeather'

/**
 * `season`: full crowns in their own colours, or thinned ones in others; `near`: the single leaves are out; `holes`: half-way
 * to another copy, or opened round someone; `evening`: the light of the island: the sky and the sun sent back, clouds, lamps, chosen in one of the ways of `lighting.lamps.mode`.
 */
export interface Trees {
  season?: 'summer' | 'autumn'
  near?: boolean
  holes?: 'fade' | 'window'
  evening?: LampsBy
}
export type LampsBy = 'top' | 'all' | 'clustered'

/** A picture with soft blots, the same every time. */
function blots(size: number, paint: (n: number, x: number, y: number) => [number, number, number]): DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const n = 0.5 + 0.25 * Math.sin(x * 0.5 + Math.sin(y * 0.3) * 2) + 0.25 * Math.sin(y * 0.7 + x * 0.2)
      data.set([...paint(n, x / size, y / size), 255], (y * size + x) * 4)
    }
  const t = new DataTexture(data, size, size, RGBAFormat)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

function grow(): BufferGeometry {
  const trunk = new CylinderGeometry(1.2, 1.8, 12, 9, 6).translate(0, 6, 0)
  const ball = mergeVertices(new IcosahedronGeometry(7, 5))
  const at = ball.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)]
    const lobe = 1 + 0.16 * Math.sin(x * 0.9) * Math.sin(y * 0.8 + 1) * Math.sin(z * 0.9 + 2)
    at.setXYZ(i, x * lobe, y * lobe * 0.85 + 15, z * lobe)
  }
  ball.computeVertexNormals()
  const geo = mergeGeometries([trunk, ball])
  const [position, normal, uv] = ['position', 'normal', 'uv'].map((name) => geo.getAttribute(name).array as Float32Array)
  const leafy = Float32Array.from({ length: position!.length / 3 }, (_, i) => (i < trunk.getAttribute('position').count ? 0 : 1))
  const grown = growCrown({
    position: position!,
    normal: normal!,
    uv: uv!,
    index: geo.index!.array as Uint16Array,
    leafy,
    leaves: { count: 1500, size: 1.4, width: 0.62, stand: 0.42, droop: 0.6 },
  })
  geo.setAttribute('crown', new BufferAttribute(grown.crown, 4, true))
  keepLeaves(geo, grown.leaves!)
  return geo
}

/** What a baked volume of light may hold, the `n`th of several. */
function air(n: number): Data3DTexture {
  const size = 8
  const light = new Uint8Array(size ** 3 * 4)
  for (let i = 0; i < size ** 3; i++) light.set([90 + ((i * 7) % 60) - n * 40, 80 + ((i * 11) % 50) + n * 30, 40 + n * 60, 120 + ((i * (5 + n)) % 130)], i * 4)
  const volume = new Data3DTexture(light, size, size, size)
  volume.minFilter = volume.magFilter = LinearFilter
  volume.needsUpdate = true
  return volume
}

/** The light of the island: the sky and the sun sent back by what stands around, clouds, lamps. */
export function evening({ gi, weather }: SceneUniforms, lampsBy: LampsBy = 'clustered'): void {
  // (one picture for each: what is mixed up between them is seen)
  const volumes = [gi.uGIA, gi.uGIB, gi.uGILamps]
  for (const [n, u] of volumes.entries()) u.value = air(n)
  Object.assign(gi.uGIOn, { value: 1 })
  Object.assign(gi.uGIMix, { value: 0.4 })
  Object.assign(gi.uGIBent, { value: 0.6 })
  Object.assign(gi.uGILampsOn, { value: 1 })
  Object.assign(gi.uGILampsGain, { value: 0.5 })
  for (const u of [gi.uGIOrigin, gi.uGILampsOrigin]) u.value.set(-10, -1, -10)
  for (const u of [gi.uGIScale, gi.uGILampsScale]) u.value.setScalar(1 / 20)
  gi.uGISun.value.setRGB(1.4, 1.2, 0.9)
  gi.uCloudField.value = blots(32, (n) => [0, n * 255, 0])
  gi.uCloudBase.value = 12
  gi.uClouds.value = 0.6
  gi.uCloudSlope.value.set(0.4, 0.2)
  gi.uCloudAt.value.set(13, 31)
  // four quarters of the ground, each with a list of its own, the longest one full
  const lists = [1, 4, 2, 0, 2, 3, 0, 0, 1, 4, 0, 0, 3, 2, 1, 4]
  const at = [-1.5, 1.2, 2, 6, 2, 1.6, 0, 5, 5, 1.4, 4, 5, -4.5, 1.3, -2, 5]
  const colours = [3, 1.6, 0.6, 0.8, 1.2, 3, 1, 2.4, 0.8, 2.4, 0.6, 1.6]
  const cells = new DataTexture(new Uint8Array(lists), 2, 2, RGBAFormat)
  const rows = [...at, ...[0, 1, 2, 3].flatMap((i) => [...colours.slice(i * 3, i * 3 + 3), 0])]
  const lamps = new DataTexture(new Float32Array(rows), 4, 2, RGBAFormat, FloatType)
  for (const t of [cells, lamps]) {
    t.wrapS = t.wrapT = ClampToEdgeWrapping
    t.needsUpdate = true
  }
  weather.uLampCells.value = cells
  weather.uLampData.value = lamps
  // (the quarters meet beside the corners of what is drawn, not on them)
  weather.uLampGrid.value.set(-10.3, -9.6, 1 / 20, { top: 0, all: 1, clustered: 2 }[lampsBy])
  weather.uLampGridCount.value = 4
  // (only the first of those listed have a horizon)
  weather.uLampCount.value = lampsBy === 'top' ? 3 : 1
  weather.uLampAt.value.set(at)
  weather.uLampColor.value.set(colours)
  weather.uLampOcclusion.value = 0.7
  // (no smaller copies of it, as `LampHorizon` has none: beside a pixel another lamp is worked out, and GLSL would take a wrong one)
  const horizon = blots(32, (n) => [n * 255, 255 - n * 200, n * 160])
  horizon.minFilter = LinearFilter
  horizon.wrapT = ClampToEdgeWrapping
  horizon.generateMipmaps = false
  weather.uLampHorizon.value = horizon
}

/** Two kinds of trees, one with pictures and one without, a few of each. */
export function plant(uniforms: SceneUniforms, nodes: boolean, look: Trees): InstancedMesh[] {
  const { season = 'summer', near = false, holes } = look
  uniforms.weather.uWeatherOn.value = 1
  uniforms.style.uFoliageLight.value = 1
  uniforms.style.uTrunkMoss.value = 0.8
  uniforms.style.uLeafCards.value.set(near ? 1 : 0, 40)
  if (look.evening) evening(uniforms, look.evening)
  const made = nodes ? treeNodes(uniforms) : null
  const map = blots(64, (n, _x, y) => (y < 0.3 ? [90 + n * 60, 60 + n * 40, 40] : [50 + n * 60, 110 + n * 70, 40]))
  map.colorSpace = SRGBColorSpace
  const normalMap = blots(64, (n) => [110 + n * 40, 140 - n * 30, 240])
  const colors = season === 'autumn' ? { l: '#c8762a', tint: 0.8, d: '#8a3b1a', h: '#e8b04a', fill: 0.55 } : undefined
  return [0, 1].flatMap((kind) => {
    const geometry = grow()
    const drawn = { geometry, map: kind ? null : map, normalMap: kind ? null : normalMap, leafColor: [0.1, 0.2, 0.05] as [number, number, number] }
    const spec = { file: '', node: '', size: 22, bark: false, shutters: false, leaf: 0.21, bright: 1.35, leaves: {} } as never
    const base = leafMaterial(uniforms, drawn, spec, colors ?? { l: '#5f9a3a', tint: 0.25, fill: 1 })
    const outdoors = (m: Material) => made?.of(m) ?? weathered(uniforms, m)
    const opened = (m: Material) => (holes ? (made?.open(m, holes === 'window') ?? transitionMaterial(m, holes === 'window')) : m)
    const cards = near ? leafCards(base, geometry)! : null
    const batch = (geo: BufferGeometry, m: Material, told: boolean) => {
      const mesh = new InstancedMesh(geo, m, 4)
      for (let i = 0; i < 4; i++) {
        const at = new Vector3(kind * 2.4 - 3.6 + i * 1.9, 0, 6 - i * 2.4 + kind)
        const lean = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0.4).normalize(), i === 2 ? 0.12 : 0)
        const turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), i * 1.7)
        mesh.setMatrixAt(i, new Matrix4().compose(at, lean.multiply(turned), new Vector3().setScalar(0.13 + i * 0.012)))
      }
      if (told)
        mesh.instanceColor = new InstancedBufferAttribute(
          new Float32Array(12).map((_, i) => [holes ? 0.55 : 0, geo === geometry ? 0 : 0.9, 0][i % 3]!),
          3,
        )
      return mesh
    }
    const whole = batch(geometry, opened(outdoors(base)), !!holes)
    const thinned = leafShadow(base)
    if (thinned) whole.customDepthMaterial = thinned
    return cards ? [whole, batch(cards.geometry, outdoors(cards.material), true)] : [whole]
  })
}
