/**
 * The light at the edges of a skinned character, through its ears and on its face (`skinSurface.ts`): the same numbers on the CPU
 * (tested) and in the shader (`SKIN_LIGHT_GLSL`).
 * - its edge is lit by the sky behind it, by the sun coming through its fuzz or standing on that side, and by lamps;
 * - none of it is white, and all of it together is hardly brighter than the side in the sun (`edgeKept`): no halo;
 * - the sun behind an ear shines through it, warm (`earGlow`);
 * - the light around it is its face's more than its boots' (`fillAt`), but what is nearly black keeps its form (`fillDark`).
 */
import { fuzz } from './sheen'

/** How narrow the edge is: a power of 1 − n·v. */
const NARROW = 3
/** Normal · light from where the edge begins to where it is full: the sun, and a lamp (near and wide: it reaches a little round). */
const SUN_SIDE = [0, 0.6] as const
const LAMP_SIDE = [-0.25, 0.5] as const
/** An ear with the sun behind it: normal · sun behind from where it begins to glow to where it is full; its share in the shade. */
const EAR_SIDE = [0, 0.6] as const
const EAR_IN_SHADE = 0.35
/** What of the sun comes out through an ear: little of the green, less of the blue. */
export const EAR_COLOR = [1, 0.45, 0.3] as const
/** The old lights of the edge: the sky's, the sun's from behind, the nap's; and how much of the first two is hard and soft things'. */
const EDGE = { sky: 1.6, back: 0.5, nap: 0.8, hard: 0.45, soft: 0.9 } as const
/** The brightest an edge may be, by the thing's own side full in the light. */
const BRIGHTEST = 1.15
/** The face begins at the character's own mouth (`FACE`, the file's units: one without a mouth of its own; a character is about 1.9 of them tall), and so far under it the light begins to grow. */
const FACE = 1.2
const FACE_UNDER = 0.7
/** How bright (linear) dark things are, from all of the extra light for them (`uFillDark`) to none. */
const DARK = [0.03, 0.12] as const
/** …less by this share under a clear sun (its brightness, linear: in rain under 1.4, on a clear day 2.6 and up): there black fur is black, not grey. */
const DARK_BY_DAY = 0.75
const CLEAR_SUN = [1.4, 2.6] as const

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** The edge on the side of the sun: `ndv` = normal · eye, `ndl` = normal · sun, `reached`: 1 in its light … 0 in shade. */
export const sunRim = (ndv: number, ndl: number, reached: number) => Math.pow(1 - clamp01(ndv), NARROW) * smoothstep(SUN_SIDE[0], SUN_SIDE[1], ndl) * reached
/** The edge on the side of a lamp: `facing` = normal · the way to it. */
export const lampRim = (ndv: number, facing: number) => Math.pow(1 - clamp01(ndv), NARROW) * lampSide(facing)
/** …without how much of an edge the place is: that is the same for all the lamps. */
const lampSide = (facing: number) => smoothstep(LAMP_SIDE[0], LAMP_SIDE[1], facing)
/** The sun through an ear: `thin`: how thin it is there (0…1). */
export const earGlow = (thin: number, ndl: number, reached: number) =>
  thin * smoothstep(EAR_SIDE[0], EAR_SIDE[1], -ndl) * (EAR_IN_SHADE + (1 - EAR_IN_SHADE) * reached)
/** The share of the extra light (`uFill`) at height `y` of the file: all of it from the mouth (at `mouth`; 0: none) up, `feet` at the ground. */
export const fillAt = (y: number, feet: number, mouth = 0) => {
  const face = mouth > 0 ? mouth : FACE
  return feet + (1 - feet) * smoothstep(face - FACE_UNDER, face, y)
}
/**
 * And what dark fur and boots get over that in rain, in snow and at night, by how bright they are: in their own colour,
 * so black paws show their form. `sun`: how bright the sun or the moon is (linear, without shadows); `much`: the knob (0: none).
 */
export const fillDark = (bright: number, sun: number, much: number) =>
  much * (1 - smoothstep(DARK[0], DARK[1], bright)) * (1 - DARK_BY_DAY * smoothstep(CLEAR_SUN[0], CLEAR_SUN[1], sun))

/** What lights an edge (brightness on this very thing: its colour is in `ambient`, `sun` and `lamps`). */
export interface EdgeLit {
  ambient: number
  sun: number
  /** How much of the sun comes here through the shadows (0…1). */
  reached: number
  /** The lamps, each by how much it stands on this side (`lampSide`). */
  lamps: number
  ndv: number
  ndl: number
  /** How straight the eye looks into the sun (0…1). */
  toSun: number
  /** How woolly the thing is (0…1). */
  soft: number
}

