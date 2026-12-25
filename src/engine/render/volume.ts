import { named } from './renderStats'
import type { SceneUniforms } from './SceneUniforms'
import { HalfFloatType, NearestFilter, ShaderMaterial, Uniform, Vector2, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three'
import { CLOUD_PROJECT } from './cloudField'
import { SEA_GLSL } from './horizon'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

/** HEY-142. The directional shadow projection is affine. Transform the first point
 * and the stride once per pixel, then sample raw PCSS depth along the view ray. */
export const VOLUME_GLSL = `
uniform highp sampler2D sunAir;
uniform vec3 volumeEye;
uniform float volumeReady;


uniform vec4 lampSphere;
uniform vec3 lampRadiance;

// Integrate a softened inverse-square source over the visible chord of a
// finite sphere. Subtract the boundary value so the halo fades to zero.
vec3 scatterLamp(vec2 uv, float depth) {
  vec4 endH = toWorld * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 ray = endH.xyz / endH.w - volumeEye;
  vec3 dir = normalize(ray);
  vec3 center = lampSphere.xyz - volumeEye;
  float along = dot(center, dir);
  vec3 offset = center - along * dir;
  float rr = lampSphere.w * lampSphere.w;
  float d2 = dot(offset, offset);
  if (d2 >= rr) return vec3(0.0);
  float halfChord = sqrt(rr - d2);
  float a = max(-along, -halfChord);
  float b = min(length(ray) - along, halfChord);
  if (a >= b) return vec3(0.0);
  float width = sqrt(d2 + 0.09);
  float integral = (atan(b / width) - atan(a / width)) / width - (b - a) / (rr + 0.09);
  return lampRadiance * integral;
}

// Read only neighbouring samples from the same depth layer (z: how far off is what is seen here).
vec3 scatterSun(vec3 color, vec2 uv, float z) {
  ivec2 sizeAir = textureSize(sunAir, 0);
  vec2 p = uv * vec2(sizeAir) - 0.5;
  vec2 f = fract(p);
  vec2 sum = vec2(0.0);
  float weight = 0.0;
  for(int j=0;j<2;++j) for(int i=0;i<2;++i) {
    ivec2 at = clamp(ivec2(floor(p)) + ivec2(i,j), ivec2(0), sizeAir-1);
    vec3 a = texelFetch(sunAir, at, 0).rgb;
    vec2 w = mix(1.0-f, f, vec2(i,j));
    float dz = (z-a.z)*4.0;
    float k = w.x*w.y/(1.0+dz*dz);
    weight += k;
    sum += k*a.xy;
  }
  sum /= max(weight,0.0001);
  return mix(color, color * sum.x + sunColor * sum.y, smoothstep(0.0,0.025,weight));
}
`

export const SCREEN_VERTEX = `
varying vec2 screenUV;
void main() { screenUV = uv; gl_Position = vec4(position.xy,0.0,1.0); }`

const MARCH = `
${CLOUD_PROJECT}
uniform highp sampler2D volumeDepth, sceneDepth;
uniform mat4 volumeMatrix, toWorld;
uniform vec3 volumeSun, volumeLook, volumeEye;
uniform float focusZ, focusY, shaftStrength, volumeFront;
uniform vec2 clipRange, mistDrift;
varying vec2 screenUV;
${SEA_GLSL}
// One of 16 starting offsets, each of them once in any 4 x 4 pixels: AIR_SMOOTH takes the mean over just such a
// square, so what is left of the pattern is nothing (a random offset would leave a weave over all that is dark).
float airOffset(ivec2 p) {
  ivec2 a = p & 1;
  ivec2 b = (p >> 1) & 1;
  return (float(((a.x ^ a.y) * 2 + a.y) * 4 + (b.x ^ b.y) * 2 + b.y) + 0.5) / 16.0;
}
void main() {
  vec2 uv = screenUV;
  float depth = texture2D(sceneDepth,uv).r;
  float z = clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,depth);
  vec4 farH = toWorld * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 far = farH.xyz / farH.w - volumeEye;
  float sea = seaZ(far, clipRange.y);
  if(depth >= 1.0 && sea > 1e8){ gl_FragColor=vec4(1.0,0.0,z,1.0); return; }
  // the air ends at the water, not at its bed
  z = min(z, sea);
  vec3 ray = far * (z / clipRange.y);
  float distanceToSurface = length(ray);
  vec3 dir = ray / max(distanceToSurface, 0.0001);
  // Limit the march to the air near the island, even for a long camera boom; close up only what is behind the focus has air.
  float front = volumeLook.y * volumeFront;
  float beginRay = max(0.0, (focusZ - front) * distanceToSurface / max(z, 0.001));
  float span = min(max(distanceToSurface - beginRay, 0.0), front + volumeLook.y);
  float stride = span / 16.0;
  vec3 p = volumeEye + dir * (beginRay + stride * airOffset(ivec2(gl_FragCoord.xy)));
  vec3 delta = dir * stride;
  vec3 shadow = (volumeMatrix * vec4(p, 1.0)).xyz;
  vec3 stepShadow = (volumeMatrix * vec4(delta, 0.0)).xyz;
  float g = volumeLook.z;
  float phase = (1.0 - g*g) * pow(1.0 + g*g - 2.0*g*dot(dir, volumeSun), -1.5);
  // Coarse moving banks stretch along the sunlight, preserving shadow contrast.
  vec2 across = vec2(-volumeSun.z, volumeSun.x);
  float bank = dot(p.xz - mistDrift * 0.2, across);
  float bankStep = dot(delta.xz, across);
  float transmission = 1.0;
  float light = 0.0;
  for (int i = 0; i < 16; ++i) {
    vec3 edge = min(shadow, 1.0 - shadow);
    float coverage = smoothstep(0.0, 0.04, min(edge.x, min(edge.y, edge.z)));
    float visibility = step(shadow.z - 0.00035, texture2D(volumeDepth, shadow.xy).r);
    float height = exp(-max(p.y - focusY, 0.0) * 0.56);
    float density = height * (0.77 + 0.32*sin(bank*1.7) + 0.18*sin(bank*4.5));
    bank += bankStep;
    float through = exp(-density * volumeLook.x * shaftStrength * stride * coverage);
    light += transmission * (1.0 - through) * visibility * cloudLight(p);
    transmission *= through;
    shadow += stepShadow;
    p += delta;
  }
  // Emphasise unoccluded paths and keep the shadowed foreground readable.
  float sunFraction = light / max(0.0001, 1.0-transmission);
  float contrast = mix(0.50, 1.48, smoothstep(0.22,0.93,sunFraction));
  gl_FragColor = vec4(transmission, light * (0.58 + min(phase,1.65)) * contrast, z, 1.0);
}
`

/** The mean over 4 pixels along `along` (five taps, the end ones by half), of the same depth only: twice, across and up. */
const AIR_SMOOTH = `
uniform highp sampler2D air;
uniform vec2 along;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 most = textureSize(air, 0) - 1;
  vec3 here = texelFetch(air, at, 0).rgb;
  vec3 sum = vec3(0.0);
  for (int i = -2; i <= 2; ++i) {
    vec3 a = texelFetch(air, clamp(at + ivec2(along) * i, ivec2(0), most), 0).rgb;
    float dz = (here.b - a.b) * 2.0;
    sum += vec3(a.rg, 1.0) * (abs(i) == 2 ? 0.5 : 1.0) / (1.0 + dz * dz);
  }
  gl_FragColor = vec4(sum.rg / sum.b, here.b, 1.0);
}`

const airTarget = (name: string) =>
  named(new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }), name)

