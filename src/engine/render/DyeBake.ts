/**
 * Dyes the picture of a skinned character once, when somebody comes who wears those colours: its body is drawn spread out
 * flat, as the picture lies on it, so that every texel knows where on the body it is. The formula is the one of
 * `models/skinDye.ts`, on the graphics card. The picture stays as long as those who wear it; a frame costs nothing more.
 */
import {
  ClampToEdgeWrapping,
  Color,
  DataArrayTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type BufferGeometry,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { DYE_CHANNELS, type ModelDef } from '../models/defs'
import { MARK_TILE } from '../models/markDefs'
import type { LaidMark } from '../models/marks'
import { APART, ASIDE, BLUSH, OUTLINED, toLab, type Dyer, type DyedPicture, type DyeRule } from '../models/skinDye'
import { LIGHTNESS, spotOf } from '../models/skinKinds'
import { patternUrl, type Pattern } from '../ui/patterns'
import { createLogger } from '../util/log'
import { markGlsl, markUniforms, tellMarks } from './markBake'
import { PATCH_GLSL, patchUniforms, tellPatches } from './patchBake'
import { named } from './renderStats'

const log = createLogger('dyes')

/** Surfaces a model can have, for the shader's sake. Two vectors each and a quarter of one with the marks (`markBake.ts`): 181 of the 224 every card has are taken with the patches (dye-bake.test.ts counts them). */
export const MOST_SURFACES = 48
/** How far (texels) the dyed pieces of the picture run out over their edges, for its smaller copies. */
export const PADDING = 8
/** Pixels of a pattern's tile (and of a mark's). */
const TILE = MARK_TILE
/** What the finishes look like on a body (its file's units, about 1.9 tall): a pattern's tile and how many times that a small and a large one is, threads to a unit, how much they show. */
const CLOTH = { tile: 0.3, sizes: { small: 0.6, large: 1.8 }, threads: 20, weave: 0.1, pattern: 0.67 } as const
const WEAVES = ['', 'rib', 'twill', 'basket']
const FAR = 1e6
const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))

const SPREAD = /* glsl */ `
varying vec3 vAt, vTurned;
void main() {
  vAt = position;
  vTurned = normal;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 3.0;
}`

/** The file's picture where a texel of the dyed one (`uSize`) is: the tiny one may be in its place (`models/pictures.ts`). */
const IN_PLACE = 'texelFetch(uMap, ivec2(gl_FragCoord.xy * (vec2(textureSize(uMap, 0)) / uSize)), 0)'

