/**
 * The sky behind the island: its gradient from the drawn horizon up, the sun, the moon as full as it is tonight and the
 * stars, with the clouds (CloudLayer) laid over them. One quad at the back of the picture, drawn only where nothing
 * stands in front: a few instructions a pixel, on every quality level.
 */
import { Color, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4, type Material, type Scene, type Texture } from 'three'

/** What the sky and its clouds are drawn by (one set, both read it). */
export const createSkyUniforms = () => ({
  /** From the picture to the world, and where the camera stands. */
  unproject: { value: new Matrix4() },
  eye: { value: new Vector3() },
  /** The way it looks (x, z), and where the sea ends for it (see horizon.ts, radians). */
  forwardXZ: { value: new Vector2() },
  horizonAngle: { value: 0 },
  /** The colours at the horizon and high up, and the light the clouds take. */
  horizon: { value: new Color() },
  zenith: { value: new Color() },
  lightTint: { value: new Color() },
  /** Over how many radians the horizon's colour gives way. */
  gradient: { value: 0.2 },
  /** Over how many radians the clouds come out of the haze over the sea. */
  soft: { value: 0.03 },
  /** How little of its sun the day has left (0 … 1: none). */
  gloom: { value: 0 },
})
export type SkyUniforms = ReturnType<typeof createSkyUniforms>

/** The numbers of the picture, for both ways it is drawn: GLSL here, nodes in nodes/sky.ts. */
export const SKY = {
  turn: 6.2831853,
  hash: { by: [0.1031, 0.103, 0.0973], add: 33.33 },
  /** The clouds are read so far to each side of a point (of their own pixels), and hide all behind them from `shut` on. */
  clouds: { tap: 0.75, shut: 0.01 },
  sun: {
    /** Its glow, near and far: how bright, and how fast it falls (in its own radii). */
    glow: [
      [0.34, 0.42],
      [0.1, 0.1],
    ],
    white: [1, 0.91, 0.74],
    whiter: 0.65,
    bright: 2.6,
    edge: 0.9,
    /** Between these its disc comes through a cloud. */
    veil: [0.35, 0.9],
  },
  moon: {
    glow: [
      [0.24, 0.75],
      [0.09, 0.16],
    ],
    color: [1, 0.97, 0.88],
    bright: 1.7,
    /** Its face is worked out so far from the middle, and its rim is so many pixels soft. */
    reach: 1.1,
    rim: 2,
    /** Where the light ends on it. */
    dusk: [-0.06, 0.16],
    /** The seas: two sizes of blots (scale, shift, share), from where to where they show, how dark they are. */
    blots: [
      [1.9, 4.3, 0.7],
      [4.6, 1.9, 0.3],
    ],
    seas: [0.42, 0.72],
    dark: 0.2,
    limb: [0.86, 0.14],
  },
  stars: {
    color: [0.93, 0.95, 1],
    /** Big ones and small ones: cells round the sky, the share of them with a star. */
    big: [150, 0.55],
    small: [330, 0.5],
    /** The small ones: how bright and how big beside the big ones, and their net set off. */
    less: 0.55,
    smaller: 0.6,
    off: 0.37,
    /** Over how many radians they come out of the haze. */
    low: 0.07,
    seeds: [3.7, 11.3, 27.1, 41],
    place: [0.2, 0.6],
    size: [0.55, 0.6],
    /** None is smaller than so many pixels. */
    least: 1.3,
    twinkle: [0.78, 0.22],
    pace: [0.8, 1.7],
    phase: 97,
    light: [0.3, 0.7],
  },
  /** Over how many radians the mist thins out, and the deep shows under the horizon. */
  mist: 0.3,
  under: 0.03,
} as const

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))
const v = (n: readonly number[]) => `vec${n.length}(${n.map(f).join(', ')})`
const { sun: S, moon: M, stars: A } = SKY
const TURN = f(SKY.turn)
const glow = (of: readonly (readonly [number, number])[], far: string) => of.map(([bright, fall]) => `${f(bright)} * exp(-${far} * ${f(fall)})`).join(' + ')

