import { named } from './renderStats'
import type { SceneUniforms } from './SceneUniforms'
import type { Sight } from './Sight'
import {
  Box3,
  DepthTexture,
  Frustum,
  HalfFloatType,
  Matrix4,
  NearestFilter,
  Uniform,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type BufferGeometry,
  type Material,
  type Mesh,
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

/** Pixels drawn round the water's part of the picture: refraction looks up to 8 pixels aside (four taps there), waves lift the surface a little. */
const MARGIN = 24

/** The grid (blocks) water is split by to see whether any is in view: fine enough to tell a sea's near edge from its far one. */
const PART = 8

/**
 * Boxes round a geometry's triangles, gathered by the grid cell each triangle's middle is in. Every triangle
 * lies whole inside one of them, however coarse it is, so nothing drawn is outside them all. The first box is
 * round them all: most water is far out of view, and one box says so.
 */
function boxesOf(geometry: BufferGeometry): Box3[] {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  const count = index ? index.count : position.count
  const parts = new Map<string, Box3>()
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const
  for (let i = 0; i < count; i += 3) {
    for (let j = 0; j < 3; j++) corners[j]!.fromBufferAttribute(position, index ? index.getX(i + j) : i + j)
    const [a, b, c] = corners
    const key = `${Math.floor((a.x + b.x + c.x) / (3 * PART))}:${Math.floor((a.z + b.z + c.z) / (3 * PART))}`
    let part = parts.get(key)
    if (!part) parts.set(key, (part = new Box3()))
    part.expandByPoint(a).expandByPoint(b).expandByPoint(c)
  }
  const whole = new Box3()
  for (const part of parts.values()) whole.union(part)
  return [whole, ...parts.values()]
}

/** A water geometry's boxes, where its mesh puts them: kept until that moves. */
interface Placed {
  local: Box3[]
  world: Box3[]
  matrix: Matrix4
}

/** Current-frame, linear HDR color and opaque depth. Never sample the target being drawn.
 * Drawn only while some water is inside the camera's view, and only the part of the picture that water is
 * in (the rest is left empty, which the water reads as "nothing there"): it is a second drawing of the island,
 * and its pixels are the dearest of the frame.
 * Include submerged marks (negative render order), but not the water surface, dry line,
 * splashes or UI-like transparent overlays, which are drawn by the regular scene pass.
 * Layer masks are used rather than hiding parents: children and lights retain their own state.
 */
export class WaterOptics {
  private readonly target = named(
    new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthTexture: new DepthTexture(1, 1, UnsignedIntType),
    }),
    'water.optics',
  )
  private readonly excluded: Object3D[] = []
  private readonly masks: number[] = []
  private hasWater = false
  private readonly frustum = new Frustum()
  private readonly viewProjection = new Matrix4()
  private readonly box = new Box3()
  /** The part of the picture water is in (clip space, −1…1), gathered while looking for it. */
  private readonly seen = { x0: 1, y0: 1, x1: -1, y1: -1 }
  /** Made once a geometry (a remeshed chunk brings a new one). */
  private readonly placed = new WeakMap<BufferGeometry, Placed>()

  constructor(
    private readonly uniforms: ReturnType<typeof createWaterOpticsUniforms>,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly surface: Material,
    private readonly roll: Pick<SceneUniforms['style'], 'uCurve' | 'uCurveCenter' | 'uCurveDir'>,
    /** The ground in the way: water behind it is not in the picture (none: nothing hides water). */
    private readonly sight: Pick<Sight, 'hides'> | null = null,
  ) {}

  private readonly collect = (o: Object3D) => {
    const m = (o as Object3D & { material?: Material | Material[] }).material
    if (!m || !(o.layers.mask & this.camera.layers.mask)) return
    const water = Array.isArray(m) ? m.every((mat) => mat === this.surface) : m === this.surface
    if (water) this.hasWater ||= this.inPicture(o as Mesh)
    const overlay = o.renderOrder >= 0 && (Array.isArray(m) ? m.every((mat) => mat.transparent && !mat.depthWrite) : m.transparent && !m.depthWrite)
    if (water || overlay) {
      this.excluded.push(o)
      this.masks.push(o.layers.mask)
      o.layers.mask = 0
    }
  }

  /** Can any of this water show in the picture? */
  private inPicture(mesh: Mesh): boolean {
    const boxes = this.place(mesh)
    if (!this.sees(boxes[0]!)) return false
    let any = false
    for (let i = 1; i < boxes.length; i++) {
      const box = boxes[i]!
      if (!this.sees(box) || this.hidden(box)) continue
      any = true
      this.cover(this.box)
    }
    return any
  }

  /** Is the water in this box behind a rise of the ground? */
  private hidden(box: Box3): boolean {
    const { min, max } = box
    return this.sight !== null && this.sight.hides((min.x + max.x) / 2, (min.z + max.z) / 2, Math.hypot(max.x - min.x, max.z - min.z) / 2, max.y)
  }

  /** Widen the part of the picture to hold this box (as `sees` left it: lowered with the world's roll). */
  private cover(box: Box3): void {
    const e = this.viewProjection.elements
    const seen = this.seen
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? box.max.x : box.min.x
      const y = i & 2 ? box.max.y : box.min.y
      const z = i & 4 ? box.max.z : box.min.z
      const w = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!
      if (w <= 1e-6) {
        // a corner behind the eye: where it would land in the picture says nothing
        seen.x0 = seen.y0 = -1
        seen.x1 = seen.y1 = 1
        return
      }
      const px = (e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) / w
      const py = (e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) / w
      seen.x0 = Math.min(seen.x0, px)
      seen.x1 = Math.max(seen.x1, px)
      seen.y0 = Math.min(seen.y0, py)
      seen.y1 = Math.max(seen.y1, py)
    }
  }

  private place(mesh: Mesh): Box3[] {
    mesh.updateWorldMatrix(true, false)
    let placed = this.placed.get(mesh.geometry)
    if (!placed) {
      const local = boxesOf(mesh.geometry)
      // a zero matrix is no mesh's: the first look places the boxes
      placed = { local, world: local.map(() => new Box3()), matrix: new Matrix4().multiplyScalar(0) }
      this.placed.set(mesh.geometry, placed)
    }
    if (!placed.matrix.equals(mesh.matrixWorld)) {
      placed.matrix.copy(mesh.matrixWorld)
      for (let i = 0; i < placed.local.length; i++) placed.world[i]!.copy(placed.local[i]!).applyMatrix4(mesh.matrixWorld)
    }
    return placed.world
  }

  /** Is the box in view once lowered as the rolling world lowers the vertices inside it (see `stylize`)? */
  private sees(world: Box3): boolean {
    const box = this.box.copy(world)
    const curve = this.roll.uCurve.value
    if (curve > 0) {
      const at = this.roll.uCurveCenter.value
      const dir = this.roll.uCurveDir.value
      // how far along the roll the box reaches: from the least of its corners to the greatest
      const x0 = (box.min.x - at.x) * dir.x
      const x1 = (box.max.x - at.x) * dir.x
      const z0 = (box.min.z - at.z) * dir.y
      const z1 = (box.max.z - at.z) * dir.y
      const from = Math.min(x0, x1) + Math.min(z0, z1)
      const to = Math.max(x0, x1) + Math.max(z0, z1)
      // water across the roll's crest is not lowered there at all
      const least = from > 0 ? from : to < 0 ? to : 0
      box.min.y -= curve * Math.max(from * from, to * to)
      box.max.y -= curve * least * least
    }
    return this.frustum.intersectsBox(box)
  }

  reset(): void {
    this.uniforms.uWaterCapture.value = this.uniforms.uOpticsReady.value = 0
    this.uniforms.uOpticsColor.value = this.uniforms.uOpticsDepth.value = null
  }

  capture(renderer: WebGLRenderer, width: number, height: number): boolean {
    this.reset()
    if (width < 1 || height < 1) return false
    this.hasWater = false
    const seen = this.seen
    seen.x0 = seen.y0 = 1
    seen.x1 = seen.y1 = -1
    // the camera has moved since it was last drawn with
    this.camera.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse))
    const previous = renderer.getRenderTarget()
    const autoClear = renderer.autoClear
    const autoDepth = renderer.autoClearDepth
    const autoColor = renderer.autoClearColor
    try {
      this.scene.traverseVisible(this.collect)
      if (!this.hasWater) return false
      this.target.setSize(width, height)
      renderer.autoClear = renderer.autoClearDepth = renderer.autoClearColor = true
      // all of it emptied first: outside the water's part nothing is found, never last frame's picture
      this.target.scissorTest = false
      renderer.setRenderTarget(this.target)
      renderer.clear()
      const x0 = Math.max(0, Math.floor((seen.x0 * 0.5 + 0.5) * width) - MARGIN)
      const y0 = Math.max(0, Math.floor((seen.y0 * 0.5 + 0.5) * height) - MARGIN)
      const x1 = Math.min(width, Math.ceil((seen.x1 * 0.5 + 0.5) * width) + MARGIN)
      const y1 = Math.min(height, Math.ceil((seen.y1 * 0.5 + 0.5) * height) + MARGIN)
      this.target.scissor.set(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0))
      this.target.scissorTest = true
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