const DYE = /* glsl */ `
precision highp sampler2DArray;
uniform highp sampler2D uMap;
uniform vec2 uSize;
uniform sampler2DArray uTiles;
uniform int uCount;
/** Of every surface: its colour (0…255) and from what height; to what height, how far to the sides, from where to the front; its channel (−1: not dyed). */
uniform vec4 uSurface[${MOST_SURFACES}], uPlace[${MOST_SURFACES}];
/** Of every channel, in OKLab: its mean colour and what it becomes; x: its pattern's tile (−1: none), y: its weave, z: how it shimmers, w: how large the tile is. */
uniform vec3 uRef[${DYE_CHANNELS.length}], uTo[${DYE_CHANNELS.length}];
uniform vec4 uFinish[${DYE_CHANNELS.length}];
/** The eyes that are in the picture, before \`uEyeFront\`. */
uniform vec4 uEyeR, uEyeL;
uniform float uEyeFront;
varying vec3 vAt, vTurned;

vec3 toBytes(vec3 c) {
  return 255.0 * mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 toLab(vec3 c) {
  vec3 lms = pow(max(vec3(0.0), vec3(
    dot(c, vec3(0.4122214708, 0.5363325363, 0.0514459929)),
    dot(c, vec3(0.2119034982, 0.6806995451, 0.1073969566)),
    dot(c, vec3(0.0883024619, 0.2817188376, 0.6299787005)))), vec3(1.0 / 3.0));
  return vec3(
    dot(lms, vec3(0.2104542553, 0.793617785, -0.0040720468)),
    dot(lms, vec3(1.9779984951, -2.428592205, 0.4505937099)),
    dot(lms, vec3(0.0259040371, 0.7827717662, -0.808675766)));
}
vec3 fromLab(vec3 c) {
  vec3 lms = vec3(
    c.x + 0.3963377774 * c.y + 0.2158037573 * c.z,
    c.x - 0.1055613458 * c.y - 0.0638541728 * c.z,
    c.x - 0.0894841775 * c.y - 1.291485548 * c.z);
  lms *= lms * lms;
  return clamp(vec3(
    dot(lms, vec3(4.0767416621, -3.3077115913, 0.2309699292)),
    dot(lms, vec3(-1.2684380046, 2.6097574011, -0.3413193965)),
    dot(lms, vec3(-0.0041960863, -0.7034186147, 1.707614701))), 0.0, 1.0);
}
/** \`shareOf\` and \`dyed\` of models/skinDye.ts. */
float shareOf(float least, float gap, float between) {
  return smoothstep(${f(APART)}, 1.0, (least + 0.5) / (gap + 0.5)) * (1.0 - smoothstep(${f(ASIDE[0])}, ${f(ASIDE[1])}, (least + gap) / (between + 0.5)));
}
vec3 dyed(vec3 own, vec3 ref, vec3 to, float blushes) {
  float l = own.x;
  bool under = l < ref.x;
  float off = abs(l - ref.x);
  float room = max(1e-3, under ? ref.x : 1.0 - ref.x);
  float left = under ? to.x : 1.0 - to.x;
  float more = min(0.0, left - room) + (under ? max(0.0, left - room) * smoothstep(${f(OUTLINED[1])}, ${f(OUTLINED[0])}, ref.x) : 0.0);
  float moved = off + more * pow(off / room, more < 0.0 ? min(2.0, room / -more) : 2.0);
  float now = under ? to.x - moved : to.x + moved;
  vec2 hue = to.yz * (now < to.x ? now / max(1e-3, to.x) : (1.0 - now) / max(1e-3, 1.0 - to.x));
  return vec3(now, hue.x + blushes * max(0.0, own.y - ref.y * l / max(1e-3, ref.x) - ${f(BLUSH.from)}) * ${f(BLUSH.kept)}, hue.y);
}
/** What a finish lays over its colour, on the side of the body it faces. */
vec3 finished(vec3 color, vec4 finish) {
  vec3 side = abs(vTurned);
  vec2 cloth = side.y > max(side.x, side.z) ? vAt.xz : side.x > side.z ? vAt.zy : vAt.xy;
  if (finish.y > 0.5) {
    vec2 yarn = cloth * ${f(CLOTH.threads * Math.PI * 2)};
    vec2 phase = finish.y < 1.5 ? vec2(yarn.x, 0.0) : finish.y < 2.5 ? vec2(yarn.x - yarn.y, 0.0) : 0.75 * yarn;
    color *= 1.0 + ${f(CLOTH.weave)} * cos(phase.x) * cos(phase.y);
  }
  if (finish.x > -0.5) color = mix(color, vec3(1.0), texture(uTiles, vec3(cloth / finish.w, finish.x)).r * ${f(CLOTH.pattern)});
  float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
  if (finish.z > 1.5) color = mix(color, mix(vec3(0.32, 0.92, 0.89), vec3(0.94, 0.47, 0.96), 0.5 + 0.5 * sin(vAt.y * 8.0 + cloth.x * 3.0)) * (0.3 + light), 0.4);
  else if (finish.z > 0.5) color += vec3(0.2) * pow(max(0.0, sin((cloth.x * 0.8 + cloth.y * 0.6) * 9.0)), 12.0);
  return color;
}
float gapOf(vec3 off) {
  float grey = (off.r + off.g + off.b) / 3.0;
  vec3 hue = off - grey;
  return sqrt(dot(hue, hue) + 3.0 * grey * grey * ${f(LIGHTNESS)});
}
float inEye(vec4 eye) {
  return 1.0 - smoothstep(0.92, 1.05, length((vAt.xy - eye.xy) / eye.zw));
}
${markGlsl(MOST_SURFACES)}
${PATCH_GLSL}
/** A spot of the picture dyed; w: 1, or 0.5: it is on the body, but as it was. \`nearest\`: the surface it is of. */
vec4 dyedSpot(vec4 own, out int nearest) {
  nearest = -1;
  vec3 bytes = toBytes(own.rgb);
  float gaps[${MOST_SURFACES}];
  float least = ${f(FAR)};
  for (int i = 0; i < uCount; i++) {
    vec4 s = uSurface[i], p = uPlace[i];
    gaps[i] = ${f(FAR)};
    if (vAt.y < s.w || vAt.y > p.x || abs(vAt.x) > p.y || vAt.z < p.z) continue;
    gaps[i] = gapOf(bytes - s.rgb);
    if (gaps[i] >= least) continue;
    least = gaps[i];
    nearest = i;
  }
  if (nearest < 0) return vec4(own.rgb, 0.5);
  float all = 0.0, some = 0.0;
  vec3 lab = toLab(own.rgb), sum = vec3(0.0);
  for (int i = 0; i < uCount; i++) {
    float share = i == nearest ? 1.0 : gaps[i] >= ${f(FAR)} ? 0.0 : shareOf(least, gaps[i], gapOf(uSurface[i].rgb - uSurface[nearest].rgb));
    if (share <= 0.0) continue;
    // (two of one colour in one place: the first has it)
    bool second = false;
    for (int j = 0; j < i; j++) second = second || (gaps[j] < ${f(FAR)} && uSurface[j].rgb == uSurface[i].rgb);
    if (second) continue;
    int channel = int(uPlace[i].w);
    vec3 as = own.rgb;
    if (channel >= 0) {
      as = finished(fromLab(dyed(lab, uRef[channel], uTo[channel], ${BLUSH.on.map((c) => `channel == ${DYE_CHANNELS.indexOf(c)}`).join(' || ')} ? 1.0 : 0.0)), uFinish[channel]);
      some += share;
    }
    sum += as * share;
    all += share;
  }
  float eye = vAt.z > uEyeFront ? max(inEye(uEyeR), inEye(uEyeL)) : 0.0;
  return some > 0.0 && eye < 1.0 ? vec4(mix(sum / all, own.rgb, eye), 1.0) : vec4(own.rgb, 0.5);
}
void main() {
  int nearest;
  vec2 fine = fwidth(vAt.xy);
  vec4 spot = dyedSpot(${IN_PLACE}, nearest);
  if (uMarkCount > 0 && nearest >= 0 && uMarkBare[nearest >> 2][nearest & 3] >= 0.0) {
    bool touched = false;
    vec3 color = marked(spot.rgb, bareOf(nearest), vAt, vTurned, clamp(0.5 * length(fine), 1e-4, 0.02), touched);
    if (touched) spot = vec4(color, 1.0);
  }
  gl_FragColor = patched(spot);
}`