const FRAGMENT = `
varying vec2 vScreen;
varying vec3 vRay;
uniform vec2 forwardXZ;
uniform float horizonAngle, gradient;
uniform vec3 horizon, zenith, under;
uniform sampler2D clouds;
uniform float cloudy;
uniform vec4 sunAt, moonAt;
uniform vec3 sunColor, moonColor;
uniform float fog;
uniform float moonAge, stars, starSize, pixel, time;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * ${v(SKY.hash.by)}); q += dot(q, q.yzx + ${f(SKY.hash.add)}); return fract((q.x + q.y) * q.z); }
float blot(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** Stars in a net of \`round\` cells round the sky, in \`share\` of them; none is smaller than the picture can hold still. */
float starsIn(vec2 at, float round, float share, float size) {
  vec2 net = at * round / ${TURN};
  vec2 cell = floor(net);
  cell.x = mod(cell.x, round);
  float kind = hash(cell + ${f(A.seeds[0])});
  if (kind > share) return 0.0;
  vec2 off = fract(net) - (${f(A.place[0])} + ${f(A.place[1])} * vec2(hash(cell + ${f(A.seeds[1])}), hash(cell + ${f(A.seeds[2])})));
  float big = kind / share;
  float r = max(size * (${f(A.size[0])} + ${f(A.size[1])} * big * big), pixel * ${f(A.least)});
  float d = length(off) * ${TURN} / round / r;
  float twinkle = ${f(A.twinkle[0])} + ${f(A.twinkle[1])} * sin(time * (${f(A.pace[0])} + ${f(A.pace[1])} * hash(cell + ${f(A.seeds[3])})) + kind * ${f(A.phase)});
  return exp(-d * d) * (${f(A.light[0])} + ${f(A.light[1])} * big * big) * twinkle;
}
/** The moon's face at p (its radius is 1): lit from the right while it grows, from the left while it wanes. */
vec3 moonFace(vec2 p, float far) {
  float z = sqrt(max(0.0, 1.0 - far * far));
  float turn = moonAge * ${TURN};
  float lit = smoothstep(${f(M.dusk[0])}, ${f(M.dusk[1])}, p.x * sin(turn) - z * cos(turn));
  float seas = smoothstep(${f(M.seas[0])}, ${f(M.seas[1])}, ${M.blots.map(([scale, off, share]) => `blot(p * ${f(scale)} + ${f(off)}) * ${f(share)}`).join(' + ')});
  return ${v(M.color)} * (1.0 - ${f(M.dark)} * seas) * (${f(M.limb[0])} + ${f(M.limb[1])} * z) * lit;
}
/** The clouds' small picture, its grain (each ray starts a little farther than its neighbour, see CloudLayer) evened out: stretched, it shows as a hatching. */
vec4 cloudsAt(vec2 at) {
  vec2 near = ${f(SKY.clouds.tap)} / vec2(textureSize(clouds, 0));
  return 0.25 * (texture2D(clouds, at + near) + texture2D(clouds, at - near)
    + texture2D(clouds, at + vec2(near.x, -near.y)) + texture2D(clouds, at + vec2(-near.x, near.y)));
}

void main() {
  vec3 ray = normalize(vRay);
  float up = atan(ray.y, dot(forwardXZ, ray.xz)) - horizonAngle;
  vec3 sky = mix(zenith, horizon, exp(-max(up, 0.0) / gradient));
  vec4 veil = up > 0.0 && cloudy > 0.0 ? cloudsAt(vScreen) : vec4(0.0, 0.0, 0.0, 1.0);
  if (up > 0.0 && veil.a > ${f(SKY.clouds.shut)}) {
    if (sunAt.w > 0.0) {
      float d = length(ray - sunAt.xyz) / sunAt.w;
      sky += sunColor * (${glow(S.glow, 'd')});
      // (nearly white: in the light's own colour it would be darker than the sky round it; in a thick cloud only its glow is left)
      sky = mix(sky, mix(sunColor, ${v(S.white)}, ${f(S.whiter)}) * ${f(S.bright)}, (1.0 - smoothstep(${f(S.edge)}, 1.0 + pixel / sunAt.w, d)) * smoothstep(${f(S.veil[0])}, ${f(S.veil[1])}, veil.a));
    }
    float hidden = 0.0;
    if (moonAt.w > 0.0) {
      vec3 off = ray - moonAt.xyz;
      float far = length(off) / moonAt.w;
      float full = 0.5 - 0.5 * cos(moonAge * ${TURN});
      sky += moonColor * full * (${glow(M.glow, 'far')});
      if (far < ${f(M.reach)}) {
        vec3 side = normalize(cross(moonAt.xyz, vec3(0.0, 1.0, 0.0)));
        vec2 p = vec2(dot(off, side), dot(off, cross(side, moonAt.xyz))) / moonAt.w;
        hidden = 1.0 - smoothstep(1.0 - ${f(M.rim)} * pixel / moonAt.w, 1.0, far);
        sky += moonColor * moonFace(p, far) * hidden * ${f(M.bright)};
      }
    }
    if (stars > 0.0) {
      vec2 at = vec2(atan(ray.x, ray.z) + 3.1415927, up);
      float light = starsIn(at, ${f(A.big[0])}, ${f(A.big[1])}, starSize) + ${f(A.less)} * starsIn(at + vec2(0.0, ${f(A.off)}), ${f(A.small[0])}, ${f(A.small[1])}, starSize * ${f(A.smaller)});
      sky += ${v(A.color)} * light * stars * (1.0 - hidden) * smoothstep(0.0, ${f(A.low)}, up);
    }
  }
  sky = sky * veil.a + veil.rgb;
  // a misty day: the mist over the sea stands into the sky
  sky = mix(sky, horizon, fog * exp(-max(up, 0.0) / ${f(SKY.mist)}));
  // the bed rolls out of sight before the water over it does: what shows through the last of the sea is the deep
  sky = mix(sky, under, smoothstep(0.0, ${f(SKY.under)}, -up));
  gl_FragColor = vec4(sky, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export class SkyDome {
  readonly uniforms
  private readonly quad: Mesh<PlaneGeometry, Material>
  private readonly glsl: ShaderMaterial

  constructor(shared: SkyUniforms, time: { value: number }, scene: Scene) {
    this.uniforms = {
      ...shared,
      time,
      clouds: { value: null as Texture | null },
      cloudy: { value: 0 },
      /** What is under the horizon, behind the water: the lit deep. */
      under: { value: new Color() },
      /** Where the sun and the moon stand (direction, and how big: radians; 0 — not in the sky), and their light. */
      sunAt: { value: new Vector4() },
      moonAt: { value: new Vector4() },
      sunColor: { value: new Color() },
      moonColor: { value: new Color() },
      /** The moon's age as a share of its month: 0 new, ½ full. */
      moonAge: { value: 0.5 },
      stars: { value: 0 },
      /** How misty the day is (0…1). */
      fog: { value: 0 },
      starSize: { value: 0.001 },
      /** How much of the sky a pixel holds (radians). */
      pixel: { value: 0.001 },
    }
    this.glsl = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
varying vec2 vScreen;
varying vec3 vRay;
uniform mat4 unproject;
uniform vec3 eye;
void main() {
  vScreen = uv;
  vec4 far = unproject * vec4(position.xy, 1.0, 1.0);
  vRay = far.xyz / far.w - eye;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
      fragmentShader: FRAGMENT,
      depthWrite: false,
    })
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.glsl)
    this.quad.name = 'sky'
    this.quad.frustumCulled = false
    // after all that is solid: only what is left of the picture is sky
    this.quad.renderOrder = 10000
    this.quad.visible = false
    scene.add(this.quad)
  }

  get visible(): boolean {
    return this.quad.visible
  }
  set visible(on: boolean) {
    this.quad.visible = on
  }

  /** Drawn by what `make` makes of its uniforms from now on (nodes/sky.ts); null: by GLSL again. */
  drawBy(make: ((uniforms: SkyDome['uniforms']) => Material) | null): void {
    if (this.quad.material !== this.glsl) this.quad.material.dispose()
    this.quad.material = make?.(this.uniforms) ?? this.glsl
  }

  dispose(): void {
    this.drawBy(null)
    this.quad.removeFromParent()
    this.quad.geometry.dispose()
    this.glsl.dispose()
  }
}
