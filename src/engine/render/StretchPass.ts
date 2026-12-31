/**
 * The last step of the HDR picture when it is drawn with fewer pixels to save the GPU work (it does not keep up, the
 * player wants it so, dynamic resolution): the finished picture is stretched over a canvas as dense as the screen. Left to itself the browser stretches evenly in all directions: slanting edges go up in steps, and
 * leaves, fur and railings go soft.
 *
 * What needs thought is done on the small picture, once for each of its pixels: `CLEAN` sharpens it and evens out the
 * screens of holes, `EDGES` finds which way the edges run. The canvas, several times bigger, is then filled with a few
 * reads for a pixel (`STRETCH`): along the edge where there is one, by a bicubic elsewhere. On an Apple M1 that is half
 * the cost of doing it all on the canvas, as AMD's FSR 1 does.
 * The picture comes in display values (`asShown`).
 */
import { Effect, Pass } from 'postprocessing'
import {
  HalfFloatType,
  LinearSRGBColorSpace,
  NoBlending,
  ShaderMaterial,
  SRGBColorSpace,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { blueNoiseTexture } from './ditherNoise'
import { named } from './renderStats'

/** Last in the effects before `StretchPass`: the picture stays in display values, where the next pass would get it linear. */
class AsShownEffect extends Effect {
  constructor() {
    super('AsShownEffect', /* glsl */ `void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { outputColor = inputColor; }`)
    this.inputColorSpace = SRGBColorSpace
    this.outputColorSpace = LinearSRGBColorSpace
  }
}
export const asShown = (): Effect => new AsShownEffect()

const VERTEX = /* glsl */ `void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }`

/** A pixel of the small picture and its neighbours. */
const NEAR = /* glsl */ `
uniform sampler2D uPicture;
uniform ivec2 uLast;
vec3 at(int x, int y) { return texelFetch(uPicture, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), uLast), 0).rgb; }
float tone(vec3 c) { return dot(c, vec3(0.25, 0.5, 0.25)); }
`

const CLEAN = /* glsl */ `${NEAR}
uniform float uSharp;

/** How much the tone goes there and back again along three pixels in a row: none over an edge, whichever way it runs. */
float back(float a, float b, float c) { return abs(a - b) + abs(b - c) - abs(a - c); }

void main() {
  //  a b c
  //  d e f
  //  g h i
  vec3 a = at(-1, -1), b = at(0, -1), c = at(1, -1), d = at(-1, 0), e = at(0, 0), f = at(1, 0), g = at(-1, 1), h = at(0, 1), i = at(1, 1);
  float ta = tone(a), tb = tone(b), tc = tone(c), td = tone(d), te = tone(e), tf = tone(f), tg = tone(g), th = tone(h), ti = tone(i);

  // a pixel is pushed away from its four neighbours, as far as none of its colours leaves what can be shown: flat areas
  // stay as they are and nothing rings
  vec3 lo = min(min(b, d), min(f, h)), hi = max(max(b, d), max(f, h));
  vec3 room = min(min(lo, e) / max(4.0 * hi, vec3(1e-4)), (1.0 - max(hi, e)) / max(4.0 - 4.0 * lo, vec3(1e-4)));
  float k = -uSharp * clamp(min(room.r, min(room.g, room.b)), 0.0, 0.1875);
  vec3 sharp = (e + (b + d + f + h) * k) / (1.0 + 4.0 * k);

  // light and dark by turns both across and down is neither an edge nor a line but the screen of holes a thing is seen
  // through by (a crown before the player, a tree fading). Stretched, the holes would be big enough to see: they are
  // evened out into what they stand for
  float spots = min(back(ta, tb, tc) + back(td, te, tf) + back(tg, th, ti), back(ta, td, tg) + back(tb, te, th) + back(tc, tf, ti));
  float range = max(max(max(ta, tb), max(tc, td)), max(max(te, tf), max(tg, max(th, ti))))
    - min(min(min(ta, tb), min(tc, td)), min(min(te, tf), min(tg, min(th, ti))));
  float holes = smoothstep(0.6, 1.6, spots / max(range, 1e-3)) * smoothstep(0.03, 0.08, range);
  vec3 even = (a + c + g + i + 2.0 * (b + d + f + h) + 4.0 * e) / 16.0;
  gl_FragColor = vec4(mix(sharp, even, holes), 1.0);
}`

/** Across the edge, as a direction of twice the angle (both ways across are one, and the mean of two that disagree is short), as long as the edge is clear. */
const EDGES = /* glsl */ `${NEAR}
void main() {
  float a = tone(at(-1, -1)), b = tone(at(0, -1)), c = tone(at(1, -1)), d = tone(at(-1, 0));
  float f = tone(at(1, 0)), g = tone(at(-1, 1)), h = tone(at(0, 1)), i = tone(at(1, 1));
  vec2 slope = vec2(c + 2.0 * f + i - a - 2.0 * d - g, g + 2.0 * h + i - a - 2.0 * b - c) * 0.25;
  float steep = dot(slope, slope);
  vec2 twice = vec2(slope.x * slope.x - slope.y * slope.y, 2.0 * slope.x * slope.y) / max(steep, 1e-6);
  gl_FragColor = vec4(twice * smoothstep(0.015, 0.08, sqrt(steep)) * 0.5 + 0.5, 0.0, 1.0);
}`

const STRETCH = /* glsl */ `
uniform sampler2D uPicture;
uniform sampler2D uEdges;
uniform sampler2D uNoise;
/** The small picture's pixels for one of the canvas, and one of them as a share of it. */
uniform vec2 uStep;
uniform vec2 uTexel;
uniform float uGrain;

vec3 at(vec2 p) { return texture2D(uPicture, p * uTexel).rgb; }

/** Catmull-Rom in five reads (the corners, which weigh next to nothing, are left out). */
vec3 cubic(vec2 p) {
  vec2 c = floor(p - 0.5) + 0.5;
  vec2 f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (1.5 * f - 2.5);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (0.5 * f - 0.5);
  vec2 w = w1 + w2;
  vec2 lo = c - 1.0, mid = c + w2 / w, hi = c + 2.0;
  vec4 sum = vec4(at(mid), 1.0) * w.x * w.y;
  sum += vec4(at(vec2(mid.x, lo.y)), 1.0) * w.x * w0.y + vec4(at(vec2(lo.x, mid.y)), 1.0) * w0.x * w.y;
  sum += vec4(at(vec2(hi.x, mid.y)), 1.0) * w3.x * w.y + vec4(at(vec2(mid.x, hi.y)), 1.0) * w.x * w3.y;
  return sum.rgb / sum.a;
}

/** The mean along the edge (its steps go), pushed away from what lies to both sides (it stays sharp), but not past it. */
vec3 along(vec2 p, vec2 across) {
  vec2 way = vec2(-across.y, across.x);
  vec3 mean = (at(p + way * 0.5) + at(p - way * 0.5)) * 0.3 + (at(p + way * 1.4) + at(p - way * 1.4)) * 0.2;
  vec3 a = at(p + across * 0.9), b = at(p - across * 0.9);
  return clamp(mean + (mean - (a + b) * 0.5) * 0.9, min(min(a, b), mean), max(max(a, b), mean));
}

void main() {
  vec2 p = gl_FragCoord.xy * uStep;
  vec2 twice = texture2D(uEdges, p * uTexel).rg * 2.0 - 1.0;
  float clear = length(twice);
  float turn = smoothstep(0.55, 0.9, clear);
  vec3 c = vec3(0.0);
  if (turn < 1.0) c = cubic(p);
  if (turn > 0.0) {
    twice /= clear;
    vec2 across = sqrt(max(vec2(0.5 + 0.5 * twice.x, 0.5 - 0.5 * twice.x), 0.0));
    if (twice.y < 0.0) across.y = -across.y;
    c = mix(c, along(p, across), turn);
  }
  // the grain, as in DitherEffect: a pixel of noise for a pixel of the canvas
  float r = texelFetch(uNoise, ivec2(gl_FragCoord.xy) % textureSize(uNoise, 0), 0).r * 2.0 - 1.0;
  gl_FragColor = vec4(c + sign(r) * (1.0 - sqrt(1.0 - abs(r))) * uGrain / 255.0, 1.0);
}`

const drawing = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']) =>
  new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending })

