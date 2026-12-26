import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  Color,
  DynamicDrawUsage,
  FramebufferTexture,
  GLSL3,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  RawShaderMaterial,
  Scene,
  Uniform,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three'
import type { EngineConfig } from '../engineConfig'
import { named } from './renderStats'
import { GLASS_MAX, GLASS_STRIDE } from './glassShapes'

type GlassConfig = EngineConfig['fx']['glass']

/** The frosted copy is this many times smaller than the picture. */
const FROST_DOWN = 4
/** …and the wide one, for windows, this many times smaller than the frosted one. */
const WIDE_DOWN = 4

const FULL_VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** A blur of 13 bilinear taps `uSpread` texels apart: once from the picture into a small copy, once more over that. */
const FROST_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uScene;
uniform vec2 uTexel;
uniform float uSpread;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 s = uTexel * uSpread;
  vec3 c = texture(uScene, vUv).rgb * 0.16;
  c += (texture(uScene, vUv + vec2(s.x, 0.0)).rgb + texture(uScene, vUv - vec2(s.x, 0.0)).rgb
      + texture(uScene, vUv + vec2(0.0, s.y)).rgb + texture(uScene, vUv - vec2(0.0, s.y)).rgb) * 0.09;
  c += (texture(uScene, vUv + s).rgb + texture(uScene, vUv - s).rgb
      + texture(uScene, vUv + vec2(s.x, -s.y)).rgb + texture(uScene, vUv + vec2(-s.x, s.y)).rgb) * 0.06;
  c += (texture(uScene, vUv + vec2(2.0 * s.x, 0.0)).rgb + texture(uScene, vUv - vec2(2.0 * s.x, 0.0)).rgb
      + texture(uScene, vUv + vec2(0.0, 2.0 * s.y)).rgb + texture(uScene, vUv - vec2(0.0, 2.0 * s.y)).rgb) * 0.06;
  outColor = vec4(c, 1.0);
}`

const blurTarget = (name: string) => named(new WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }), name)

/** One quad per shape, turned with it (a pixel wider for the anti-aliased edge); positions in buffer pixels. */
const GLASS_VERT = /* glsl */ `
in vec3 position;
in vec4 aShape;
in vec4 aLook;
uniform vec2 uSize;
out vec2 vPix;
flat out vec4 vShape;
flat out vec4 vLook;
void main() {
  float c = cos(aLook.z), s = sin(aLook.z);
  vec2 local = position.xy * (aShape.zw + 2.0);
  vec2 pix = aShape.xy + mat2(c, s, -s, c) * local;
  vPix = pix;
  vShape = aShape;
  vLook = aLook;
  gl_Position = vec4(pix / uSize * 2.0 - 1.0, 0.0, 1.0);
}`

/**
 * The lens. Within `uDepth` px of the rim the surface curves down (a quarter circle), the rest is
 * flat: there what is behind is only frosted, in the band it is drawn from up to `uRefract × uDepth`
 * px further in and clearer, each colour a little differently (dispersion). Milk (`uTint`) lies in
 * it, more over a dark ground: it is never darker than `uFloor`. A window's (`pane`) shows only the wide blur, with milk and
 * floor of its own (`uPane`). Light from `uLight` draws a
 * bright line along the rim facing it, a weaker one opposite, and a cool shade inside the far rim.
 */
const GLASS_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uFrost;
uniform sampler2D uWide;
uniform vec2 uSize;
uniform float uDepth, uRefract, uDisperse, uFrostAmount, uVivid, uFloor, uShine, uRim, uScale;
uniform vec4 uTint;
uniform vec2 uPane;
uniform vec2 uLight;
in vec2 vPix;
flat in vec4 vShape;
flat in vec4 vLook;
out vec4 outColor;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

const vec3 LUMA = vec3(0.299, 0.587, 0.114);

void main() {
  // into the shape's own frame (it may be turned)
  mat2 turn = mat2(cos(vLook.z), sin(vLook.z), -sin(vLook.z), cos(vLook.z));
  vec2 p = (vPix - vShape.xy) * turn;
  vec2 b = vShape.zw;
  float r = vLook.x;
  float opacity = vLook.y;
  bool pane = vLook.w > 0.5;
  float d = box(p, b, r);
  if (d > 0.5) discard;
  // outward normal of the shape (the distance field's slope)
  vec2 e = vec2(0.75, 0.0);
  vec2 n = vec2(box(p + e.xy, b, r) - box(p - e.xy, b, r), box(p + e.yx, b, r) - box(p - e.yx, b, r));
  n = turn * (n / max(length(n), 1e-4));
  // the curved band: the depth, but never past the middle
  float band = max(1.0, min(uDepth, min(b.x, b.y)));
  float x = clamp(1.0 + d / band, 0.0, 1.0);
  // 0 where the pane is flat, 1 at the rim, where it is steepest
  float slope = 1.0 - sqrt(max(0.0, 1.0 - x * x));
  vec2 bend = -n * slope * uRefract * uDepth / uSize;
  vec2 uv = vPix / uSize;
  vec2 ur = uv + bend * (1.0 + uDisperse);
  vec2 ug = uv + bend;
  vec2 ub = uv + bend * (1.0 - uDisperse);
  vec3 sharp = vec3(texture(uScene, ur).r, texture(uScene, ug).g, texture(uScene, ub).b);
  vec3 soft = pane ? texture(uWide, uv).rgb : vec3(texture(uFrost, ur).r, texture(uFrost, ug).g, texture(uFrost, ub).b);
  vec3 col = mix(sharp, soft, uFrostAmount * (1.0 - 0.85 * smoothstep(0.05, 0.6, slope)));
  col = max(mix(vec3(dot(col, LUMA)), col, uVivid), 0.0);
  // the milk: a little over a bright ground, as much as the floor asks for over a dark one; thinner at the rim
  float ground = dot(soft, LUMA);
  float need = ((pane ? uPane.y : uFloor) - ground) / max(dot(uTint.rgb, LUMA) - ground, 0.05);
  col = mix(col, uTint.rgb, clamp(max(pane ? uPane.x : uTint.a, need), 0.0, 1.0) * (1.0 - 0.55 * slope));
  // the light on the rim: a line a pixel and a half wide, a soft glow inside it, a cool shade across from it
  float facing = dot(n, uLight);
  float line = 1.0 - smoothstep(0.6 * uScale, 1.9 * uScale, -d);
  float lit = max(facing, 0.0);
  float far = max(-facing, 0.0);
  col = mix(col, vec3(0.30, 0.42, 0.58), uRim * slope * (0.35 + 0.65 * far));
  col += uShine * 0.35 * slope * lit * lit;
  col = mix(col, vec3(1.0), uShine * line * (0.25 + 0.75 * max(lit * lit, 0.6 * far * far)));
  outColor = vec4(col, clamp(0.5 - d, 0.0, 1.0) * opacity);
}`

