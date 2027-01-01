/**
 * A piece of the island's land, plain, in terraces or with a shore, with the game's own materials, as large as the picture: by the GLSL of the game and by
 * nodes in the renderer it has, and by nodes in three's new one through WebGL2 and through WebGPU, all else the same: the
 * game's own light at noon or by night with lamps, its soft shadows. Put on a page by tools/webgpu.mjs, which measures the ways by turns, and by
 * ../nodes-land.e2e.ts, which compares the pictures.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  LightProbe,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  ShaderChunk,
  SphereGeometry,
  type Material,
  type Scene,
  type Vector3Tuple,
} from 'three'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { renderSurface } from '../../../src/engine/materials/generate'
import { MaterialSchema } from '../../../src/engine/materials/schema'
import { MAX_SLOTS } from '../../../src/engine/render/ground/decls'
import { Level, levelNow } from '../../../src/engine/render/ground/kinds'
import { landKind } from '../../../src/engine/render/LandMaterials'
import { applyTerrainLook } from '../../../src/engine/render/look'
import { groundNodes } from '../../../src/engine/render/nodes/groundMaterial'
import { withPcss } from '../../../src/engine/render/pcss'
import type { SceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { TerrainDetail } from '../../../src/engine/render/terrainDetail'
import { measured } from './measured'
import { atNoon, type Way } from './noon'
import { shoreMaps, terraces } from './terraces'
import type { LampsBy } from './trees'

ShaderChunk.shadowmap_pars_fragment = withPcss(ShaderChunk.shadowmap_pars_fragment)!

/** `thaw`: snow in patches; `autumn`: leaves on the lawn and rime. */
export type Season = 'summer' | 'autumn' | 'winter' | 'thaw'
export interface Land {
  way: Way
  width: number
  height: number
  season: Season
  /** content/core/materials.json5 */
  materials: unknown[]
  /** Texels of a material's tile. */
  detail?: number
  /** Of some crowns and a house; the sun's, as on High. */
  shadows?: boolean
  /** By the part of WebGPU old phones have. */
  less?: boolean
  /** What the game has now and then, for the pictures: */
  more?: {
    /** The materials without pictures of their normals; no detail at all. */
    plain?: 'normals' | 'detail'
    /** The lists and tints otherwise than neutral, leaves blown together, a path less neatly laid. */
    tinted?: boolean
    /** Steeper swells, away from the middle of the world. */
    steep?: boolean
    /** Here and there no material, and lawn that meets itself. */
    odd?: boolean
    /** Land of the other level of weather beside it. */
    both?: boolean
    /** The materials' lists are other ones after the first frames. */
    later?: boolean
    /** The light of the sky bounced in full: between two bakes, bent normals. */
    bounced?: boolean
    /** No light from the sky but what is bounced. */
    dark?: boolean
    /** Terraces with pits in place of the lawn, seen over all, near by, or one of the pits alone; or a shore with a pond, a river and the sea. */
    banks?: keyof typeof VIEWS
    /** The turf has no material of its own. */
    bald?: boolean
    /** It rains (in a thaw: on snow); or it has rained, and what stands sheltered is wet yet. */
    wet?: 'rain' | 'after'
    /** Night, the lamps lit: those listed for each cell of ground, all of them, or the few that matter most. */
    lamps?: LampsBy
    /** As indoors, where things take no weather and no light of these lamps: the ground takes both all the same. */
    indoors?: boolean
    /** Highlights as broad as the normal turns within a pixel; the wet without its sheen. */
    sheen?: 'soft' | 'none'
    /** The water is frozen, so far (0…1). */
    ice?: number
  }
}
/** No more than the game asks for (Renderer.ts). */
const ANISOTROPY = 8
const SNOW: Record<Season, number> = { summer: 0, autumn: 0, winter: 0.85, thaw: 0.45 }