export class StretchPass extends Pass {
  // (finer than 8 bits: slow gradients must not band before the grain)
  private readonly cleaned = named(new WebGLRenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType }), 'stretch.clean')
  private readonly edged = named(new WebGLRenderTarget(1, 1, { depthBuffer: false }), 'stretch.edges')
  private readonly canvas = new Vector2()
  private readonly clean: ShaderMaterial
  private readonly edges: ShaderMaterial
  private readonly stretch: ShaderMaterial

  /** `noise`: the size of the square of blue noise the grain is made of. */
  constructor(noise: number) {
    super('StretchPass')
    const uLast = new Uniform(new Vector2())
    const cleaned = new Uniform(this.cleaned.texture)
    this.clean = drawing(CLEAN, { uPicture: new Uniform<Texture | null>(null), uLast, uSharp: new Uniform(0) })
    this.edges = drawing(EDGES, { uPicture: cleaned, uLast })
    this.stretch = drawing(STRETCH, {
      uPicture: cleaned,
      uEdges: new Uniform(this.edged.texture),
      uNoise: new Uniform(blueNoiseTexture(noise)),
      uStep: new Uniform(new Vector2(1, 1)),
      uTexel: new Uniform(new Vector2(1, 1)),
      uGrain: new Uniform(0),
    })
    this.fullscreenMaterial = this.clean
  }

  /** How much it is sharpened (0…1), and how strong the grain is (steps of the 8 bits; 0 — none). */
  set(sharp: number, grain: number): void {
    this.clean.uniforms.uSharp!.value = sharp
    this.stretch.uniforms.uGrain!.value = grain
  }

  override setSize(width: number, height: number): void {
    this.cleaned.setSize(width, height)
    this.edged.setSize(width, height)
    ;(this.clean.uniforms.uLast!.value as Vector2).set(width - 1, height - 1)
    ;(this.stretch.uniforms.uTexel!.value as Vector2).set(1 / width, 1 / height)
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget): void {
    const { cleaned } = this
    this.clean.uniforms.uPicture!.value = inputBuffer.texture
    ;(this.stretch.uniforms.uStep!.value as Vector2).set(cleaned.width, cleaned.height).divide(renderer.getDrawingBufferSize(this.canvas))
    this.draw(renderer, this.clean, cleaned)
    this.draw(renderer, this.edges, this.edged)
    this.draw(renderer, this.stretch, null)
  }

  private draw(renderer: WebGLRenderer, material: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.fullscreenMaterial = material
    renderer.setRenderTarget(to)
    renderer.render(this.scene, this.camera)
  }

  override dispose(): void {
    this.cleaned.dispose()
    this.edged.dispose()
    this.clean.dispose()
    this.edges.dispose()
    this.stretch.dispose()
    super.dispose()
  }
}
