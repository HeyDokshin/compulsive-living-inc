import {
  DepthTexture,
  HalfFloatType,
  Matrix4,
  NearestFilter,
  Uniform,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type Material,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three'

/** What the water and what is under it read of the captured scene (one set a picture, see SceneUniforms). */
export const createWaterOpticsUniforms = () => ({
  uWaterCapture: new Uniform(0),
  uOpticsReady: new Uniform(0),
  uOpticsColor: new Uniform<Texture | null>(null),
  uOpticsDepth: new Uniform<Texture | null>(null),
  uOpticsSize: new Uniform(new Vector2(1, 1)),
  uOpticsInverse: new Uniform(new Matrix4()),
  uOpticsWorld: new Uniform(new Matrix4()),
})

/** Current-frame, linear HDR color and opaque depth. Never sample the target being drawn.
 * Include submerged marks (negative render order), but not the water surface, dry line,
 * splashes or UI-like transparent overlays, which are drawn by the regular scene pass.
 * Layer masks are used rather than hiding parents: children and lights retain their own state.
 */
export class WaterOptics {
  private readonly target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthTexture: new DepthTexture(1, 1, UnsignedIntType),
  })
  private readonly excluded: Object3D[] = []
  private readonly masks: number[] = []
  private hasWater = false

  constructor(
    private readonly uniforms: ReturnType<typeof createWaterOpticsUniforms>,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly surface: Material,
  ) {}

  private readonly collect = (o: Object3D) => {
    const m = (o as Object3D & { material?: Material | Material[] }).material
    if (!m || !(o.layers.mask & this.camera.layers.mask)) return
    const water = Array.isArray(m) ? m.every((mat) => mat === this.surface) : m === this.surface
    if (water) this.hasWater = true
    const overlay = o.renderOrder >= 0 && (Array.isArray(m) ? m.every((mat) => mat.transparent && !mat.depthWrite) : m.transparent && !m.depthWrite)
    if (water || overlay) {
      this.excluded.push(o)
      this.masks.push(o.layers.mask)
      o.layers.mask = 0
    }
  }

  reset(): void {
    this.uniforms.uWaterCapture.value = this.uniforms.uOpticsReady.value = 0
    this.uniforms.uOpticsColor.value = this.uniforms.uOpticsDepth.value = null
  }

  capture(renderer: WebGLRenderer, width: number, height: number): boolean {
    this.reset()
    if (width < 1 || height < 1) return false
    this.hasWater = false
    const previous = renderer.getRenderTarget()
    const autoClear = renderer.autoClear
    const autoDepth = renderer.autoClearDepth
    const autoColor = renderer.autoClearColor
    try {
      this.scene.traverseVisible(this.collect)
      if (!this.hasWater) return false
      this.target.setSize(width, height)
      renderer.autoClear = renderer.autoClearDepth = renderer.autoClearColor = true
      // The bed is captured without its fallback tint. Transmission below absorbs that
      // light exactly once; the ordinary scene keeps the old tint for rejected samples.
      this.uniforms.uWaterCapture.value = 1
      renderer.setRenderTarget(this.target)
      renderer.render(this.scene, this.camera)
      this.uniforms.uOpticsSize.value.set(width, height)
      this.uniforms.uOpticsInverse.value.copy(this.camera.projectionMatrixInverse)
      this.uniforms.uOpticsWorld.value.copy(this.camera.matrixWorld)
      this.uniforms.uOpticsColor.value = this.target.texture
      this.uniforms.uOpticsDepth.value = this.target.depthTexture
      this.uniforms.uOpticsReady.value = 1
      return true
    } finally {
      // Always restore, including when changing world or if a render hook throws.
      for (let i = 0; i < this.excluded.length; i++) this.excluded[i]!.layers.mask = this.masks[i]!
      this.excluded.length = this.masks.length = 0
      this.uniforms.uWaterCapture.value = 0
      renderer.autoClear = autoClear
      renderer.autoClearDepth = autoDepth
      renderer.autoClearColor = autoColor
      renderer.setRenderTarget(previous)
    }
  }

  dispose(): void {
    this.reset()
    this.target.dispose()
  }
}

/** Geometry-aware refraction, not a second transparent layer.
 * The original camera depth is reconstructed before testing a distorted sample.
 * The roll of the island is undone for waterline tests, while the ray length is
 * measured in rendered view space. Four depth-validated taps preserve silhouettes
 * and avoid bilinear color bleeding from banks or the dry half of a float.
 */