/** What the land is made of here, and what varies it: as the lawn has it in content/core/textures.json5. */
const MADE_OF = ['core:grass', 'core:dirt', 'core:stone', 'core:clover', 'core:meadow', 'core:grass_dry', 'core:sand']
const [LAWN, DIRT, STONE, SAND] = [0, 1, 2, 6]
const TINTS = [
  [0.65, 0.75, 0.38, 0.26],
  [0.96, 1, 0.69, 0.22],
  [1, 0.77, 0.35, 0.22],
]
const COLOURS = [
  [0.27, 0.5, 0.13],
  [0.35, 0.2, 0.1],
  [0.48, 0.5, 0.56],
]
const PALE = [0.72, 0.62, 0.42]

/** Lawn with a bed of earth in it and a neatly laid path across, three quads to a block, low swells under it all. */
function landOf(steep = false, odd = false): BufferGeometry {
  const [n, step, from] = [84, 1 / 3, -16]
  // (as steep as land that is still plain: `plainFirst`)
  const high = steep ? 1.15 : 0.07
  const quads = n * n
  const lists = { position: 3, normal: 3, color: 3, color2: 3, detail: 1, wetness: 2, bank: 1, groundPair: 2 }
  const data = Object.fromEntries(Object.entries(lists).map(([name, size]) => [name, new Float32Array(quads * 4 * size)])) as Record<
    keyof typeof lists,
    Float32Array
  >
  const index = new Uint32Array(quads * 6)
  // (how far inside the bed and the path a place is, in blocks)
  const bed = (x: number, z: number) => 2.2 - Math.hypot(x + 3, (z - 1) * 1.3)
  const path = (x: number) => 0.9 - Math.abs(x - 3.5)
  const share = (inside: number) => Math.min(1, Math.max(0, 0.5 + inside))
  for (let q = 0; q < quads; q++) {
    const [i, j] = [q % n, Math.floor(q / n)]
    const [mx, mz] = [from + (i + 0.5) * step, from + (j + 0.5) * step]
    const second = path(mx) > -0.6 ? STONE : bed(mx, mz) > -0.8 ? DIRT : LAWN
    // (slots of none on the left and on the right, lawn that meets itself over the trail)
    const none = odd && second === LAWN ? (mx < -5 ? 1 : mx > 6 ? 2 : 0) : 0
    const self = odd && second === LAWN && mz > 2
    for (let k = 0; k < 4; k++) {
      const [x, z] = [from + (i + (k & 1)) * step, from + (j + (k >> 1)) * step]
      const v = q * 4 + k
      const [dx, dz] = [high * Math.cos(x * 0.5) * 0.5, high * Math.cos(z * 0.4) * 0.4]
      const long = Math.hypot(dx, 1, dz)
      data.position.set([x, high * (Math.sin(x * 0.5) + Math.sin(z * 0.4)), z], v * 3)
      data.normal.set([-dx / long, 1 / long, -dz / long], v * 3)
      data.color.set(COLOURS[LAWN]!, v * 3)
      data.color2.set(COLOURS[second]!, v * 3)
      data.detail[v] = none === 1 ? -1 : LAWN
      data.groundPair.set([none === 2 ? -1 : second, second === LAWN ? (self ? 1 : 0) : share(second === STONE ? path(x) : bed(x, z))], v * 2)
    }
    index.set(
      [0, 2, 1, 1, 2, 3].map((k) => q * 4 + k),
      q * 6,
    )
  }
  const geometry = new BufferGeometry()
  for (const [name, size] of Object.entries(lists)) geometry.setAttribute(name, new BufferAttribute(data[name as keyof typeof lists], size))
  return geometry.setIndex(new BufferAttribute(index, 1))
}

/** A trail across the lawn, and where it is kept dry, on the island's map. */
function trail(u: SceneUniforms): void {
  const side = 60
  const bytes = new Uint8Array(side * side * 4)
  for (let z = 0; z < side; z++)
    for (let x = 0; x < side; x++)
      bytes.set([Math.abs(x - 30 - Math.sin(z * 0.3) * 3) < 1 ? 255 : 0, x > 33 && x < 38 && z > 26 && z < 32 ? 255 : 0], (z * side + x) * 4)
  const map = new DataTexture(bytes, side, side)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  u.fields.uFields.value = map
  u.fields.uFieldsOrigin.value = [-side / 2, -side / 2]
  u.fields.uFieldsSize.value = [side, side]
  u.fields.uFieldsPaint.value = [1, 0, 0, 0]
  u.fields.uFieldsThin.value = [0.6, 0, 0, 0]
}

