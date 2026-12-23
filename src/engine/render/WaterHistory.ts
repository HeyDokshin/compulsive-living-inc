import {
  HalfFloatType,
  Matrix4,
  NearestFilter,
  ShaderMaterial,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { Pass } from 'postprocessing'
import { named } from './renderStats'
import { SCREEN_VERTEX } from './volume'

export const reflections = {
  uPreviousScene: new Uniform<Texture | null>(null),
  uPreviousClip: new Uniform(new Matrix4()),
  uSceneReflection: new Uniform(0),
}

/** One downsampled pre-grade frame, with linear view depth in alpha.
 * Water doesn't write depth. Test against opaque geometry using the previous
 * camera projection, without a second draw of the island or a read/write hazard. */
export class WaterHistory extends Pass {
  // Filtering depth across a silhouette creates a fictitious surface between
  // the bank and the background. Keep each colour paired with its own depth.
  private readonly target = named(
    new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    }),
    'water.history',
  )
  private readonly depth = new Uniform<Texture | null>(null)
  private readonly image = new Uniform<Texture | null>(null)
  private readonly planes = new Vector2()
  private readonly quad = new FullScreenQuad(
    new ShaderMaterial({
      uniforms: { sceneDepth: this.depth, sceneImage: this.image, planes: new Uniform(this.planes) },
      depthTest: false,
      depthWrite: false,
      vertexShader: SCREEN_VERTEX,
      fragmentShader: `
      varying vec2 screenUV;
      uniform sampler2D sceneImage;
      uniform highp sampler2D sceneDepth;
      uniform vec2 planes;
      void main() {
        ivec2 pixel = ivec2(screenUV * vec2(textureSize(sceneDepth, 0)));
        float d = texelFetch(sceneDepth, pixel, 0).r;
        float z = planes.x * planes.y / mix(planes.y,planes.x,d);
        gl_FragColor = vec4(texelFetch(sceneImage, pixel, 0).rgb,z);
      }`,
    }),
  )
  constructor(private view: PerspectiveCamera) {
    super('WaterHistory')
    this.needsDepthTexture = true
    this.needsSwap = false
  }
  override setDepthTexture(depth: Texture): void {
    this.depth.value = depth
  }
  override setSize(width: number, height: number): void {
    this.target.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
    this.resetHistory()
  }
  resetHistory(): void {
    reflections.uSceneReflection.value = 0
    reflections.uPreviousScene.value = null
  }
  override render(renderer: WebGLRenderer, input: WebGLRenderTarget | null): void {
    if (!input || !this.depth.value) return this.resetHistory()
    this.image.value = input.texture
    this.planes.set(this.view.near, this.view.far)
    renderer.setRenderTarget(this.target)
    this.quad.render(renderer)
    reflections.uPreviousClip.value.multiplyMatrices(this.view.projectionMatrix, this.view.matrixWorldInverse)
    reflections.uPreviousScene.value = this.target.texture
    reflections.uSceneReflection.value = 1
  }
  override dispose(): void {
    this.resetHistory()
    this.quad.material.dispose()
    this.quad.dispose()
    super.dispose()
  }
}

export const WATER_TRACE = `
#ifdef SCENE_WATER
uniform highp sampler2D uPreviousScene;
uniform mat4 uPreviousClip;
uniform float uSceneReflection;

// Interpolate radiance only across samples belonging to the same surface.
vec3 bankColour(vec2 uv, vec4 hit) {
  ivec2 size = textureSize(uPreviousScene,0);
  vec2 pos = uv * vec2(size) - 0.5;
  vec2 f = fract(pos);
  vec4 total = vec4(0.0);
  for(int y=0;y<2;++y) for(int x=0;x<2;++x) {
    ivec2 pixel = clamp(ivec2(floor(pos))+ivec2(x,y),ivec2(0),size-1);
    vec4 sampleAt = texelFetch(uPreviousScene,pixel,0);
    vec2 weight = mix(1.0-f,f,vec2(float(x),float(y)));
    total += vec4(sampleAt.rgb,1.0)*weight.x*weight.y*(1.0-smoothstep(0.05,0.25,abs(hit.a-sampleAt.a)));
  }
  return total.a>0.0 ? total.rgb/total.a : hit.rgb;
}

vec4 traceBank(vec3 origin, vec3 direction) {
  vec4 a = uPreviousClip * vec4(origin, 1.0);
  // Newly exposed water has no reliable history. Both ends of the
  // refinement interval must project inside the previous frame.
  if (a.w <= 0.0 || any(greaterThanEqual(abs(a.xy), vec2(a.w)))) return vec4(0.0);
  vec2 startEdge = 0.5 - 0.5 * abs(a.xy / a.w);
  float startFade = smoothstep(0.0, 0.055, min(startEdge.x, startEdge.y));
  vec4 d = uPreviousClip * vec4(direction, 0.0);
  float last = 0.0;
  for (int i=0; i<22; ++i) {
    float s = float(i+1);
    float t = 0.095*s + 0.014*s*s;
    vec4 p = a + t*d;
    if (p.w <= 0.0) break;
    vec2 uv = 0.5 + p.xy * (0.5 / p.w);
    vec2 border = min(uv,1.0-uv);
    if (min(border.x,border.y) <= 0.0) break;
    float gap = p.w - textureLod(uPreviousScene,uv,0.0).a;
    if (gap > 0.0) {
      // Refine the first crossing and reject silhouettes floating well in front of the ray.
      for (int j=0;j<4;++j) {
        float m = (last+t)*0.5;
        vec4 mid = a + m*d;
        vec2 q = 0.5 + mid.xy*(0.5/mid.w);
        if (mid.w > textureLod(uPreviousScene,q,0.0).a) t=m;
        else last=m;
      }
      p=a+t*d;
      uv=0.5+p.xy*(0.5/p.w);
      border=min(uv,1.0-uv);
      vec4 hit=textureLod(uPreviousScene,uv,0.0);
      float confidence = (1.0-smoothstep(0.18,0.65,p.w-hit.a)) * smoothstep(0.04,0.3,t);
      confidence *= smoothstep(0.0,0.055,min(border.x,border.y)) * (1.0-smoothstep(6.0,8.8,t));
      return vec4(bankColour(uv,hit), confidence * startFade);
    }
    last=t;
  }
  return vec4(0.0);
}
#endif
`
