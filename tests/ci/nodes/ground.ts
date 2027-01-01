/**
 * The snow and the wet of the ground, drawn on a piece of land by the chunks of its GLSL and by the nodes; put on a page by
 * ../nodes-ground.e2e.ts. What stands round these pieces in the ground's own shader (its materials, how it is worn) is made up
 * here, alike for both; what each piece leaves is written out as plain numbers, one drawing after another.
 */
import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Data3DTexture,
  DataTexture,
  DataUtils,
  DirectionalLight,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  NoBlending,
  PerspectiveCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
  type Texture,
} from 'three'
import { attribute, float, Fn, If, positionWorld, pow, select, sin, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl'
import { NodeMaterial, type Node } from 'three/webgpu'
import { GROUND_DECLS } from '../../../src/engine/render/ground/decls'
import { forPlain, Level, withZeros, ZERO } from '../../../src/engine/render/ground/kinds'
import { GROUND_SNOW, GROUND_SNOW_LIE } from '../../../src/engine/render/ground/snow'
import { GROUND_FROST, GROUND_PUDDLES, GROUND_SHORE } from '../../../src/engine/render/ground/wet'
import { NodesBridge } from '../../../src/engine/render/nodes/bridge'
import { groundSnow, groundSnowLie, type Look as Picture } from '../../../src/engine/render/nodes/groundSnow'
import { groundFrost, groundPuddles, groundShore } from '../../../src/engine/render/nodes/groundWet'
import { tNoise } from '../../../src/engine/render/nodes/noise'
import { floatOf } from '../../../src/engine/render/nodes/uniforms'
import { createSceneUniforms, type SceneUniforms } from '../../../src/engine/render/SceneUniforms'

type F = Node<'float'>
type V3 = Node<'vec3'>
type V4 = Node<'vec4'>

/** `set`: the shared numbers by their names in the GLSL, given once the shader is made already. */
export interface Look {
  /** Level and, further right, a slope; a bank that faces the camera; land running down into the water. */
  land: 'flat' | 'bank' | 'shore'
  set?: Record<string, number | number[]>
  /** Looked at from close by, here (x, z), and from so far. */
  close?: [number, number, number]
  /** From low over the ground. */
  low?: boolean
  /** Layers on the island's map: a trail, cells cleared of snow, a roof that keeps the rain off. */
  maps?: ('trail' | 'cleared' | 'dry')[]
  prints?: boolean
  /** How high the rims round the prints stand (blocks). */
  rims?: number
  /** How open the land is to the sky is known. */
  sky?: boolean
  /** Which way the sun is; null: there is none. */
  sun?: [number, number, number] | null
  /** One of the cheaper kinds of the shader (ground/kinds.ts): of this level, for plain land. */
  level?: Level
  plain?: boolean
}
const [W, H] = [360, 240]
/** What is written out, four numbers to a drawing. */
const PARTS = [
  ['lie.x', 'lie.y', 'lie.z', 'px'],
  ['clumps', 'covered', 'shoreDamp', ''],
  ['shore.r', 'shore.g', 'shore.b', ''],
  ['rain.r', 'rain.g', 'rain.b', 'puddle'],
  ['damp', 'ripple.x', 'ripple.y', 'relief'],
  ['bump.x', 'bump.y', 'bump.z', 'drawn'],
  ['frost.r', 'frost.g', 'frost.b', ''],
  ['snow.r', 'snow.g', 'snow.b', 'factor'],
  ['slope.x', 'slope.y', 'slope.z', 'open'],
  ['dark', 'puddleLeft', 'dampLeft', ''],
  ['crust.x', 'crust.y', 'crust.z', ''],
] as const

/** Water stands this high (blocks), as the shore's map can say it. */
const WATER = 0.875
interface Corner {
  at: [number, number, number]
  normal: [number, number, number]
  wet: [number, number]
  bank: number
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
/** 1 between the two, 0 a third of a block outside of them. */
const within = (x: number, from: number, to: number) => clamp01((x - from) * 3) * clamp01((to - x) * 3)
/** `u` and `v` go over the land from left to right and from the far side to the near one, 0…1. */
const LANDS: Record<Look['land'], (u: number, v: number) => Corner> = {
  flat(u, v) {
    const [x, z] = [u * 12, v * 8]
    const up = Math.max(0, x - 8) * 0.3
    return { at: [x, 0.4 + (Math.max(0, x - 8) * up) / 2, z], normal: [-up, 1, 0], wet: [0, 0], bank: 0 }
  },
  bank(u, v) {
    const x = u * 12
    const [round, steep] = [0.4, 1.4]
    const along = v * 9.5
    let [y, z, turn, bank] = [2, along, 0, clamp01((along - 3.7) / 0.3)]
    const faceY = 2 - round * (1 - Math.cos(steep))
    const face = faceY / Math.sin(steep)
    if (along > 4) {
      turn = Math.min(steep, (along - 4) / round)
      const down = Math.min(face, Math.max(0, along - 4 - round * steep))
      ;[y, z] = [2 - round * (1 - Math.cos(turn)) - down * Math.sin(steep), 4 + round * Math.sin(turn) + down * Math.cos(steep)]
      bank = 3 - y
      const rest = along - 4 - round * steep - face
      if (rest > 0) [y, z, turn, bank] = [0, z + rest, 0, 0]
    }
    return {
      at: [x, y, z + 0.5 * Math.sin(x * 0.7)],
      normal: [-0.35 * Math.cos(x * 0.7) * Math.sin(turn), Math.cos(turn), Math.sin(turn)],
      wet: [0, 0],
      bank,
    }
  },
  shore(u, v) {
    const [x, z] = [u * 12, v * 8]
    // (steeper where it is deep)
    const over = 0.45 - z * 0.17 - Math.max(0, z - 5.5) ** 2 * 0.6
    const near = clamp01(0.5 - (over / 0.17) * 0.2)
    // (here and there it is told of another water than the map has beside it: a lower one, or one a little higher)
    const other = 0.35 * (within(x, 1.6, 2.6) + within(x, 7.8, 9.2)) - 0.1 * within(x, 4.8, 6.2)
    return { at: [x, WATER + over, z], normal: [1.7 * Math.sin(x * 1.3), 1, 0.17], wet: [-over - other, near], bank: 0 }
  },
}

function landOf(look: Look): BufferGeometry {
  const [nx, nz] = [120, 96]
  const n = (nx + 1) * (nz + 1)
  const [at, normal, wet, bank] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2), new Float32Array(n)]
  const index: number[] = []
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const [k, corner] = [j * (nx + 1) + i, LANDS[look.land](i / nx, j / nz)]
      at.set(corner.at, k * 3)
      normal.set(new Vector3(...corner.normal).normalize().toArray(), k * 3)
      wet.set(corner.wet, k * 2)
      bank[k] = corner.bank
      if (i < nx && j < nz) index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2)
    }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(at, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 3))
  geometry.setAttribute('wetness', new BufferAttribute(wet, 2))
  geometry.setAttribute('bank', new BufferAttribute(bank, 1))
  geometry.setIndex(index)
  return geometry
}

