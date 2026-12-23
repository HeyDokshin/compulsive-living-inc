import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  DynamicDrawUsage,
  FramebufferTexture,
  GLSL3,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  Mesh,
  RawShaderMaterial,
  Scene,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'
import type { EngineConfig } from '../engineConfig'
import { named } from './renderStats'
import { GLASS_MAX, GLASS_STRIDE } from './glassShapes'

type GlassConfig = EngineConfig['fx']['glass']

/** The frosted copy is this many times smaller than the picture. */
const FROST_DOWN = 4

const FULL_VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** A small blurred copy of the picture: 13 bilinear taps, each already the mean of four pixels. */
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
 * The lens, after Figma's Glass effect. The pane is `uDepth` px thick: within that distance of the
 * rim its surface curves down (a quarter circle), so a shape thinner than twice the depth is curved
 * all over. Where it slopes, what is behind is drawn from up to `uRefract × uDepth` px further in,
 * each colour a little differently (dispersion). The picture behind is frosted by `frost` px;
 * over a bright one the pane darkens (`uShade`: how much at white, from which brightness on);
 * light from `uLight` catches the slopes facing it (and, weaker, the ones opposite); a fine noise
 * of dark and light grains lies over it.
 */
const GLASS_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uFrost;
uniform vec2 uSize;
uniform float uDepth, uRefract, uDisperse, uFrostAmount, uShine, uNoise, uScale;
uniform vec2 uShade;
uniform vec2 uLight;
in vec2 vPix;
flat in vec4 vShape;
flat in vec4 vLook;
out vec4 outColor;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float grain(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  // into the shape's own frame (it may be turned)
  mat2 turn = mat2(cos(vLook.z), sin(vLook.z), -sin(vLook.z), cos(vLook.z));
  vec2 p = (vPix - vShape.xy) * turn;
  vec2 b = vShape.zw;
  float r = vLook.x;
  float opacity = vLook.y;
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
  vec3 soft = vec3(texture(uFrost, ur).r, texture(uFrost, ug).g, texture(uFrost, ub).b);
  vec3 col = mix(sharp, soft, uFrostAmount);
  // over snow or bright sand the pane is darker, so white labels on it still read
  col *= 1.0 - uShade.x * smoothstep(uShade.y, 1.0, dot(soft, vec3(0.299, 0.587, 0.114)));
  // light on the slopes: strong facing it, half as strong on the far side, a hairline all round
  float facing = dot(n, uLight);
  float lit = max(facing, 0.0) + 0.5 * max(-facing, 0.0);
  float hair = 1.0 - smoothstep(0.0, 1.5 * uScale, -d);
  col += uShine * (slope * slope * lit * 1.6 + hair * (0.35 + 0.65 * lit));
  // grains of a CSS pixel: half darker, half lighter
  float g = grain(floor(vPix / max(uScale, 1.0)));
  col = mix(col, vec3(step(0.5, g)), uNoise * abs(g - 0.5) * 2.0);
  outColor = vec4(col, clamp(0.5 - d, 0.0, 1.0) * opacity);
}`

/**
 * Liquid glass over the finished picture (any pipeline): the frame on screen is copied into a
 * texture on the GPU (no read back), a small frosted copy is made of it, and every shape is drawn
 * as a lens of that copy straight onto the screen. Costs nothing while no shape shows.
 */
export class GlassPass {
  /** Shapes for this frame (`GLASS_STRIDE` floats each, see `packGlass`). */
  readonly shapes = new Float32Array(GLASS_MAX * GLASS_STRIDE)
  private picture: FramebufferTexture | null = null
  private frost: WebGLRenderTarget | null = null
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
        uSize: new Uniform(this.size),
        uDepth: new Uniform(0),
        uRefract: new Uniform(0),
        uDisperse: new Uniform(0),
        uFrostAmount: new Uniform(0),
        uShine: new Uniform(0),
        uNoise: new Uniform(0),
        uShade: new Uniform(new Vector2(0, 0.5)),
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
      this.picture?.dispose()
      this.picture = null
      this.frost?.dispose()
      this.frost = null
      this.frostMaterial.uniforms.uScene!.value = null
      this.glassMaterial.uniforms.uScene!.value = null
      this.glassMaterial.uniforms.uFrost!.value = null
    }
    const u = this.glassMaterial.uniforms
    u.uRefract!.value = cfg.refraction
    // Figma's dispersion 1 parts the colours by about a fifth of the bend
    u.uDisperse!.value = cfg.dispersion * 0.2
    u.uFrostAmount!.value = Math.min(1, cfg.frost / 2)
    u.uShine!.value = cfg.lightIntensity
    u.uNoise!.value = cfg.noise
    ;(u.uShade!.value as Vector2).set(cfg.brightShade, cfg.brightFrom)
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
    if (!this.frost || !this.picture || this.picture.image.width !== w || this.picture.image.height !== h) {
      this.picture?.dispose()
      this.picture = new FramebufferTexture(w, h)
      this.picture.minFilter = this.picture.magFilter = LinearFilter
      if (!this.frost) {
        this.frost = named(new WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }), 'glass.frost')
        this.glassMaterial.uniforms.uFrost!.value = this.frost.texture
      }
      this.frost.setSize(Math.max(1, Math.ceil(w / FROST_DOWN)), Math.max(1, Math.ceil(h / FROST_DOWN)))
      this.size.set(w, h)
      this.frostMaterial.uniforms.uTexel!.value.set(1 / w, 1 / h)
      this.frostMaterial.uniforms.uScene!.value = this.glassMaterial.uniforms.uScene!.value = this.picture
    }
    const u = this.glassMaterial.uniforms
    u.uDepth!.value = this.cfg.depth * scale
    u.uScale!.value = scale
    // the 13 taps reach two spreads out, on a picture already four times smaller (itself a blur)
    this.frostMaterial.uniforms.uSpread!.value = Math.max(0.5, (this.cfg.frost * scale) / 2)
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0, count * GLASS_STRIDE)
    this.buffer.needsUpdate = true
    this.geometry.instanceCount = count

    const target = renderer.getRenderTarget()
    const autoClear = renderer.autoClear
    renderer.setRenderTarget(null)
    renderer.copyFramebufferToTexture(this.picture!)
    renderer.setRenderTarget(this.frost)
    renderer.render(this.frostScene, this.camera)
    renderer.setRenderTarget(null)
    renderer.autoClear = false
    renderer.render(this.glassScene, this.camera)
    renderer.autoClear = autoClear
    renderer.setRenderTarget(target)
  }

  dispose(): void {
    this.picture?.dispose()
    this.frost?.dispose()
    this.frostGeo.dispose()
    this.geometry.dispose()
    this.frostMaterial.dispose()
    this.glassMaterial.dispose()
  }
}
