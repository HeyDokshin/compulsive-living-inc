import { named } from './renderStats'
import type { SceneUniforms } from './SceneUniforms'
import { HalfFloatType, NearestFilter, ShaderMaterial, Uniform, Vector2, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three'
import { CLOUD_PROJECT } from './cloudField'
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

// Read only neighbouring samples from the same depth layer.
vec3 scatterSun(vec3 color, vec2 uv, float depth) {
  ivec2 sizeAir = textureSize(sunAir, 0);
  vec2 p = uv * vec2(sizeAir) - 0.5;
  vec2 f = fract(p);
  vec2 sum = vec2(0.0);
  float weight = 0.0;
  float z = -getViewZ(depth);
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
uniform float focusZ, focusY, shaftStrength;
uniform vec2 clipRange, mistDrift;
varying vec2 screenUV;
void main() {
  vec2 uv = screenUV;
  float depth = texture2D(sceneDepth,uv).r;
  float z = clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,depth);
  if(depth >= 1.0){ gl_FragColor=vec4(1.0,0.0,z,1.0); return; }
  vec4 endH = toWorld * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 ray = endH.xyz / endH.w - volumeEye;
  float distanceToSurface = length(ray);
  vec3 dir = ray / max(distanceToSurface, 0.0001);
  // Limit the march to the air near the island, even for a long camera boom.
  float beginRay = max(0.0, (focusZ - volumeLook.y) * distanceToSurface / max(z, 0.001));
  float span = min(max(distanceToSurface - beginRay, 0.0), 2.0 * volumeLook.y);
  float stride = span / 16.0;
  float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 p = volumeEye + dir * (beginRay + stride * mix(0.5, jitter, 0.64));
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

/** One half-resolution target. RG stores transmittance and radiance, B stores linear depth. */
export class SunAir {
  readonly target = named(
    new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }),
    'haze.air',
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
    this.target.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
    renderer.setRenderTarget(this.target)
    this.quad.render(renderer)
  }
  dispose(): void {
    this.target.dispose()
    this.quad.material.dispose()
    this.quad.dispose()
  }
}