const ready = <T extends Texture>(texture: T, smooth: boolean): T => {
  texture.magFilter = texture.minFilter = smooth ? LinearFilter : NearestFilter
  texture.needsUpdate = true
  return texture
}
/** A map of the land, four bytes a column. */
function painted(w: number, h: number, smooth: boolean, at: (x: number, y: number) => number[]): DataTexture {
  const all = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) all.set(at(x, y), (y * w + x) * 4)
  return ready(new DataTexture(all, w, h), smooth)
}

/** Boots walked over this square of ground: pits with a rim round them, some deeper than others. */
const SPAN = 5
function trodden(rims: number): DataTexture {
  const n = 256
  const all = new Uint16Array(n * n * 4)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, z] = [((i + 0.5) / n) * SPAN, ((j + 0.5) / n) * SPAN]
      const [cx, cz] = [Math.round(x / 0.55), Math.round(z / 0.42)]
      const d = Math.hypot((x - cx * 0.55 - 0.05 * Math.sin(cz * 2)) / 0.1, (z - cz * 0.42) / 0.16)
      const deep = 0.05 + 0.04 * (((cx * 3 + cz * 5) % 4) / 3)
      const pressed = clamp01((1 - d) / 0.25)
      const high = -deep * pressed + rims * Math.exp(-(((d - 1.25) / 0.2) ** 2)) * (1 - pressed)
      all.set([DataUtils.toHalfFloat(high), DataUtils.toHalfFloat(d < 2 ? Math.max(pressed, 0.4 * clamp01(2 - d)) : 0), 0, 0], (j * n + i) * 4)
    }
  const texture = new DataTexture(all, n, n, RGBAFormat, HalfFloatType)
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping
  return ready(texture, true)
}

