import { HalfFloatType, Matrix4, ShaderMaterial, Uniform, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { Pass } from 'postprocessing'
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
  private readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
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
        float d = texture2D(sceneDepth, screenUV).r;
        float z = planes.x * planes.y / mix(planes.y,planes.x,d);
        gl_FragColor = vec4(texture2D(sceneImage,screenUV).rgb,z);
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

vec4 traceBank(vec3 origin, vec3 direction) {
  vec4 a = uPreviousClip * vec4(origin, 1.0);
  vec4 d = uPreviousClip * vec4(direction, 0.0);
  float last = 0.0;
  for (int i=0; i<22; ++i) {
    float s = float(i+1);
    float t = 0.095*s + 0.014*s*s;
    vec4 p = a + t*d;
    vec2 uv = 0.5 + p.xy * (0.5 / p.w);
    vec2 border = min(uv,1.0-uv);
    if (p.w <= 0.0 || min(border.x,border.y) <= 0.0) break;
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
      vec4 hit=textureLod(uPreviousScene,uv,0.0);
      float confidence = (1.0-smoothstep(0.18,0.65,p.w-hit.a)) * smoothstep(0.04,0.3,t);
      confidence *= smoothstep(0.0,0.055,min(border.x,border.y)) * (1.0-smoothstep(6.0,8.8,t));
      return vec4(hit.rgb, confidence);
    }
    last=t;
  }
  return vec4(0.0);
}
#endif
`
