/**
 * Prints in the snow: how one is drawn into the map of them, and how the ground reads the map. The map holds, for the
 * square of ground round the camera, how high the snow stands over where it lay (blocks, below 0 — pressed in) and how
 * packed it is (0…1).
 */

/** Half the side of the square a print is drawn in (its lengths). */
export const PRINT_REACH = 1.15

export const PRINT_VERTEX = `
attribute vec4 place;
attribute vec4 turn;
uniform vec3 uWindow;
varying vec2 vAt;
varying vec2 vWorld;
varying vec4 vPrint;
void main() {
  // across the foot (its outer side is +x on both) and along it, in its own lengths
  vec2 at = position.xy * ${PRINT_REACH} * 2.0;
  vec2 q = at * place.z;
  vec2 world = place.xy + vec2(turn.y, -turn.x) * q.x + turn.xy * q.y;
  vAt = vec2(at.x * -sign(turn.z), at.y);
  vWorld = world;
  vPrint = vec4(place.w / place.z, turn.w, abs(turn.z), place.z);
  gl_Position = vec4((world - uWindow.xy) / uWindow.z * 2.0 - 1.0, 0.0, 1.0);
}`

/** A boot: a sole and a heel pressed in, the snow they pushed out round them in an uneven rim, most of it before the toe. */
export const PRINT_FRAGMENT = `
uniform float uRim;
uniform float uTread;
varying vec2 vAt;
varying vec2 vWorld;
varying vec4 vPrint;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** How far outside an oval (below 0: inside). */
float oval(vec2 p, vec2 r) { float k = length(p / r); return k * (k - 1.0) / max(length(p / (r * r)), 1e-3); }
void main() {
  float wide = vPrint.x * 0.5;
  // the sole leans in towards the other foot, the heel is narrower, the waist between them drawn in a little
  float sole = oval(vAt - vec2(-0.03, 0.15), vec2(wide, 0.35));
  float heel = oval(vAt - vec2(0.005, -0.3), vec2(wide * 0.82, 0.2));
  float k = clamp(0.5 + 0.5 * (heel - sole) / 0.2, 0.0, 1.0);
  float d = mix(heel, sole, k) - 0.2 * k * (1.0 - k);
  float lump = noise(vWorld * 11.0) * 0.7 + noise(vWorld * 23.0 + 7.0) * 0.3;
  d += (lump - 0.5) * 0.03;
  // steep walls, a flat bottom
  float pressed = smoothstep(0.05, -0.05, d);
  // the heel comes down hardest, its front edge is sharp; the arch bears least, the ball pushes off
  float arch = smoothstep(-0.17, -0.1, vAt.y) * smoothstep(0.16, -0.04, vAt.y);
  float bottom = 1.0 - 0.24 * arch - 0.08 * lump;
  bottom -= uTread * smoothstep(-0.04, -0.09, d) * (1.0 - arch) * smoothstep(-0.5, 0.5, cos(vAt.y * 42.0)) * 0.14;
  float rim = exp(-pow((d - 0.1) / 0.065, 2.0)) * (0.2 + 1.2 * lump);
  vec2 ahead = (vAt - vec2(-0.03, 0.62)) / vec2(wide * 1.1, 0.15);
  float pushed = exp(-dot(ahead, ahead)) * (0.4 + 0.7 * lump) * smoothstep(-0.02, 0.08, d);
  float height = mix((rim + pushed) * uRim, -bottom, pressed) * vPrint.y;
  // what it covers is as it leaves it; round it the snow is trodden a little more with each step
  float covers = 1.0 - smoothstep(0.14, 0.32, d);
  float round = 0.3 * (1.0 - smoothstep(0.3, 1.1, length(vAt)));
  float share = max(covers, round) * vPrint.z;
  float packed = mix(1.0, mix(0.3, 1.0, pressed), covers);
  gl_FragColor = vec4(vec2(mix(-0.45 * vPrint.y, height, covers), packed) * share, 0.0, share);
}`

/** For the ground: the map, where it lies, and what is made of it. */
export const PRINTS_GLSL = `
uniform highp sampler2D uPrints;
/** Its corner, its side (0: no prints), its texels. */
uniform vec4 uPrintsAt;
/** Is their depth seen from aside, do they throw shade (0: only lit by their slope)? */
uniform float uPrintsDeep;
vec2 snowPrint(vec2 xz) { return textureLod(uPrints, (xz - uPrintsAt.xy) / uPrintsAt.z, 0.0).rg; }
/** Which way the snow goes up there, over two texels. */
vec2 snowPrintSlope(vec2 xz) {
  vec2 q = vec2(uPrintsAt.z / uPrintsAt.w, 0.0);
  return vec2(snowPrint(xz + q.xy).x - snowPrint(xz - q.xy).x, snowPrint(xz + q.yx).x - snowPrint(xz - q.yx).x) / (2.0 * q.x);
}
`