export const WATER_OPTICS_GLSL = `
#ifdef WATER_REFRACTION
uniform highp sampler2D uOpticsColor,uOpticsDepth;
uniform mat4 uOpticsInverse,uOpticsWorld;
uniform vec2 uOpticsSize;
uniform float uOpticsReady,uRefractionStrength,uBedTint,uDaylight;
uniform float uCurve;
uniform vec3 uCurveCenter;
uniform vec2 uCurveDir;

struct OpticalHit {
  float path;
  float valid;
};

OpticalHit opticalHit(vec2 uv, vec3 surfaceView, float waterY) {
  vec2 border=0.5/uOpticsSize;
  if(any(lessThan(uv,border)) || any(greaterThan(uv,1.-border))) return OpticalHit(0.,0.);
  float d=textureLod(uOpticsDepth,uv,0.).r;
  if(d>=1.-1e-7) return OpticalHit(0.,0.);
  vec4 p=uOpticsInverse*vec4(uv*2.-1.,d*2.-1.,1.);
  if(p.w<=0.) return OpticalHit(0.,0.);
  vec3 view=p.xyz/p.w;
  if(view.z>=surfaceView.z-.006) return OpticalHit(0.,0.);
  vec3 world=(uOpticsWorld*vec4(view,1.)).xyz;
  float bend=dot(world.xz-uCurveCenter.xz,uCurveDir);
  world.y+=uCurve*bend*bend;
  // The fade is entirely underwater so a dry bank or float cannot supply color.
  float level=waterY;
  float sameWater=1.;
  vec2 at=waterUV(world.xz);
  if(islandWater(at) && uHasShore>.5) {
    vec2 info=shoreInfo(at);
    sameWater=info.y>.01 ? 1.-smoothstep(.08,.35,abs(info.x-waterY)) : 0.;
    level=min(level,info.x);
  }
  return OpticalHit(length(view-surfaceView),sameWater*smoothstep(0.,.065,level-world.y));
}

vec3 opticalTransmission(vec3 color,float path,float kind) {
  // Red attenuates first; siltier pond/river water scatters earlier than open sea.
  float density=mix(1.32,mix(1.13,.82,seaSurf(kind)),step(.5,kind));
  float opticalDepth=min(path,12.)*density*uBedTint;
  vec3 extinction=vec3(1.12,.34,.18);
  vec3 trans=exp(-opticalDepth*extinction);
  float cloud=1.-exp(-opticalDepth*.44);
  vec3 scatter=mix(uWaterShallow,uWaterDeep,1.-exp(-path/max(.2,uClarity)));
  scatter*=mix(.13,.52,uDaylight)*(1.-.32*uRain);
  return color*trans+scatter*cloud*(1.-trans);
}

vec4 waterTransmission(vec3 surfaceView,vec3 n,float waterY,float kind,float edge) {
  vec2 uv=gl_FragCoord.xy/uOpticsSize;
  OpticalHit base=opticalHit(uv,surfaceView,waterY);
  if(base.valid<.001) return vec4(0.);
  vec3 direct=textureLod(uOpticsColor,uv,0.).rgb;
  vec3 initial=opticalTransmission(direct,base.path,kind);
  // Snell (air/water 1:1.333); predominantly the deviation from the flat-water
  // ray, with a small planar bend. The effect shrinks for shallow hits and
  // near the shoreline. Limit it in pixels as well as in world space.
  vec3 eye=normalize(surfaceView);
  vec3 flatN=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
  vec3 ray=refract(eye,n,0.75019);
  vec3 flatRay=refract(eye,flatN,0.75019);
  vec2 shift=(ray.xy-flatRay.xy)+.12*(flatRay.xy-eye.xy);
  vec2 lens=.5/vec2(uOpticsInverse[0][0],uOpticsInverse[1][1]);
  vec2 pixelDir=shift*min(.48,base.path*.18)*uOpticsSize*lens/max(1.,-surfaceView.z);
  pixelDir*=uRefractionStrength*edge*smoothstep(.035,.26,base.path);
  pixelDir*=min(1.,8./max(.001,length(pixelDir)));
  if(dot(pixelDir,pixelDir)<1e-6) return vec4(initial,base.valid);
  vec2 displaced=uv+pixelDir/uOpticsSize;
  // Depth-aware bilinear sampling: never drag the bank color into the water.
  vec2 px=displaced*uOpticsSize-.5;
  vec2 lo=floor(px), f=fract(px);
  vec3 sum=vec3(0.);
  float total=0.;
  float tolerance=clamp(base.path*.20,.045,.18);
  for(int i=0;i<4;++i) {
    vec2 off=vec2(float(i%2),float(i/2));
    vec2 tap=(lo+off+.5)/uOpticsSize;
    OpticalHit hit=opticalHit(tap,surfaceView,waterY);
    float continuity=1.-smoothstep(tolerance,2.*tolerance,abs(hit.path-base.path));
    vec2 w=mix(1.-f,f,off);
    float a=w.x*w.y*hit.valid*continuity;
    if(a>.0001) {
      sum+=opticalTransmission(textureLod(uOpticsColor,tap,0.).rgb,hit.path,kind)*a;
      total+=a;
    }
  }
  // Rejected taps contribute the original, undistorted underwater pixel.
  return vec4(sum+initial*(1.-clamp(total,0.,1.)),base.valid);
}
#endif
`
