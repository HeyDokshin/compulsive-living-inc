import { named } from './renderStats'
import type { SceneUniforms } from './SceneUniforms'
import { HalfFloatType, RepeatWrapping, ShaderMaterial, Vector2, WebGLRenderTarget, type Texture, type Vector3, type WebGLRenderer } from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { SkyUniforms } from './SkyDome'
import { CLOUD_DENSITY, CLOUD_PROJECT } from './cloudField'
import { SCREEN_VERTEX } from './volume'

// R is cloud height, G is light lost along the sun ray starting at this texel.
// Wind only changes the world-to-texture offset, not this cached integration.
const BAKE = `
varying vec2 screenUV;

uniform float cover;
${CLOUD_PROJECT}
${CLOUD_DENSITY}
float cell(vec2 p, float n) {
  vec2 q = fract(p)*n;
  vec2 a = floor(q);
  vec2 b = mod(a+1.0,n);
  vec2 w = smoothstep(0.0,1.0,fract(q));
  vec2 at = mix(a,b,w);
  if (b.x>0.0 && b.y>0.0) return textureLod(uNoise,(at+0.5)/128.0,0.0).r;
  // Wrap the shortened noise lattice at both tile edges.
  return mix(mix(texelFetch(uNoise,ivec2(a),0).r,texelFetch(uNoise,ivec2(b.x,a.y),0).r,w.x),
             mix(texelFetch(uNoise,ivec2(a.x,b.y),0).r,texelFetch(uNoise,ivec2(b),0).r,w.x),w.y);
}
float shapeAt(vec2 at){
  float f = 0.52*cell(at,7.0)+0.28*cell(at+0.17,15.0)+0.14*cell(at+0.41,34.0)+0.06*cell(at,83.0);
  // (from 0.9 on the gaps close: at 1 there is no blue left)
  float edge = 0.78 - 0.31*cover - 0.15*smoothstep(0.6,0.88,cover) - 0.15*smoothstep(0.9,1.0,cover);
  return smoothstep(edge-0.12, edge+0.24, f);
}
void main(){
  float extinction=0.0;
  for (int i=0;i<10;++i) {
    float h=(float(i)+0.5)/10.0;
    vec2 uv=screenUV+uCloudSlope*(h*cloudDepth/cloudPeriod);
    extinction += cloudDensity(shapeAt(uv),h,uv);
  }
  float shape=shapeAt(screenUV);
  float upSun=shapeAt(screenUV+uCloudSlope*1.35/cloudPeriod);
  gl_FragColor=vec4(shape,1.0-exp(-extinction*0.52),clamp(0.5+1.6*(shape-upSun),0.0,1.0),1.0);
}
`

// Reverse the island's visual curvature along a ray. Use the far intersection,
// so a high, pulled-back camera never puts a cloud in front of the player.
// The picture: the clouds' own light, and in alpha how much of the sky behind comes through (SkyDome lays them over it).
const MARCH = `
varying vec2 screenUV;
uniform mat4 unproject;
uniform vec3 eye, uCloudSun, horizon, zenith, lightTint;
uniform float bend, cover, horizonAngle, soft, gloom;
uniform vec2 focusXZ, forwardXZ;
uniform int steps;
${CLOUD_PROJECT}
${CLOUD_DENSITY}
float crossHeight(vec3 ray,float height) {
  float f=dot(forwardXZ,ray.xz);
  float d=dot(forwardXZ,eye.xz-focusXZ);
  float a=bend*f*f, b=ray.y+2.0*bend*f*d;
  float c=eye.y+bend*d*d-height;
  if(a<0.000001) return b>0.0 ? max(-c/b,0.0) : 10000.0;
  return max(0.0,(-b+sqrt(max(0.0,b*b-4.0*a*c)))/(2.0*a));
}
void main() {
  vec4 p=unproject*vec4(screenUV*2.0-1.0,0.0,1.0);
  vec3 ray=normalize(p.xyz/p.w-eye);
  float start=crossHeight(ray,uCloudBase);
  float endAt=crossHeight(ray,uCloudBase+cloudDepth);
  float cosine=max(0.0,dot(ray,uCloudSun));
  float trans=1.0;
  vec3 result=vec3(0.);
  float ds=(endAt-start)/float(steps);
  // far off, and low over the sea, they are lost in the air
  float up=atan(ray.y,dot(forwardXZ,ray.xz))-horizonAngle;
  float haze=(1.0-smoothstep(85.0,160.0,start))*(1.0-exp(-max(up,0.0)/soft));
  if (haze>0.0 && ds>0.0) {
    // Static interleaved gradient noise breaks up slice bands without temporal flicker.
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
    for(int i=0;i<48;++i){
      if(i>=steps || trans<0.012) break;
      vec3 world=eye+ray*(start+ds*(float(i)+jitter));
      float z=dot(forwardXZ,world.xz-focusXZ);
      float h=(world.y+bend*z*z-uCloudBase)/cloudDepth;
      vec2 uv=cloudUV(world.xz);
      vec3 field=textureLod(uCloudField,uv,0.0).rgb;
      float rho=cloudDensity(field.r,h,uv);
      if(rho<0.002) continue;
      float absorb=1.0-exp(-rho*ds*0.66);
      // Follow a short ray from the sample towards the sun to shade folds.
      vec2 toSun=uCloudSlope*cloudDepth/cloudPeriod;
      float blocker=textureLod(uCloudField,uv+0.18*toSun,0.0).r;
      float farBlocker=textureLod(uCloudField,uv+0.43*toSun,0.0).r;
      float litPath=exp(-1.25*smoothstep(h-0.05,h+0.16,0.82*blocker)
                        -0.95*smoothstep(h+0.18,h+0.39,0.82*farBlocker));
      float glow=clamp(0.03+0.4*h+0.38*(field.b-0.5)+0.74*litPath,0.0,1.0);
      float rim=pow(cosine,5.0)*(1.0-rho)*0.7;
      vec3 shade=mix(horizon,zenith,0.4)*vec3(0.62,0.65,0.72)*(1.0-0.3*gloom);
      vec3 lit=horizon*0.55+lightTint*(1.12-0.58*cover)*(1.0-0.8*gloom);
      vec3 source=mix(shade,lit,glow)+lightTint*rim;
      result+=trans*absorb*source;
      trans*=1.0-absorb;
    }
  }
  gl_FragColor=vec4(result*haze,mix(1.0,trans,haze));
}
`

