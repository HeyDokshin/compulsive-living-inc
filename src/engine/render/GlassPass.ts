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
  Vector4,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'
import type { EngineConfig } from '../engineConfig'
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

/** One quad per shape, grown by the shadow's reach; positions in buffer pixels. */
const GLASS_VERT = /* glsl */ `
in vec3 position;
in vec4 aShape;
in vec4 aLook;
uniform vec2 uSize;
uniform float uPad;
out vec2 vPix;
flat out vec4 vShape;
flat out vec4 vLook;
void main() {
  vec2 pix = aShape.xy + position.xy * (aShape.zw + uPad);
  vPix = pix;
  vShape = aShape;
  vLook = aLook;
  gl_Position = vec4(pix / uSize * 2.0 - 1.0, 0.0, 1.0);
}`

/**
 * The lens. Inside a band of \`uBevel\` px along the rim the glass curves like the edge of a thick
 * pane: the picture is pulled in from further inside (a magnified, bent rim), split a little by
 * colour. The flat middle is the picture frosted, more saturated and lighter, under a faint tint.
 * A thin bright edge faces the light; outside, a soft shadow falls below.
 */
const GLASS_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uFrost;
uniform vec2 uSize;
uniform float uBevel, uRefract, uDisperse, uFrostAmount, uSaturate, uBright, uRim, uShadow, uShadowSize;
uniform vec4 uTint;
uniform vec2 uLight;
in vec2 vPix;
flat in vec4 vShape;
flat in vec4 vLook;
out vec4 outColor;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 p = vPix - vShape.xy;
  vec2 b = vShape.zw;
  float r = vLook.x;
  float opacity = vLook.y;
  float d = box(p, b, r);
  if (d > 0.5) {
    // the shadow: the same shape a little lower, softly
    float ds = box(p + vec2(0.0, uShadowSize * 0.35), b, r);
    float s = uShadow * opacity * (1.0 - smoothstep(0.0, uShadowSize, ds));
    if (s < 0.002) discard;
    outColor = vec4(0.0, 0.0, 0.0, s * s * (3.0 - 2.0 * s));
    return;
  }
  // outward normal of the shape (the distance field's slope)
  vec2 e = vec2(0.75, 0.0);
  vec2 n = vec2(box(p + e.xy, b, r) - box(p - e.xy, b, r), box(p + e.yx, b, r) - box(p - e.yx, b, r));
  n = n / max(length(n), 1e-4);
  float bevel = max(1.0, min(uBevel, min(b.x, b.y)));
  // 1 at the rim, 0 where the glass is flat: a quarter circle's slope
  float x = clamp(1.0 + d / bevel, 0.0, 1.0);
  float slope = 1.0 - sqrt(max(0.0, 1.0 - x * x));
  vec2 bend = -n * slope * uRefract * bevel / uSize;
  vec2 uv = vPix / uSize;
  vec3 sharp = vec3(
    texture(uScene, uv + bend * (1.0 + uDisperse)).r,
    texture(uScene, uv + bend).g,
    texture(uScene, uv + bend * (1.0 - uDisperse)).b);
  vec3 col = mix(sharp, texture(uFrost, uv + bend).rgb, uFrostAmount);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSaturate) * uBright;
  col = mix(col, uTint.rgb, uTint.a);
  // light on the rim: a hairline all round, brighter facing the light, and a glow over the curve
  float facing = 0.5 + 0.5 * dot(n, uLight);
  float hair = 1.0 - smoothstep(0.0, 2.0, -d);
  col += uRim * (hair * (0.3 + 0.7 * facing) + slope * slope * facing * 0.45);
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
  private frost = new WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter })
  private camera = new Camera()
  private frostScene = new Scene()
  private glassScene = new Scene()
  private frostMaterial: RawShaderMaterial
  private glassMaterial: RawShaderMaterial
  private geometry = new InstancedBufferGeometry()
  private buffer: InstancedInterleavedBuffer
  private size = new Vector2()

  constructor() {
    const tri = new BufferGeometry()
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    this.frostMaterial = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: FULL_VERT,
      fragmentShader: FROST_FRAG,
      uniforms: { uScene: new Uniform(null), uTexel: new Uniform(new Vector2()), uSpread: new Uniform(2.5) },
      depthTest: false,
      depthWrite: false,
    })
    const full = new Mesh(tri, this.frostMaterial)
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
        uFrost: new Uniform(this.frost.texture),
        uSize: new Uniform(this.size),
        uPad: new Uniform(0),
        uBevel: new Uniform(0),
        uRefract: new Uniform(0),
        uDisperse: new Uniform(0),
        uFrostAmount: new Uniform(0),
        uSaturate: new Uniform(1),
        uBright: new Uniform(1),
        uRim: new Uniform(0),
        uShadow: new Uniform(0),
        uShadowSize: new Uniform(0),
        uTint: new Uniform(new Vector4(1, 1, 1, 0)),
        uLight: new Uniform(new Vector2(-0.6, 0.8).normalize()),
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
    const u = this.glassMaterial.uniforms
    u.uRefract!.value = cfg.refraction
    u.uDisperse!.value = cfg.dispersion
    u.uFrostAmount!.value = cfg.frost
    u.uSaturate!.value = cfg.saturation
    u.uBright!.value = cfg.brightness
    u.uRim!.value = cfg.rim
    u.uShadow!.value = cfg.shadow
    const n = parseInt(cfg.tint.replace('#', '').slice(0, 6), 16) || 0
    ;(u.uTint!.value as Vector4).set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, cfg.tintAmount)
    this.frostMaterial.uniforms.uSpread!.value = cfg.frostRadius
  }

  /**
   * Draws `count` shapes (already in `shapes`) over what is on screen now. `scale`: buffer pixels
   * per CSS px (the config's lengths are CSS px).
   */
  render(renderer: WebGLRenderer, count: number, scale: number): void {
    if (count <= 0 || !this.cfg) return
    const canvas = renderer.domElement
    const w = canvas.width
    const h = canvas.height
    if (w <= 0 || h <= 0) return
    if (!this.picture || this.picture.image.width !== w || this.picture.image.height !== h) {
      this.picture?.dispose()
      this.picture = new FramebufferTexture(w, h)
      this.picture.minFilter = this.picture.magFilter = LinearFilter
      this.frost.setSize(Math.max(1, Math.ceil(w / FROST_DOWN)), Math.max(1, Math.ceil(h / FROST_DOWN)))
      this.size.set(w, h)
      this.frostMaterial.uniforms.uTexel!.value.set(1 / w, 1 / h)
      this.frostMaterial.uniforms.uScene!.value = this.glassMaterial.uniforms.uScene!.value = this.picture
    }
    const u = this.glassMaterial.uniforms
    u.uBevel!.value = this.cfg.bevel * scale
    u.uShadowSize!.value = this.cfg.shadowSize * scale
    u.uPad!.value = this.cfg.shadow > 0 ? this.cfg.shadowSize * scale + 2 : 2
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
    this.frost.dispose()
    this.geometry.dispose()
    this.frostMaterial.dispose()
    this.glassMaterial.dispose()
  }
}