/** All the light of an edge together, by the knobs of `render.characters`. */
export function edgeLight(l: EdgeLit, k: { rim: number; rimBack: number; rimSun: number; rimLamp: number }): number {
  const edge = Math.pow(1 - clamp01(l.ndv), NARROW)
  const back = Math.pow(l.toSun, 1.6) * (0.35 + 0.65 * l.reached)
  const old = (l.ambient * k.rim * EDGE.sky + l.sun * back * k.rimBack * EDGE.back) * edge * (EDGE.hard + EDGE.soft * l.soft)
  const nap = l.sun * l.reached * fuzz(0, l.ndv, l.ndl) * EDGE.nap * l.soft
  return old + nap + l.sun * sunRim(l.ndv, l.ndl, l.reached) * k.rimSun + l.lamps * edge * k.rimLamp
}

/**
 * How bright the thing is with all the light full on it: `direct` from the sun and the lamps, and what is around it with the
 * extra light (`fill`, the knob; `share`: what this place gets of it, by `fillAt` and `fillDark`; the face's at least).
 */
export const fullLight = (direct: number, ambient: number, fill: number, share: number) => direct + ambient * (1 + fill * Math.max(1, share))

/** The share of an edge's light that is kept, so that with what is there already (`now`) it is not much over the side full in the light (`lit`). */
export const edgeKept = (now: number, edge: number, lit: number) => clamp01((BRIGHTEST * lit - now) / Math.max(1e-5, edge))

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))

/** Reads the knobs `uRim`, `uRimBack`, `uRimSun`, `uRimLamp`, and `sheenFuzz` (`sheen.ts`). */
export const SKIN_LIGHT_GLSL = /* glsl */ `
float skinRimOf(float ndv) { return pow(1.0 - clamp(ndv, 0.0, 1.0), ${f(NARROW)}); }
float skinSunRim(float ndv, float ndl, float reached) { return skinRimOf(ndv) * smoothstep(${f(SUN_SIDE[0])}, ${f(SUN_SIDE[1])}, ndl) * reached; }
float skinLampSide(float facing) { return smoothstep(${f(LAMP_SIDE[0])}, ${f(LAMP_SIDE[1])}, facing); }
vec3 skinEarGlow(float thin, float ndl, float reached) { return vec3(${EAR_COLOR.map(f).join(', ')}) * (thin * smoothstep(${f(EAR_SIDE[0])}, ${f(EAR_SIDE[1])}, -ndl) * mix(${f(EAR_IN_SHADE)}, 1.0, reached)); }
float skinFillAt(float y, float feet, float mouth) { float face = mouth > 0.0 ? mouth : ${f(FACE)}; return mix(feet, 1.0, smoothstep(face - ${f(FACE_UNDER)}, face, y)); }
float skinFillDark(float bright, float sun, float much) { return much * (1.0 - smoothstep(${f(DARK[0])}, ${f(DARK[1])}, bright)) * (1.0 - ${f(DARK_BY_DAY)} * smoothstep(${f(CLEAR_SUN[0])}, ${f(CLEAR_SUN[1])}, sun)); }
float skinFullLight(float direct, float ambient, float fill, float share) { return direct + ambient * (1.0 + fill * max(1.0, share)); }
// (sun: as it arrives here, its shadow in it; full: as it left the sun)
vec3 skinEdge(vec3 ambient, vec3 sun, vec3 full, vec3 lamps, float reached, float ndv, float ndl, float toSun, float soft) {
  float back = pow(toSun, 1.6) * (0.35 + 0.65 * reached);
  float edge = skinRimOf(ndv);
  vec3 old = (ambient * (uRim * ${f(EDGE.sky)}) + full * (back * uRimBack * ${f(EDGE.back)})) * (edge * (${f(EDGE.hard)} + ${f(EDGE.soft)} * soft));
  return old + sun * (sheenFuzz(0.0, ndv, ndl) * ${f(EDGE.nap)} * soft) + full * (skinSunRim(ndv, ndl, reached) * uRimSun) + lamps * (edge * uRimLamp);
}
float skinEdgeKept(float now, float edge, float lit) { return clamp((${f(BRIGHTEST)} * lit - now) / max(0.00001, edge), 0.0, 1.0); }
`

/**
 * After the lights' loops: a room's lamps for the edge (the island's add to them in `lampShade.ts`, `skin`), and for the highlight
 * the ways to them, the more the brighter: `lampsWay` as seen, `lampsOutdoors` in the world.
 */
export const SKIN_LAMPS = /* glsl */ `vec3 lampsFull = vec3(0.0), lampsEdge = vec3(0.0), lampsWay = vec3(0.0), lampsOutdoors = vec3(0.0);
  #if NUM_POINT_LIGHTS > 0
    {
      IncidentLight lampHere;
      #pragma unroll_loop_start
      for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
        getPointLightInfo( pointLights[ i ], geometryPosition, lampHere );
        lampsFull += lampHere.color * RECIPROCAL_PI;
        if (uRimLamp > 0.0) lampsEdge += lampHere.color * (RECIPROCAL_PI * skinLampSide(dot(normal, lampHere.direction)));
        if (uRimLamp > 0.0) lampsWay += lampHere.direction * (RECIPROCAL_PI * lampHere.color.g);
      }
      #pragma unroll_loop_end
    }
  #endif
`