/** All shared numbers the chunks ask for, by their names. */
const named = (u: SceneUniforms): Record<string, { value: unknown }> => ({
  ...u.terrain,
  ...u.waterField,
  ...u.weather,
  ...u.noise,
  ...u.prints,
  ...u.gi,
  uTime: u.style.uTime,
  uFrost: u.style.uFrost,
  uWind: u.style.uWind,
})

function give(u: SceneUniforms, { set = {}, maps = [], prints, rims = 0.018, sky, close }: Look): void {
  // a pond, a river and the sea side by side, a pool a block higher beside them, land with no water near it, and what is off the map
  u.waterField.uShoreMap.value = painted(11, 8, false, (x) => [x === 9 ? 2 : x === 3 ? 0 : 1, x < 4 ? 85 : x < 7 ? 170 : x === 7 ? 0 : 255, 0, 255])
  u.waterField.uWaterMapOn.value = u.waterField.uHasShore.value = 1
  u.waterField.uWaterMapSize.value = [11, 8]
  const all = named(u)
  for (const [name, value] of Object.entries({ uCrustSlot: 3, uMudSlot: 4, uTime: 7.3, uSwellOffset: [1.1, 2.3], ...set })) {
    const shared = all[name]
    if (!shared) throw new Error(`no such uniform: ${name}`)
    if (shared.value instanceof Vector2) shared.value.fromArray(value as number[])
    else shared.value = value
  }
  if (maps.length) {
    // (the last column of the land is off the map)
    const inside = (x: number, z: number) => [Math.abs(z - 5.5 - (x % 3) * 0.5) < 1, x >= 3 && x < 6 && z > 1 && z < 5, x > 6 && x < 10 && z > 2 && z < 6]
    u.fields.uFields.value = painted(12, 10, true, (x, z) => [...inside(x, z).map((there) => (there ? 255 : 0)), x < 3 ? 160 : 0])
    u.fields.uFieldsOrigin.value = [-1, -1]
    u.fields.uFieldsSize.value = [12, 10]
    if (maps.includes('trail')) u.fields.uFieldsThin.value = [0.85, 0, 0, 0.5]
    if (maps.includes('cleared')) u.fields.uFieldsClear.value = [0, 1, 0, 0]
    if (maps.includes('dry')) u.fields.uFieldsDry.value = [0, 0, 1, 0]
  }
  if (prints) {
    const [x, z] = close ?? [6, 4]
    u.prints.uPrints.value = trodden(rims)
    u.prints.uPrintsAt.value = [x - SPAN * 0.4, z - SPAN * 0.6, SPAN, 256]
  }
  if (sky) {
    const seen = new Uint8Array(6 * 2 * 4 * 4)
    for (let i = 0; i < 48; i++) seen[i * 4 + 3] = [20, 70, 100, 130, 180, 255, 60, 90][(i * 5) % 8]!
    const volume = new Data3DTexture(seen, 6, 2, 4)
    u.gi.uGIA.value = ready(volume, true)
    u.gi.uGIOn.value = 1
    u.gi.uGIOrigin.value.set(-0.5, -1, -0.5)
    u.gi.uGIScale.value.set(1 / 13, 1 / 4, 1 / 9)
  }
}