const FLAT = /* glsl */ `void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`

/** The dyed pieces over the file's picture, run out over their edges; what was not dyed is the file's own to the last bit. */
const EDGES = /* glsl */ `
uniform highp sampler2D uMap, uDyed;
uniform vec2 uSize;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uDyed, 0) - 1;
  vec4 own = ${IN_PLACE};
  vec4 here = texelFetch(uDyed, at, 0);
  for (int r = 1; r <= ${PADDING} && here.a < 0.25; r++)
    for (int k = 0; k < 8 * r && here.a < 0.25; k++) {
      int side = k / (2 * r), along = k % (2 * r) - r;
      ivec2 to = side == 0 ? ivec2(along, -r) : side == 1 ? ivec2(r, along) : side == 2 ? ivec2(-along, r) : ivec2(-r, -along);
      here = texelFetch(uDyed, clamp(at + to, ivec2(0), last), 0);
    }
  gl_FragColor = vec4(here.a > 0.75 ? here.rgb : own.rgb, own.a);
}`

const drawnBy = (vertexShader: string, fragmentShader: string, uniforms: ShaderMaterial['uniforms']) =>
  new ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: DoubleSide, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false })

/** A dyed picture there is, and what it takes to draw it again. */
interface Dyed {
  readonly geometry: BufferGeometry
  readonly map: Texture
  readonly def: NonNullable<ModelDef['skinned']>
  readonly rules: readonly DyeRule[]
  readonly marks: readonly LaidMark[]
  readonly target: WebGLRenderTarget
  readonly tiles: Texture | null
  /** The marks' tiles. */
  readonly drawings: Texture | null
}