function quad(fragmentShader: string, uniforms: ShaderMaterial['uniforms']) {
  return new FullScreenQuad(new ShaderMaterial({ vertexShader: SCREEN_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false }))
}

/** Rows of the clouds' picture kept under the horizon: the picture is stretched, and a wave may dip. */
const UNDER = 2

export class CloudLayer {
  private tile = named(new WebGLRenderTarget(256, 256, { depthBuffer: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping }), 'cloud.tile')
  private sky = named(new WebGLRenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType }), 'cloud.sky')
  private cover = { value: 0 }
  private bake: FullScreenQuad
  private march: FullScreenQuad
  private bend = { value: 0 }
  private focusXZ = { value: new Vector2() }
  private steps = { value: 24 }
  private bakedCover = -1
  private slope = new Vector2()
  constructor(
    private uniforms: SceneUniforms,
    shared: SkyUniforms,
  ) {
    this.bake = quad(BAKE, { ...uniforms.cloud, ...uniforms.noise, cover: this.cover })
    this.march = quad(MARCH, {
      ...uniforms.cloud,
      ...uniforms.noise,
      ...shared,
      cover: this.cover,
      bend: this.bend,
      focusXZ: this.focusXZ,
      steps: this.steps,
    })
  }
  /** The clouds over the island (rgb: their light, a: what comes through), right above the horizon's row only. */
  get picture(): Texture {
    return this.sky.texture
  }
  /** No clouds over this place: none in the water either. */
  hide(): void {
    this.uniforms.cloud.uCloudBase.value = 0
  }
  /**
   * The clouds' shadows for all that is lit, whatever the camera sees; and their picture, if any sky is in view:
   * `size` — of the picture, in pixels, `row` — where the horizon stands in the picture (a share of its height), `crest` — where the world begins to roll.
   */
  draw(
    renderer: WebGLRenderer,
    size: { width: number; height: number },
    sun: Vector3,
    base: number,
    cover: number,
    steps: number,
    row: number,
    crest: { x: number; z: number },
    bend: number,
  ): void {
    const prev = renderer.getRenderTarget()
    this.cover.value = cover
    this.uniforms.cloud.uCloudBase.value = base
    this.uniforms.cloud.uCloudSun.value.copy(sun)
    this.slope.set(sun.x, sun.z).divideScalar(Math.max(0.08, sun.y))
    if (Math.abs(cover - this.bakedCover) > 0.002 || this.uniforms.cloud.uCloudSlope.value.distanceToSquared(this.slope) > 0.000004) {
      this.uniforms.cloud.uCloudSlope.value.copy(this.slope)
      this.bakedCover = cover
      renderer.setRenderTarget(this.tile)
      this.bake.render(renderer)
    }
    this.uniforms.cloud.uCloudField.value = this.tile.texture
    if (row < 1) {
      const w = Math.ceil(size.width / 2)
      const h = Math.ceil(size.height / 2)
      this.sky.setSize(w, h)
      const from = Math.min(h - 1, Math.max(0, Math.floor(row * h) - UNDER))
      this.sky.scissorTest = true
      this.sky.scissor.set(0, from, w, h - from)
      this.bend.value = bend
      this.focusXZ.value.set(crest.x, crest.z)
      this.steps.value = steps
      renderer.setRenderTarget(this.sky)
      this.march.render(renderer)
    }
    renderer.setRenderTarget(prev)
  }
  dispose(): void {
    this.hide()
    this.uniforms.cloud.uCloudField.value = null
    for (const q of [this.bake, this.march]) {
      q.material.dispose()
      q.dispose()
    }
    this.sky.dispose()
    this.tile.dispose()
  }
}
