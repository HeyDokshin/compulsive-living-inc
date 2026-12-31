/**
 * The sky behind the island: its gradient from the drawn horizon up, the sun, the moon as full as it is tonight and the
 * stars, with the clouds (CloudLayer) laid over them. One quad at the back of the picture, drawn only where nothing
 * stands in front: a few instructions a pixel, on every quality level.
 */
import { Color, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4, type Scene, type Texture } from 'three'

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

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float blot(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** Stars in a net of \`round\` cells round the sky, in \`share\` of them; none is smaller than the picture can hold still. */
float starsIn(vec2 at, float round, float share, float size) {
  vec2 net = at * round / 6.2831853;
  vec2 cell = floor(net);
  cell.x = mod(cell.x, round);
  float kind = hash(cell + 3.7);
  if (kind > share) return 0.0;
  vec2 off = fract(net) - (0.2 + 0.6 * vec2(hash(cell + 11.3), hash(cell + 27.1)));
  float big = kind / share;
  float r = max(size * (0.55 + 0.6 * big * big), pixel * 1.3);
  float d = length(off) * 6.2831853 / round / r;
  float twinkle = 0.78 + 0.22 * sin(time * (0.8 + 1.7 * hash(cell + 41.0)) + kind * 97.0);
  return exp(-d * d) * (0.3 + 0.7 * big * big) * twinkle;
}
/** The moon's face at p (its radius is 1): lit from the right while it grows, from the left while it wanes. */
vec3 moonFace(vec2 p, float far) {
  float z = sqrt(max(0.0, 1.0 - far * far));
  float turn = moonAge * 6.2831853;
  float lit = smoothstep(-0.06, 0.16, p.x * sin(turn) - z * cos(turn));
  float seas = smoothstep(0.42, 0.72, blot(p * 1.9 + 4.3) * 0.7 + blot(p * 4.6 + 1.9) * 0.3);
  return vec3(1.0, 0.97, 0.88) * (1.0 - 0.2 * seas) * (0.86 + 0.14 * z) * lit;
}
/** The clouds' small picture, its grain (each ray starts a little farther than its neighbour, see CloudLayer) evened out: stretched, it shows as a hatching. */
vec4 cloudsAt(vec2 at) {
  vec2 near = 0.75 / vec2(textureSize(clouds, 0));
  return 0.25 * (texture2D(clouds, at + near) + texture2D(clouds, at - near)
    + texture2D(clouds, at + vec2(near.x, -near.y)) + texture2D(clouds, at + vec2(-near.x, near.y)));
}

void main() {
  vec3 ray = normalize(vRay);
  float up = atan(ray.y, dot(forwardXZ, ray.xz)) - horizonAngle;
  vec3 sky = mix(zenith, horizon, exp(-max(up, 0.0) / gradient));
  vec4 veil = up > 0.0 && cloudy > 0.0 ? cloudsAt(vScreen) : vec4(0.0, 0.0, 0.0, 1.0);
  if (up > 0.0 && veil.a > 0.01) {
    if (sunAt.w > 0.0) {
      float d = length(ray - sunAt.xyz) / sunAt.w;
      sky += sunColor * (0.34 * exp(-d * 0.42) + 0.1 * exp(-d * 0.1));
      // (nearly white: in the light's own colour it would be darker than the sky round it; in a thick cloud only its glow is left)
      sky = mix(sky, mix(sunColor, vec3(1.0, 0.91, 0.74), 0.65) * 2.6, (1.0 - smoothstep(0.9, 1.0 + pixel / sunAt.w, d)) * smoothstep(0.35, 0.9, veil.a));
    }
    float hidden = 0.0;
    if (moonAt.w > 0.0) {
      vec3 off = ray - moonAt.xyz;
      float far = length(off) / moonAt.w;
      float full = 0.5 - 0.5 * cos(moonAge * 6.2831853);
      sky += moonColor * full * (0.24 * exp(-far * 0.75) + 0.09 * exp(-far * 0.16));
      if (far < 1.1) {
        vec3 side = normalize(cross(moonAt.xyz, vec3(0.0, 1.0, 0.0)));
        vec2 p = vec2(dot(off, side), dot(off, cross(side, moonAt.xyz))) / moonAt.w;
        hidden = 1.0 - smoothstep(1.0 - 2.0 * pixel / moonAt.w, 1.0, far);
        sky += moonColor * moonFace(p, far) * hidden * 1.7;
      }
    }
    if (stars > 0.0) {
      vec2 at = vec2(atan(ray.x, ray.z) + 3.1415927, up);
      float light = starsIn(at, 150.0, 0.55, starSize) + 0.55 * starsIn(at + vec2(0.0, 0.37), 330.0, 0.5, starSize * 0.6);
      sky += vec3(0.93, 0.95, 1.0) * light * stars * (1.0 - hidden) * smoothstep(0.0, 0.07, up);
    }
  }
  sky = sky * veil.a + veil.rgb;
  // a misty day: the mist over the sea stands into the sky
  sky = mix(sky, horizon, fog * exp(-max(up, 0.0) / 0.3));
  // the bed rolls out of sight before the water over it does: what shows through the last of the sea is the deep
  sky = mix(sky, under, smoothstep(0.0, 0.03, -up));
  gl_FragColor = vec4(sky, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export class SkyDome {
  readonly uniforms
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>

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
    this.quad = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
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
      }),
    )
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

  dispose(): void {
    this.quad.removeFromParent()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
  }
}