/** What stands about, for its shadows alone (it is not to be seen itself): crowns and a house. */
function casters(scene: Scene): void {
  const grey = new MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  for (const [x, z, r] of [
    [1, -3, 1.3],
    [5.5, 1, 1],
    [-6, -1, 1.5],
    [8, -6, 1.8],
  ] as const) {
    const crown = new Mesh(new SphereGeometry(r, 20, 14), grey)
    crown.position.set(x + 2, 4.5, z + 3)
    crown.castShadow = true
    scene.add(crown)
  }
  const house = new Mesh(new BoxGeometry(5, 3, 4), grey)
  house.position.set(-9, 1.5, -5)
  house.castShadow = true
  scene.add(house)
}

/** Where the terraces are seen from, and what one looks at. */
const VIEWS: Record<'all' | 'close' | 'pit' | 'shore' | 'pond' | 'surf', [from: Vector3Tuple, to: Vector3Tuple]> = {
  all: [
    [0, 9, 14],
    [0, 0, 0.5],
  ],
  close: [
    [-1, 4.5, 8],
    [-0.5, 0.8, 0],
  ],
  pit: [
    [-6.5, 5.2, 3.2],
    [-6.5, 0.6, -1],
  ],
  // (with water about: another piece of land, see `terraces`)
  shore: [
    [0, 11, 14],
    [0, 2, 0.5],
  ],
  pond: [
    [-6, 6.5, 4.5],
    [-6.6, 2.5, -1.8],
  ],
  surf: [
    [5, 4.6, 9],
    [4, 1.9, 3],
  ],
}
const WATERY = ['shore', 'pond', 'surf']

/** Rain on the land: puddles, soaked earth, sand that drinks, a roof that keeps a stretch of it dry and then wet for long. */
function rain({ terrain, fields, weather }: SceneUniforms, { wet, sheen }: NonNullable<Land['more']>): void {
  weather.uWetSpecularAA.value = sheen === 'soft' ? 1 : 0
  if (sheen === 'none') weather.uWeatherDetail.value = 0
  if (!wet) return
  terrain.uWetness.value = wet === 'after' ? 0.55 : 0.9
  terrain.uWetOpen.value = wet === 'after' ? 0.25 : 0.9
  terrain.uWetShade.value = 0.9
  terrain.uRain.value = wet === 'after' ? 0 : 0.8
  terrain.uPuddles.value = 0.5
  fields.uFieldsDry.value = [0, 1, 0, 0]
}