const many = <T>(n: number, one: () => T): T[] => Array.from({ length: n }, one)

export class DyeBake implements Dyer {
  private readonly body = drawnBy(SPREAD, DYE, {
    uMap: { value: null },
    uSize: { value: new Vector2() },
    uTiles: { value: null },
    uCount: { value: 0 },
    uSurface: { value: many(MOST_SURFACES, () => new Vector4()) },
    uPlace: { value: many(MOST_SURFACES, () => new Vector4()) },
    uRef: { value: many(DYE_CHANNELS.length, () => new Vector3()) },
    uTo: { value: many(DYE_CHANNELS.length, () => new Vector3()) },
    uFinish: { value: many(DYE_CHANNELS.length, () => new Vector4()) },
    uEyeR: { value: new Vector4(0, 0, 1, 1) },
    uEyeL: { value: new Vector4(0, 0, 1, 1) },
    uEyeFront: { value: FAR },
    ...markUniforms(MOST_SURFACES),
    ...patchUniforms(),
  })
  private readonly edges = drawnBy(FLAT, EDGES, { uMap: { value: null }, uDyed: { value: null }, uSize: { value: new Vector2() } })
  private readonly page = new PlaneGeometry(1, 1)
  private readonly mesh = new Mesh<BufferGeometry, ShaderMaterial>(this.page, this.edges)
  /** The body's corners, under it: a piece of the picture smaller than a texel has nothing else to be seen by. */
  private readonly corners = new Points<BufferGeometry, ShaderMaterial>(this.page, this.body)
  private readonly scene = new Scene()
  private readonly camera = new OrthographicCamera()
  private readonly tiles = new Map<Pattern, Promise<Uint8Array | null>>()
  private linked: Promise<unknown> | null = null
  /** Every picture there is: they are lost with the graphics card's memory, and drawn again. */
  private readonly pictures = new Set<Dyed>()
  /** What was in the memory that is lost is let go of now: the card that comes back knows nothing of it. */
  private readonly lost = () => {
    for (const p of this.pictures) {
      p.target.dispose()
      p.tiles?.dispose()
      p.drawings?.dispose()
    }
  }
  private readonly again = () => {
    for (const p of this.pictures) this.draw(p)
  }

  constructor(private readonly renderer: WebGLRenderer) {
    this.mesh.frustumCulled = this.corners.frustumCulled = false
    this.corners.renderOrder = -1
    this.scene.add(this.mesh, this.corners)
    // (after three's own, which is there since the renderer was made)
    renderer.domElement.addEventListener('webglcontextlost', this.lost)
    renderer.domElement.addEventListener('webglcontextrestored', this.again)
  }

  async ready(rules: readonly DyeRule[]): Promise<void> {
    this.linked ??= this.link()
    await Promise.all([this.linked, ...patternsOf(rules).map((p) => this.tile(p))])
    for (const p of patternsOf(rules)) this.pixels.set(p, (await this.tile(p)) ?? new Uint8Array(TILE * TILE))
  }
  /** Tiles that have come. */
  private readonly pixels = new Map<Pattern, Uint8Array>()