/** A material that shows which slot is asked for, where and from which sides. */
const STAND_IN = `
Ground standIn(float slot, vec3 p, vec3 w) {
  float h = tNoise((p.xz * w.y + p.zy * w.x + p.xy * w.z) * 5.0 + slot * 3.0);
  return Ground(vec3(0.7 + 0.6 * h, 1.0 + 0.2 * w.x, 1.3 - 0.5 * h), h, vec3(h - 0.5, w.z * 0.4, 0.3 - h * 0.5), 0.75 + 0.25 * h);
}
#define groundOf standIn
`
function standIn(u: SceneUniforms, slot: F, p: V3, w: V3): Picture {
  const h = tNoise(u.noise.uNoise, p.xz.mul(w.y).add(p.zy.mul(w.x)).add(p.xy.mul(w.z)).mul(5).add(slot.mul(3))).toVar()
  return {
    col: vec3(h.mul(0.6).add(0.7), w.x.mul(0.2).add(1), h.mul(-0.5).add(1.3)),
    h,
    bump: vec3(h.sub(0.5), w.z.mul(0.4), h.mul(-0.5).add(0.3)),
    ao: h.mul(0.25).add(0.75),
  }
}

/** The land's own colour, relief and wear, in place of ground/blend.ts and its like. */
const ROUND = `
  float onBank = min(vBank, 1.0);
  float down = vBank - 1.0;
  vec3 triP = vWPos * 0.5;
  vec3 triW = pow(abs(normalize(vWNormal)), vec3(6.0));
  triW /= triW.x + triW.y + triW.z;
  vec2 slots = vec2(1.0, 2.0);
  float second = smoothstep(-0.2, 0.2, sin(vWPos.x * 0.9));
  Ground ground = bareGround();
  ground.h = tNoise(vWPos.xz * 3.3 + vWPos.y * 2.1 + 1.0);
  float bare = smoothstep(0.55, 0.65, tNoise(vWPos.xz * 0.8 + 3.0));
  float lawn = step(second, 0.5);
  diffuseColor.rgb *= vec3(0.32, 0.72, 0.18) * (0.7 + 0.6 * ground.h);
  float groundRelief = ground.h;
  vec3 groundBump = vec3(ground.h - 0.5, 0.2, 0.5 - bare);
  float drawnRelief = ground.h * 0.7 + 0.1;
`
/** How much of the rain the second material drinks. */
const DRINKS = 0.35

const VERTEX = `
attribute vec2 wetness; attribute float bank;
varying vec2 vWet; varying float vBank; varying vec3 vWPos; varying vec3 vWNormal; varying vec3 vGIWorld; varying vec3 vViewPosition;
void main() {
  vWet = wetness; vBank = bank; vWNormal = normal;
  vWPos = vGIWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  vViewPosition = -seen.xyz;
  gl_Position = projectionMatrix * seen;
}`
const said = (n: number, value: string) => `said[${n}] = ${value};\n`
const FRAGMENT = `
#include <common>
#include <lights_pars_begin>
varying vec3 vGIWorld; varying vec3 vViewPosition;
uniform float uGIOn; uniform highp sampler3D uGIA; uniform vec3 uGIOrigin; uniform vec3 uGIScale; uniform float uGIBias;
uniform int uPart;
${GROUND_DECLS}${STAND_IN}
void main() {
  vec4 said[${PARTS.length}];
  vec4 diffuseColor = vec4(1.0);
  ${GROUND_SNOW_LIE}
  ${said(0, 'vec4(snowLie, snowPx)')}
  ${ROUND}
  ${GROUND_SHORE}
  ${said(1, 'vec4(snowClumps, covered ? 1.0 : 0.0, shoreDamp, 0.0)')}${said(2, 'vec4(diffuseColor.rgb, 0.0)')}
  ${GROUND_PUDDLES}
  ${said(3, 'vec4(diffuseColor.rgb, puddle)')}${said(4, 'vec4(damp, rippleSlope, groundRelief)')}${said(5, 'vec4(groundBump, drawnRelief)')}
  ${GROUND_FROST}
  ${said(6, 'vec4(diffuseColor.rgb, 0.0)')}
  ${GROUND_SNOW}
  ${said(7, 'vec4(diffuseColor.rgb, snowFactor)')}${said(8, 'vec4(snowSlope, snowOpen)')}
  ${said(9, 'vec4(snowDark, puddle, damp, 0.0)')}${said(10, 'vec4(groundBump, 0.0)')}
  gl_FragColor = said[uPart];
}`