async function start({ way, width, height, season, materials, detail = 512, shadows = true, less = false, more = {} }: Land) {
  const { renderer, scene, uniforms, sky } = await atNoon(way, width, height, shadows, less, more.lamps && 'night', more.lamps)
  if (more.dark) scene.remove(sky, ...scene.children.filter((o) => o instanceof LightProbe))
  if (!more.bounced) uniforms.gi.uGIBent.value = uniforms.gi.uGIMix.value = 0
  applyTerrainLook(uniforms, EngineConfigSchema.parse({}).render, new Color())
  const u = uniforms.terrain
  u.uSnow.value = SNOW[season]
  u.uWearSlot.value = DIRT
  u.uWearMask.value[LAWN] = 1
  u.uLitterMask.value.fill(0)
  u.uLitterMask.value[LAWN] = u.uLitterMask.value[DIRT] = 1
  if (season === 'autumn') Object.assign(u.uLitter, { value: 0.8 })
  if (season === 'autumn') uniforms.style.uFrost.value = 0.4
  trail(uniforms)
  if (more.tinted) {
    u.uLawnTint.value = [1.25, 0.8, 0.5]
    uniforms.fields.uFieldsLitter.value = [1, 0, 0, 0]
  }
  const defs = new Map(materials.map((m) => MaterialSchema.parse(m)).map((m) => [m.id, m]))
  const pictures = {
    has: (id: string) => defs.has(id),
    surface: async (id: string, size: number) => renderSurface(defs.get(id)!, size),
    tagged: (tag: string) => [...defs.values()].find((m) => m.tags?.includes(tag.slice(1)))?.id,
  }
  const lists = {
    variants: new Float32Array(MAX_SLOTS * 2),
    looks: new Float32Array(MAX_SLOTS * 4),
    soaks: new Float32Array(MAX_SLOTS),
    laid: new Float32Array(MAX_SLOTS),
  }
  lists.variants.set([3, TINTS.length], LAWN * 2)
  lists.looks.set(TINTS.flat(), 3 * 4)
  lists.soaks[SAND] = 0.14
  lists.laid[STONE] = more.tinted ? 0.5 : 1
  await new TerrainDetail(uniforms, pictures as never).build(
    { materials: [...MADE_OF], ...lists },
    { size: detail, anisotropy: ANISOTROPY, normals: more.plain !== 'normals' },
  )
  if (u.uCrustSlot.value < 0) throw new Error('the snow has no crust')
  if (u.uMudSlot.value < 0) throw new Error('the rain makes no mud')
  if (more.tinted) u.uVarietyTint.value = 0.4
  if (more.plain === 'detail') u.uDetailStrength.value = 0

  rain(uniforms, more)
  if (more.indoors) uniforms.weather.uWeatherOn.value = 0
  u.uIce.value = more.ice ?? 0
  const watery = !!more.banks && WATERY.includes(more.banks)
  if (watery) {
    const { map, origin } = shoreMaps()
    const shore = new DataTexture(map.shore!, map.sizeX, map.sizeZ)
    shore.needsUpdate = true
    Object.assign(uniforms.waterField.uShoreMap, { value: shore })
    uniforms.waterField.uHasShore.value = uniforms.waterField.uWaterMapOn.value = 1
    uniforms.waterField.uWaterMapOrigin.value = origin
    uniforms.waterField.uWaterMapSize.value = [map.sizeX, map.sizeZ]
  }

  const level = levelNow(u, uniforms.weather)
  const lay = (of: Level): Mesh => {
    const kind = (plain: boolean) => (way === 'glsl' ? landKind(uniforms, of, plain) : groundNodes(uniforms, of, plain))
    const [grass, dirt, stone] = COLOURS as [number[], number[], number[]]
    const land: Mesh<BufferGeometry, Material | Material[]> = more.banks
      ? new Mesh(terraces({ grass, dirt, stone, sand: PALE }, { grass: more.bald ? -1 : LAWN, dirt: DIRT, stone: STONE, sand: SAND }, watery), [
          kind(true),
          kind(false),
        ])
      : new Mesh(landOf(more.steep, more.odd), kind(true))
    land.frustumCulled = false
    land.receiveShadow = true
    // (the new renderer draws the sun's map before the first thing that is shaded: were that not the first of all, WebGL2 would
    // put its half-done picture away and take it up again, which no other way does)
    land.renderOrder = -1
    if (more.steep) land.position.set(3.3, 0.4, -2.7)
    scene.add(land)
    return land
  }
  lay(level)
  if (more.both) lay(level === Level.Clear ? Level.Snow : Level.Clear).position.set(18, 0.2, 0)
  if (shadows) casters(scene)
  const camera = new PerspectiveCamera(32, width / height, 1, 200)
  const [from, to] = VIEWS[more.banks ?? 'all']
  camera.position.set(...from)
  camera.lookAt(...to)
  const page = await measured(renderer, scene, camera, [width, height], (time) => void (uniforms.style.uTime.value = time))
  if (more.later) {
    await page.draw(2, 1)
    u.uVariants.value = new Float32Array(MAX_SLOTS * 2)
    u.uLaid.value = new Float32Array(MAX_SLOTS)
    u.uWearMask.value = new Float32Array(MAX_SLOTS)
  }
  return page
}

Object.assign(globalThis, { start })