  dye(
    geometry: BufferGeometry,
    map: Texture,
    { width, height }: Readonly<{ width: number; height: number }>,
    def: NonNullable<ModelDef['skinned']>,
    rules: readonly DyeRule[],
    marks: readonly LaidMark[] = [],
  ): DyedPicture {
    const target = named(
      new WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: true, minFilter: map.minFilter, magFilter: map.magFilter }),
      'dye',
    )
    const { texture } = target
    Object.assign(texture, { colorSpace: SRGBColorSpace, wrapS: map.wrapS, wrapT: map.wrapT, anisotropy: map.anisotropy })
    const patterns = patternsOf(rules)
    const tiles = patterns.length ? sheetOf(patterns.map((p) => this.pixels.get(p)!)) : null
    const drawings = marks.length ? sheetOf(marks.map((m) => m.tile)) : null
    const picture: Dyed = { geometry, map, def, rules, marks, target, tiles, drawings }
    this.draw(picture)
    this.pictures.add(picture)
    return {
      texture,
      draw: (size) => {
        if (size) target.setSize(size.width, size.height)
        this.draw(picture)
      },
      dispose: () => {
        this.pictures.delete(picture)
        tiles?.dispose()
        drawings?.dispose()
        target.dispose()
      },
    }
  }

  dispose(): void {
    this.renderer.domElement.removeEventListener('webglcontextlost', this.lost)
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.again)
    this.pictures.clear()
    for (const thing of [this.body, this.edges, this.page]) thing.dispose()
  }

  private draw({ geometry, map, def, rules, marks, target, tiles, drawings }: Dyed): void {
    const { renderer: r, body, edges } = this
    // (a card that is lost has nothing to draw into; `again` draws it once it is back)
    if (r.getContext().isContextLost()) return
    const spread = new WebGLRenderTarget(target.width, target.height, {
      depthBuffer: false,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      colorSpace: SRGBColorSpace,
    })
    tell(body.uniforms, def, rules)
    // (on the tiny one a mark would stand in a square of colours run together: it comes with the whole one)
    const now = (map.image ?? map.userData.size) as { width: number } | undefined
    tellMarks(body.uniforms, def, rules, now && now.width < target.width ? [] : marks, drawings)
    body.uniforms.uMap!.value = edges.uniforms.uMap!.value = map
    for (const { uniforms } of [body, edges]) (uniforms.uSize!.value as Vector2).set(target.width, target.height)
    body.uniforms.uTiles!.value = tiles
    edges.uniforms.uDyed!.value = spread.texture
    const before = r.getRenderTarget()
    const { autoClear } = r
    const alpha = r.getClearAlpha()
    const color = r.getClearColor(new Color())
    const info = { calls: r.info.render.calls, triangles: r.info.render.triangles }
    r.autoClear = true
    r.setClearColor(0x000000, 0)
    for (const [to, shape, material] of [
      [spread, geometry, body],
      [target, this.page, edges],
    ] as const) {
      this.mesh.geometry = this.corners.geometry = shape
      this.corners.visible = material === body
      this.mesh.material = material
      r.setRenderTarget(to)
      r.render(this.scene, this.camera)
    }
    r.setRenderTarget(before)
    r.setClearColor(color, alpha)
    r.autoClear = autoClear
    Object.assign(r.info.render, info)
    this.mesh.geometry = this.corners.geometry = this.page
    for (const u of [body.uniforms.uMap!, body.uniforms.uTiles!, body.uniforms.uMarks!, edges.uniforms.uMap!, edges.uniforms.uDyed!]) u.value = null
    spread.dispose()
  }

  /** The programs, made in the background: the first one dyed does not stop the picture. */
  private async link(): Promise<void> {
    const target = new WebGLRenderTarget(1, 1, { depthBuffer: false, colorSpace: SRGBColorSpace })
    const before = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(target)
    const both = [this.body, this.edges].map((material) => {
      this.mesh.material = material
      return this.renderer.compileAsync(this.mesh, this.camera, this.scene)
    })
    this.renderer.setRenderTarget(before)
    await Promise.all(both)
    target.dispose()
  }

  private tile(p: Pattern): Promise<Uint8Array | null> {
    let coming = this.tiles.get(p)
    if (!coming) this.tiles.set(p, (coming = drawTile(p)))
    return coming
  }
}