/**
 * How much of the air between the camera and the focus is drawn (0…1), the camera `distance` blocks from it: none
 * nearer than `clear` (a close-up is of the hero, not of the haze before him), all of it from `full` on.
 */
export function airInFront(distance: number, clear: number, full: number): number {
  const k = Math.min(1, Math.max(0, (distance - clear) / Math.max(1e-3, full - clear)))
  return k * k * (3 - 2 * k)
}

/** Half-resolution targets. RG stores transmittance and radiance, B stores linear depth. */
export class SunAir {
  readonly target = airTarget('haze.air')
  private readonly half = airTarget('haze.air.smooth')
  private readonly along = new Vector2()
  private readonly source = new Uniform<Texture | null>(null)
  private readonly smooth = new FullScreenQuad(
    new ShaderMaterial({
      uniforms: { air: this.source, along: new Uniform(this.along) },
      vertexShader: SCREEN_VERTEX,
      fragmentShader: AIR_SMOOTH,
      depthTest: false,
      depthWrite: false,
    }),
  )
  readonly clip = new Vector2()
  readonly depth = new Uniform<Texture | null>(null)
  private quad: FullScreenQuad
  constructor(shared: Map<string, Uniform>, cloud: SceneUniforms['cloud']) {
    this.quad = new FullScreenQuad(
      new ShaderMaterial({
        uniforms: { ...Object.fromEntries(shared), ...cloud, clipRange: new Uniform(this.clip), sceneDepth: this.depth },
        vertexShader: SCREEN_VERTEX,
        fragmentShader: MARCH,
        depthTest: false,
        depthWrite: false,
      }),
    )
  }
  draw(renderer: WebGLRenderer, width: number, height: number): void {
    const w = Math.ceil(width / 2)
    const h = Math.ceil(height / 2)
    this.target.setSize(w, h)
    this.half.setSize(w, h)
    renderer.setRenderTarget(this.target)
    this.quad.render(renderer)
    this.average(renderer, this.target, this.half, 1, 0)
    this.average(renderer, this.half, this.target, 0, 1)
  }
  private average(renderer: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget, x: number, y: number): void {
    this.source.value = from.texture
    this.along.set(x, y)
    renderer.setRenderTarget(to)
    this.smooth.render(renderer)
  }
  dispose(): void {
    this.target.dispose()
    this.half.dispose()
    this.smooth.material.dispose()
    this.smooth.dispose()
    this.quad.material.dispose()
    this.quad.dispose()
  }
}