function byGlsl(u: SceneUniforms, { level = Level.Full, plain }: Look, part: { value: number }): Material {
  const code = withZeros(FRAGMENT, ZERO[level]!)
  return new ShaderMaterial({
    lights: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.lights), ...named(u), uPart: part },
    vertexShader: VERTEX,
    fragmentShader: plain ? forPlain(code) : code,
  })
}

function byNodes(u: SceneUniforms, { level = Level.Full, plain, sun }: Look, part: Node<'int'>): Material {
  const material = new NodeMaterial()
  material.fragmentNode = Fn(() => {
    const at = positionWorld.toVar()
    const normal = (varying(attribute('normal', 'vec3')) as unknown as V3).normalize().toVar()
    const wet = plain ? null : (varying(attribute('wetness', 'vec2')) as unknown as Node<'vec2'>).toVar()
    const bank = plain ? null : (varying(attribute('bank', 'float')) as unknown as F).toVar()
    const spot = { uniforms: u, level, at, normal, wet, bank }
    const lies = groundSnowLie(spot)
    const lie0 = vec4(lies.lie, lies.px).toVar()

    const n = (p: Node<'vec2'>) => tNoise(u.noise.uNoise, p)
    const triP = at.mul(0.5).toVar()
    const sides = pow(normal.abs(), vec3(6)).toVar()
    const triW = sides.div(sides.x.add(sides.y).add(sides.z)).toVar()
    const second = smoothstep(-0.2, 0.2, sin(at.x.mul(0.9))).toVar()
    const h = n(at.xz.mul(3.3).add(at.y.mul(2.1)).add(1)).toVar()
    const bare = smoothstep(0.55, 0.65, n(at.xz.mul(0.8).add(3))).toVar()
    const up = vec3(0, 1, 0)
    const color = vec3(0.32, 0.72, 0.18).mul(h.mul(0.6).add(0.7)).toVar()
    const { uMudSlot, uCrustSlot } = u.terrain

    const shore = groundShore(spot, lies, color)
    const rain = groundPuddles(spot, lies, {
      color: shore.color,
      relief: h,
      bump: vec3(h.sub(0.5), 0.2, float(0.5).sub(bare)),
      drawn: h.mul(0.7).add(0.1),
      damp: shore.damp,
      soak: second.mul(DRINKS),
      bare,
      lawn: step(second, 0.5),
      mud: () => standIn(u, floatOf(uMudSlot), triP, up),
    })
    const frost = groundFrost(spot, lies, rain.color)
    const snow = groundSnow(spot, lies, {
      ...rain,
      color: frost,
      sun: sun === null ? up : vec3(...sunOf(sun).toArray()),
      crust: () => standIn(u, floatOf(uCrustSlot), triP, bank ? (select(bank.min(1).greaterThan(0.5), triW, up) as unknown as V3).toVar() : up),
    })
    const parts: V4[] = [
      lie0,
      vec4(lies.clumps, select(lies.covered, float(1), float(0)), shore.damp, 0),
      vec4(shore.color, 0),
      vec4(rain.color, rain.puddle),
      vec4(rain.damp, rain.ripple, rain.relief),
      vec4(rain.bump, rain.drawn),
      vec4(frost, 0),
      vec4(snow.color, snow.factor),
      vec4(snow.slope, snow.open),
      vec4(snow.dark, snow.puddle, snow.damp, 0),
      vec4(snow.bump, 0),
    ]
    const out = vec4(0).toVar()
    for (const [i, numbers] of parts.entries()) If(part.equal(i), () => void out.assign(numbers))
    return out
  })() as unknown as V4
  return material
}

const sunOf = (way: Look['sun']) => new Vector3(...(way ?? [0.5, 0.45, 0.6])).normalize()

