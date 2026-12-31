/**
 * Snow and water on a skinned character (`uWorn`: how much of each, counted in `wornWeather.ts`), for `skinSurface.ts`.
 * It lies on the body as the body moves: where the form (not its relief) looks up in the world, and in patches that
 * keep their places on it till they meet. The eyes and the mouth stay clean, and what the game draws of them (`laidFlat`) dry.
 * What the character has put on takes it as well (`wornThing.ts`).
 */

/** Normal · up from where snow begins to lie to where it is thick. */
const UP = [0.45, 0.8] as const
/** How soft the edge of a patch is, and how many patches lie along one of the file's units. */
const EDGE = 0.1
const PATCHES = 9
/** Round the eyes and the mouth, in their own half sizes: clean up to here, as elsewhere from there. */
const EYES = [1.35, 1.8] as const
const MOUTH = [1.15, 1.6] as const
/** Wet: fur, hair, wool and cloth so much darker, skin and leather so much glossier. */
const DARKER = 0.25
const GLOSSIER = 0.35

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))
const clean = (place: string, size: string, [from, to]: readonly [number, number]) =>
  `smoothstep(${f(from)}, ${f(to)}, length((vBindAt.xy - ${place}.xy) / ${size}))`

export const WORN_GLSL = /* glsl */ `
uniform vec2 uWorn;
uniform vec3 uThingSnowColor;
float wornHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float wornNoise(vec2 p) {
  vec2 i = floor(p), t = fract(p);
  t *= t * (3.0 - 2.0 * t);
  return mix(mix(wornHash(i), wornHash(i + vec2(1.0, 0.0)), t.x), mix(wornHash(i + vec2(0.0, 1.0)), wornHash(i + vec2(1.0, 1.0)), t.x), t.y);
}
// how much snow would lie on a form that looks up so far
float wornLies(vec3 form) { return smoothstep(${f(UP[0])}, ${f(UP[1])}, inverseTransformDirection(form, viewMatrix).y); }
// …and what is there of it at this place of the body: where it lies thin it is torn, not see-through (half-white dark fur looked mouldy)
float wornTorn(vec3 place, float lies) {
  vec2 at = place.xz * ${f(PATCHES)} + place.y * ${f(PATCHES / 2)};
  float late = ${f(EDGE)} + ${f(1 - 2 * EDGE)} * (0.7 * wornNoise(at) + 0.3 * wornNoise(at * 3.1 + 7.0));
  return smoothstep(late - ${f(EDGE)}, late + ${f(EDGE)}, lies * uWorn.x);
}
// (bluer where it is thin)
vec3 wornWhite(vec3 color, float snowed) { return mix(color, uThingSnowColor * mix(vec3(0.82, 0.89, 1.0), vec3(1.0), snowed), snowed * 0.96); }
`

/** After the relief, before the lights. Takes the form's own normal, \`formN\`, and leaves \`snowed\`: how much of the spot is under snow. */
export const WORN_COVER = /* glsl */ `
  float snowed = 0.0;
  if (uWorn.y > 0.0) diffuseColor.rgb *= 1.0 - ${f(DARKER)} * uWorn.y * clamp(kindA.y + kindA.z + kindA.w + kindB.x, 0.0, 1.0) * (1.0 - laidFlat);
  if (uWorn.x > 0.0 && gl_FrontFacing && vBeheaded < 0.001) {
    snowed = wornLies(formN);
    if (vBindAt.z > uEyeFront) {
      snowed *= ${clean('uEyeR', 'uEyeR.zw', EYES)} * ${clean('uEyeL', 'uEyeL.zw', EYES)};
      // (a face without one has it at the ground)
      if (uMouth.y > 0.0) snowed *= ${clean('uMouth', 'uMouth.z', MOUTH)};
    }
    if (snowed > 0.0) {
      snowed = wornTorn(vBindAt, snowed);
      diffuseColor.rgb = wornWhite(diffuseColor.rgb, snowed);
      // (it is neither fur nor leather any more)
      normal = normalize(mix(normal, formN, snowed * 0.8));
      kindA *= 1.0 - snowed;
      kindB *= 1.0 - snowed;
    }
  }
`

/** The same on cloth of its own model; `vWornAt`: the place on it, as large as it is worn. */
export const THING_WORN = /* glsl */ `
  diffuseColor.rgb *= 1.0 - ${f(DARKER)} * uWorn.y;
  if (uWorn.x > 0.0) {
    float snowed = wornTorn(vWornAt, wornLies(nonPerturbedNormal));
    diffuseColor.rgb = wornWhite(diffuseColor.rgb, snowed);
    normal = normalize(mix(normal, nonPerturbedNormal, snowed * 0.8));
  }
`

/** In the light, once \`gloss\` is known. */
export const WET_GLOSS = `gloss += ${f(GLOSSIER)} * uWorn.y * clamp(kindA.x + kindB.y, 0.0, 1.0) * (1.0 - eyeShine);`