/**
 * Liquid glass over the finished picture (any pipeline): the frame on screen is copied into a
 * texture on the GPU (no read back), a small frosted copy is made of it in two blurs, and every shape is drawn
 * as a lens of that copy straight onto the screen. Costs nothing while no shape shows.
 */
export class GlassPass {
  /** Shapes for this frame (`GLASS_STRIDE` floats each, see `packGlass`). */
  readonly shapes = new Float32Array(GLASS_MAX * GLASS_STRIDE)
  private picture: FramebufferTexture | null = null
  private frost: WebGLRenderTarget | null = null
  /** The first of the two blurs, which the frost is made from. */
  private small: WebGLRenderTarget | null = null
  /** The wide blur and the first of its two, there while a window's glass shows. */
  private wide: WebGLRenderTarget | null = null
  private wideSmall: WebGLRenderTarget | null = null
  private camera = new Camera()
  private frostScene = new Scene()
  private glassScene = new Scene()
  private frostGeo: BufferGeometry
  private frostMaterial: RawShaderMaterial
  private glassMaterial: RawShaderMaterial
  private geometry = new InstancedBufferGeometry()
  private buffer: InstancedInterleavedBuffer
  private size = new Vector2()

  constructor() {
    this.frostGeo = new BufferGeometry()
    this.frostGeo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    this.frostMaterial = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: FULL_VERT,
      fragmentShader: FROST_FRAG,
      uniforms: { uScene: new Uniform(null), uTexel: new Uniform(new Vector2()), uSpread: new Uniform(2.5) },
      depthTest: false,
      depthWrite: false,
    })
    const full = new Mesh(this.frostGeo, this.frostMaterial)
    full.frustumCulled = false
    this.frostScene.add(full)

    this.geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
    this.geometry.setIndex([0, 1, 2, 0, 2, 3])
    this.buffer = new InstancedInterleavedBuffer(this.shapes, GLASS_STRIDE)
    this.buffer.setUsage(DynamicDrawUsage)
    this.geometry.setAttribute('aShape', new InterleavedBufferAttribute(this.buffer, 4, 0))
    this.geometry.setAttribute('aLook', new InterleavedBufferAttribute(this.buffer, 4, 4))
    this.geometry.instanceCount = 0
    this.glassMaterial = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: GLASS_VERT,
      fragmentShader: GLASS_FRAG,
      uniforms: {
        uScene: new Uniform(null),
        uFrost: new Uniform(null),
        uWide: new Uniform(null),
        uPane: new Uniform(new Vector2()),
        uSize: new Uniform(this.size),
        uDepth: new Uniform(0),
        uRefract: new Uniform(0),
        uDisperse: new Uniform(0),
        uFrostAmount: new Uniform(0),
        uVivid: new Uniform(1),
        uTint: new Uniform(new Vector4()),
        uFloor: new Uniform(0),
        uShine: new Uniform(0),
        uRim: new Uniform(0),
        uScale: new Uniform(1),
        uLight: new Uniform(new Vector2(0, 1)),
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
    const glass = new Mesh(this.geometry, this.glassMaterial)
    glass.frustumCulled = false
    this.glassScene.add(glass)
  }

  private cfg: GlassConfig | null = null

  apply(cfg: GlassConfig): void {
    this.cfg = cfg
    if (!cfg.enabled) {
      this.free()
      this.frostMaterial.uniforms.uScene!.value = null
      this.glassMaterial.uniforms.uScene!.value = null
      this.glassMaterial.uniforms.uFrost!.value = null
      this.glassMaterial.uniforms.uWide!.value = null
    }
    const u = this.glassMaterial.uniforms
    u.uRefract!.value = cfg.refraction
    // a dispersion of 1 parts the colours by about a fifth of the bend
    u.uDisperse!.value = cfg.dispersion * 0.2
    u.uFrostAmount!.value = Math.min(1, cfg.frost / 2)
    u.uShine!.value = cfg.lightIntensity
    u.uVivid!.value = cfg.vivid
    u.uRim!.value = cfg.rim
    u.uFloor!.value = cfg.floor
    ;(u.uPane!.value as Vector2).set(cfg.pane.tintAmount, cfg.pane.floor)
    // the picture is on screen already: the colour goes in as it is written
    const tint = new Color().setStyle(cfg.tint, LinearSRGBColorSpace)
    ;(u.uTint!.value as Vector4).set(tint.r, tint.g, tint.b, cfg.tintAmount)
    // the angle counts from the right, counter-clockwise (y up in the buffer)
    const a = (cfg.lightAngle * Math.PI) / 180
    ;(u.uLight!.value as Vector2).set(Math.cos(a), Math.sin(a))
  }

  /**
   * Draws `count` shapes (already in `shapes`) over what is on screen now. `scale`: buffer pixels
   * per CSS px (the config's lengths are CSS px).
   */
  render(renderer: WebGLRenderer, count: number, scale: number): void {
    if (count <= 0 || !this.cfg || !this.cfg.enabled) return
    const canvas = renderer.domElement
    const w = canvas.width
    const h = canvas.height
    if (w <= 0 || h <= 0) return
    if (!this.frost || !this.small || !this.picture || this.picture.image.width !== w || this.picture.image.height !== h) {
      this.picture?.dispose()
      this.picture = new FramebufferTexture(w, h)
      this.picture.minFilter = this.picture.magFilter = LinearFilter
      this.small ??= blurTarget('glass.small')
      this.frost ??= blurTarget('glass.frost')
      const sw = Math.max(1, Math.ceil(w / FROST_DOWN))
      const sh = Math.max(1, Math.ceil(h / FROST_DOWN))
      this.small.setSize(sw, sh)
      this.frost.setSize(sw, sh)
      this.size.set(w, h)
      this.glassMaterial.uniforms.uScene!.value = this.picture
      this.glassMaterial.uniforms.uFrost!.value = this.frost.texture
    }
    const u = this.glassMaterial.uniforms
    u.uDepth!.value = this.cfg.depth * scale
    u.uScale!.value = scale
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0, count * GLASS_STRIDE)
    this.buffer.needsUpdate = true
    this.geometry.instanceCount = count

    const target = renderer.getRenderTarget()
    const autoClear = renderer.autoClear
    renderer.setRenderTarget(null)
    renderer.copyFramebufferToTexture(this.picture)
    // small first, the taps close enough to miss no pixel (a leaf of grass would shimmer), then wide on what is already smooth
    this.blur(renderer, this.picture, w, h, FROST_DOWN / 3, this.small)
    this.blur(renderer, this.small.texture, this.small.width, this.small.height, Math.max(0.25, (this.cfg.frost * scale) / 2 / FROST_DOWN), this.frost)
    if (this.hasPane(count)) this.widen(renderer, this.frost, this.cfg.pane.frost * scale)
    renderer.setRenderTarget(null)
    renderer.autoClear = false
    renderer.render(this.glassScene, this.camera)
    renderer.autoClear = autoClear
    renderer.setRenderTarget(target)
  }

  private hasPane(count: number): boolean {
    for (let i = 0; i < count; i++) if (this.shapes[i * GLASS_STRIDE + 7]! > 0.5) return true
    return false
  }

  /** The window's blur, `reach` buffer pixels wide, out of the frost. */
  private widen(renderer: WebGLRenderer, frost: WebGLRenderTarget, reach: number): void {
    const w = Math.max(1, Math.ceil(frost.width / WIDE_DOWN))
    const h = Math.max(1, Math.ceil(frost.height / WIDE_DOWN))
    this.wideSmall ??= blurTarget('glass.wideSmall')
    this.wide ??= blurTarget('glass.wide')
    this.wideSmall.setSize(w, h)
    this.wide.setSize(w, h)
    const spread = Math.max(0.5, reach / (FROST_DOWN * WIDE_DOWN) / 3)
    this.blur(renderer, frost.texture, frost.width, frost.height, WIDE_DOWN / 2, this.wide)
    this.blur(renderer, this.wide.texture, w, h, spread, this.wideSmall)
    this.blur(renderer, this.wideSmall.texture, w, h, spread * 0.6, this.wide)
    this.glassMaterial.uniforms.uWide!.value = this.wide.texture
  }

  private blur(renderer: WebGLRenderer, from: Texture, w: number, h: number, spread: number, to: WebGLRenderTarget): void {
    const u = this.frostMaterial.uniforms
    u.uScene!.value = from
    ;(u.uTexel!.value as Vector2).set(1 / w, 1 / h)
    u.uSpread!.value = spread
    renderer.setRenderTarget(to)
    renderer.render(this.frostScene, this.camera)
  }

  private free(): void {
    this.picture?.dispose()
    this.small?.dispose()
    this.frost?.dispose()
    this.wide?.dispose()
    this.wideSmall?.dispose()
    this.picture = this.small = this.frost = this.wide = this.wideSmall = null
  }

  dispose(): void {
    this.free()
    this.frostGeo.dispose()
    this.geometry.dispose()
    this.frostMaterial.dispose()
    this.glassMaterial.dispose()
  }
}