/** What was drawn, a list of numbers for each part, and how long the shader's text is. */
function draw(look: Look, nodes: boolean): { parts: Float32Array[]; code: number } {
  const renderer = new WebGLRenderer({ antialias: false })
  renderer.setClearColor(0, 0)
  const uniforms = createSceneUniforms()
  uniforms.terrain.uSoaks.value[2] = DRINKS
  const which = uniform(0, 'int')
  if (nodes) new NodesBridge(renderer).install()
  const material = nodes ? byNodes(uniforms, look, which as unknown as Node<'int'>) : byGlsl(uniforms, look, which as unknown as { value: number })
  material.blending = NoBlending
  const scene = new Scene().add(new Mesh(landOf(look), material))
  if (look.sun !== null) {
    const sun = new DirectionalLight(0xffffff, 2)
    sun.position.copy(sunOf(look.sun))
    scene.add(sun)
  }
  const camera = new PerspectiveCamera(30, W / H, 0.1, 100)
  const [x, z, far] = look.close ?? [6, 4.4, 17]
  const y = LANDS[look.land](x / 12, z / (look.land === 'bank' ? 9.5 : 8)).at[1]
  camera.position.set(x + far * 0.12, y + far * (look.low ? 0.2 : 0.62), z + far * 0.7)
  camera.lookAt(x, y, z)
  const picture = new WebGLRenderTarget(W, H, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter })
  renderer.setRenderTarget(picture)
  // (first as the numbers are by themselves: what is given later has to reach a shader made already)
  renderer.render(scene, camera)
  give(uniforms, look)
  const parts = PARTS.map((_, i) => {
    which.value = i
    renderer.render(scene, camera)
    const out = new Float32Array(W * H * 4)
    renderer.readRenderTargetPixels(picture, 0, 0, W, H, out)
    return out
  })
  const gl = renderer.getContext()
  const program = renderer.info.programs![0] as unknown as { fragmentShader: WebGLShader }
  const code = gl.getShaderSource(program.fragmentShader)!.length
  renderer.dispose()
  renderer.forceContextLoss()
  return { parts, code }
}

/** One of the pictures to be looked at: the colour the ground has in the end. */
function show(pixels: Float32Array): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const [to, data] = [canvas.getContext('2d')!, new ImageData(W, H)]
  for (let i = 0; i < W * H; i++) {
    const from = ((H - 1 - Math.floor(i / W)) * W + (i % W)) * 4
    for (let k = 0; k < 3; k++) data.data[i * 4 + k] = 255 * Math.pow(clamp01(pixels[from + k]!), 1 / 2.2)
    data.data[i * 4 + 3] = 255
  }
  to.putImageData(data, 0, 0)
  return canvas.toDataURL()
}

export interface Told {
  /** The furthest two numbers are apart anywhere, on average, and the share of the pixels where they are more than a hair apart. */
  most: number
  mean: number
  off: number
  /** How far the GLSL's own numbers go from the least to the greatest. */
  range: number
}
/** A hair: what the rounding of two texts of one sum may come to. */
const HAIR = 1e-3

/** Every number each piece leaves, by the GLSL and by the nodes. */
function compare(look: Look): { told: Record<string, Told>; bare: number; code: number[]; pictures: string[] } {
  const [glsl, nodes] = [draw(look, false), draw(look, true)]
  const told: Record<string, Told> = {}
  for (const [i, names] of PARTS.entries())
    for (const [k, name] of names.entries()) {
      if (!name) continue
      let [most, sum, off, least, greatest] = [0, 0, 0, Infinity, -Infinity]
      const [a, b] = [glsl.parts[i]!, nodes.parts[i]!]
      for (let p = k; p < a.length; p += 4) {
        // (what is not a number is as far off as can be)
        const [x, y] = [a[p]!, b[p]!]
        const apart = Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) : Infinity
        most = Math.max(most, apart)
        sum += apart
        if (apart > HAIR) off++
        least = Math.min(least, x)
        greatest = Math.max(greatest, x)
      }
      told[name] = { most, mean: sum / (W * H), off: off / (W * H), range: greatest - least }
    }
  // where the snow counts as whole, and is not
  let bare = 0
  for (let p = 0; p < glsl.parts[1]!.length; p += 4) if (glsl.parts[1]![p + 1]! > 0.5 && glsl.parts[7]![p + 3]! < 0.999) bare++
  return { told, bare, code: [glsl.code, nodes.code], pictures: [show(glsl.parts[7]!), show(nodes.parts[7]!)] }
}

Object.assign(globalThis, { compare })