/** Tiles of `TILE`² bytes, one after another. */
function sheetOf(tiles: readonly Uint8Array[]): DataArrayTexture {
  const data = new Uint8Array(TILE * TILE * tiles.length)
  tiles.forEach((tile, i) => data.set(tile, i * TILE * TILE))
  const sheet = new DataArrayTexture(data, TILE, TILE, tiles.length)
  Object.assign(sheet, {
    format: RedFormat,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    wrapR: ClampToEdgeWrapping,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    unpackAlignment: 1,
    needsUpdate: true,
  })
  return sheet
}

const patternsOf = (rules: readonly DyeRule[]): Pattern[] => [
  ...new Set(rules.flatMap(({ finish }) => (finish?.quality === 'patterned' ? [finish.pattern] : []))),
]

/** Tell the shader what the model's surfaces are and what becomes of them. */
function tell(u: ShaderMaterial['uniforms'], def: NonNullable<ModelDef['skinned']>, rules: readonly DyeRule[]): void {
  const surfaces = (def.surfaces ?? []).slice(0, MOST_SURFACES)
  const far = (n: number) => Math.min(FAR, Math.max(-FAR, n))
  u.uCount!.value = surfaces.length
  surfaces.forEach((s, i) => {
    const spot = spotOf(s)
    const channel = rules.some((d) => d.channel === s.dye) ? DYE_CHANNELS.indexOf(s.dye!) : -1
    ;(u.uSurface!.value as Vector4[])[i]!.set(...(spot.rgb as [number, number, number]), far(spot.from))
    ;(u.uPlace!.value as Vector4[])[i]!.set(far(spot.to), far(spot.within), far(spot.front), channel)
  })
  const patterns = patternsOf(rules)
  tellPatches(u, def, rules, patterns)
  for (const { channel, ref, to, finish } of rules) {
    const i = (DYE_CHANNELS as readonly string[]).indexOf(channel)
    if (i < 0) continue
    ;(u.uRef!.value as Vector3[])[i]!.set(...(toLab(ref) as [number, number, number]))
    ;(u.uTo!.value as Vector3[])[i]!.set(...(toLab(to) as [number, number, number]))
    const tile = finish?.quality === 'patterned' ? patterns.indexOf(finish.pattern) : -1
    const size = CLOTH.tile * ((finish?.quality === 'patterned' && finish.size && CLOTH.sizes[finish.size]) || 1)
    ;(u.uFinish!.value as Vector4[])[i]!.set(tile, WEAVES.indexOf(finish?.weave ?? ''), ['whimsical', 'mythical'].indexOf(finish?.quality ?? '') + 1, size)
  }
  // (eyes the game draws leave bare skin in the picture)
  const painted = def.eyes && !def.eyes.drawn ? def.eyes : null
  u.uEyeFront!.value = painted?.front ?? FAR
  if (painted)
    for (const [name, at] of [
      ['uEyeR', painted.right],
      ['uEyeL', painted.left],
    ] as const)
      (u[name]!.value as Vector4).set(...at, ...painted.size)
}

/** How much of the motif there is at each pixel of a pattern's tile (0…255). */
async function drawTile(p: Pattern): Promise<Uint8Array | null> {
  try {
    const image = new Image()
    image.src = patternUrl(p, 'white').slice(5, -2)
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = TILE
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    g.drawImage(image, 0, 0, TILE, TILE)
    const { data } = g.getImageData(0, 0, TILE, TILE)
    return Uint8Array.from({ length: TILE * TILE }, (_, i) => data[i * 4 + 3]!)
  } catch (e) {
    log.warn(`pattern "${p}":`, e)
    return null
  }
}
