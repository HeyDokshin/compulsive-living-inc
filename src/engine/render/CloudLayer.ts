import { named } from './renderStats'
import type { SceneUniforms } from './SceneUniforms'
import {
  Color,
  HalfFloatType,
  Matrix4,
  Mesh,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Scene,
  Vector3,
  type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { SceneLighting } from './SceneLighting'
import type { IsoCamera } from './IsoCamera'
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
  float edge = 0.78 - 0.31*cover - 0.15*smoothstep(0.75,1.0,cover);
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
const SKY = `
varying vec2 screenUV;
uniform mat4 unproject;
uniform vec3 eye, uCloudSun, horizon, zenith, lightTint;
uniform float bend, cover;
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
  float blue=smoothstep(-0.16,0.18,ray.y);
  vec3 sky=mix(horizon,zenith*vec3(0.29,0.56,0.92),blue);
  sky+=lightTint*pow(cosine,15.0)*0.4;
  float trans=1.0;
  vec3 result=vec3(0.);
  float ds=(endAt-start)/float(steps);
  float haze=1.0-smoothstep(85.0,160.0,start);
  if (haze>0.0 && ds>0.0) {
    // Static interleaved gradient noise breaks up slice bands without temporal flicker.
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
    for(int i=0;i<24;++i){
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
      vec3 shade=mix(horizon,zenith,0.55)*vec3(0.47,0.51,0.64);
      vec3 lit=horizon*0.55+lightTint*(1.12-0.58*cover);
      vec3 source=mix(shade,lit,glow)+lightTint*rim;
      result+=trans*absorb*source;
      trans*=1.0-absorb;
    }
  }
  gl_FragColor=vec4(mix(sky,result+sky*trans,haze),1.0);
}
`

function quad(fragmentShader: string, uniforms: ShaderMaterial['uniforms']) {
  return new FullScreenQuad(new ShaderMaterial({ vertexShader: SCREEN_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false }))
}

export class CloudLayer {
  private tile = named(new WebGLRenderTarget(256, 256, { depthBuffer: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping }), 'cloud.tile')
  private sky = named(new WebGLRenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType }), 'cloud.sky')
  private cover = { value: 0 }
  private bake: FullScreenQuad
  private view: ReturnType<CloudLayer['makeView']>
  private march: FullScreenQuad
  private backdrop = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: { picture: { value: this.sky.texture } },
      vertexShader: 'varying vec2 vScreen; void main(){ vScreen=uv;gl_Position=vec4(position.xy,1.0,1.0); }',
      fragmentShader: 'varying vec2 vScreen;uniform sampler2D picture;void main(){ gl_FragColor=texture2D(picture,vScreen); }',
      depthWrite: false,
    }),
  )
  private bakedCover = -1
  private slope = new Vector2()
  private size = new Vector2()
  constructor(
    private uniforms: SceneUniforms,
    scene: Scene,
  ) {
    this.bake = quad(BAKE, { ...uniforms.cloud, ...uniforms.noise, cover: this.cover })
    this.view = this.makeView()
    this.march = quad(SKY, this.view)
    this.backdrop.frustumCulled = false
    this.backdrop.renderOrder = 10000
    this.backdrop.visible = false
    scene.add(this.backdrop)
  }
  private makeView() {
    return {
      ...this.uniforms.cloud,
      ...this.uniforms.noise,
      cover: this.cover,
      unproject: { value: new Matrix4() },
      eye: { value: new Vector3() },
      horizon: { value: new Color() },
      zenith: { value: new Color() },
      lightTint: { value: new Color() },
      bend: { value: 0 },
      focusXZ: { value: new Vector2() },
      forwardXZ: { value: new Vector2() },
      steps: { value: 24 },
    }
  }
  get visible(): boolean {
    return this.backdrop.visible
  }
  hide(): void {
    this.backdrop.visible = false
    this.uniforms.cloud.uCloudBase.value = 0
  }
  draw(
    renderer: WebGLRenderer,
    iso: Pick<IsoCamera, 'camera' | 'target'>,
    forward: Vector2,
    bend: number,
    base: number,
    cover: number,
    light: Pick<SceneLighting, 'sunDir' | 'sun' | 'ambient'>,
    background: Color,
    layers: boolean,
  ): void {
    const { camera, target: focus } = iso
    camera.updateMatrixWorld()
    const sun = light.sunDir
    const prev = renderer.getRenderTarget()
    const u = this.view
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
    const dir = camera.matrixWorld.elements
    this.backdrop.visible = dir[9]! < Math.sin(((camera.fov * 0.5 + 14) * Math.PI) / 180)
    if (this.visible) {
      renderer.getDrawingBufferSize(this.size)
      this.sky.setSize(Math.ceil(this.size.x / 2), Math.ceil(this.size.y / 2))
      u.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
      u.eye.value.copy(camera.position)
      u.focusXZ.value.set(focus.x, focus.z)
      u.forwardXZ.value.copy(forward)
      u.bend.value = bend
      u.horizon.value.copy(background)
      const daylight = Math.min(1, background.r + background.g)
      u.zenith.value.copy(light.ambient.color).multiplyScalar(0.18 + 0.82 * daylight)
      u.lightTint.value.copy(light.sun.color).multiplyScalar(daylight)
      u.steps.value = layers ? 4 : 24
      renderer.setRenderTarget(this.sky)
      this.march.render(renderer)
    }
    renderer.setRenderTarget(prev)
  }
  dispose(): void {
    this.hide()
    this.uniforms.cloud.uCloudField.value = null
    this.backdrop.removeFromParent()
    this.backdrop.geometry.dispose()
    this.backdrop.material.dispose()
    for (const q of [this.bake, this.march]) {
      q.material.dispose()
      q.dispose()
    }
    this.sky.dispose()
    this.tile.dispose()
  }
}
