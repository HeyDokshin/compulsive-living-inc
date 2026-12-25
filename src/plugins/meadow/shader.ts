/** The grass's shader: sway in the wind, parting around walkers, growth, the season's colours, where the fine copy takes over. */

/** Walkers the grass parts around (the nearest to the camera's focus). */
export const PUSHERS = 8
/** Steps the lawn's shade is kept in beside the morning's growth (see `packGrowth`). */
const SHADES = 31
/** The small blades of the fine grass sink away over this many blocks before the coarse grass begins. */
const FADE = 2.5

/** An instance's third number: how the lawn's colour leans under it (0…1) and how much of it grew this morning (0…1). */
export function packGrowth(shade: number, grew: number): number {
  return Math.round(Math.min(1, Math.max(0, shade)) * SHADES) + Math.min(0.99, Math.max(0, grew))
}

export const VERTEX_DECLS = `
attribute float bend;
attribute float shade;
/** Where the blade stands in its shape (x, z), and 1 for what only the fine copy has. */
#ifdef MEADOW_OWN
attribute vec3 foot;
#else
const vec3 foot = vec3(0.0);
#endif
uniform vec3 uRoot;
uniform vec3 uTip;
uniform vec3 uAlt;
uniform vec3 uHeads[4];
uniform float uAltAmount;
uniform float uSwayAmp;
uniform float uPushBy;
/** How much of the root's colour is the lawn's under it; that colour in its sunny and shady patches; dry ends. */
uniform float uSoilShare;
uniform vec3 uSoilSunny;
uniform vec3 uSoilShady;
uniform vec3 uDry;
/** How far a thing lying flat on the water drifts (blocks): it has no height to bow. */
uniform float uDrift;
/** …and how far it rides up and down with it. */
uniform float uBob;
uniform float uGrow;
uniform float uRise;
/** The circle round the focus (x, z, radius) where the fine copies stand; is this one? (0: there is no fine copy) */
uniform vec3 uClose;
uniform float uCopy;
uniform vec4 uPush[${PUSHERS}];
uniform sampler2D uTrace;
/** The trace's least corner (x, z) and side, in blocks. */
uniform vec3 uTraceAt;
`

export const VERTEX_BODY = `
{
  // per instance: r = tint (dry/lush, light/dark), g = a steady random number, b = see packGrowth
  vec3 inst = vec3(0.5, 0.5, 0.0);
  #ifdef USE_INSTANCING_COLOR
    inst = instanceColor.rgb;
  #endif
  float tone = floor(inst.b);
  float grew = inst.b - tone;
  tone /= ${SHADES}.0;
  vec3 middle = instanceMatrix[3].xyz;
  // every blade of a patch moves by where it stands itself
  vec2 at = (instanceMatrix * vec4(foot.x, 0.0, foot.y, 1.0)).xz;
  // far view sinks grass into the ground; snow hiding is handled spatially by stylize({ hideUnderSnow })
  float grow = uGrow;
  #ifdef MEADOW_TURF
    // (a whole cell of it: how tall is its own number)
    grow *= inst.g;
  #endif
  // what grew overnight rises in the morning
  grow *= 1.0 - grew * (1.0 - uRise);
  transformed.y *= grow;
  #ifndef MEADOW_TURF
  transformed.xz *= mix(1.0, grow, 0.5);
  #endif
  // near the focus the fine copy stands, elsewhere the coarse one; what only the fine one has sinks away in between
  float away = distance(middle.xz, uClose.xy);
  if (uCopy > 0.0) {
    if (foot.z > 0.0) transformed = mix(transformed, vec3(foot.x, 0.0, foot.y), smoothstep(uClose.z - ${FADE.toFixed(1)}, uClose.z - 0.3, away));
  }
  float size = length(instanceMatrix[1].xyz);
  float tall = max(transformed.y, 0.0) * size;
  vec2 off = vec2(0.0);
  float b2 = bend * bend;
  // wind: it leans the way the gusts cross the island (after the crowns do), ripples run along with them, and each plant shivers its own way
  vec2 blows = normalize(uGust.xy + vec2(1e-6, 0.0));
  float along = dot(at, blows);
  float ph = uTime * 1.9 - along * 0.62;
  float own = fract(sin(dot(floor(at * 7.0), vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
  float w = uWind * uSwayAmp * b2 * windGain(at, WIND_GRASS_DELAY) * grow;
  off += blows * (0.5 + 0.5 * sin(ph) + 0.16 * sin(uTime * 3.7 + own)) * w;
  off += vec2(-blows.y, blows.x) * (0.34 * cos(ph * 0.83 + along * 0.2) + 0.16 * cos(uTime * 3.1 + own * 1.7)) * w;
  // walkers part the grass and press it down
  float press = 0.0;
  for (int i = 0; i < ${PUSHERS}; i++) {
    vec4 pu = uPush[i];
    if (pu.w <= 0.0) continue;
    vec2 d = at - pu.xy;
    float dist = length(d);
    float k = (1.0 - smoothstep(pu.z * 0.25, pu.z, dist)) * pu.w;
    // (right under the foot it lies flat, not to one side: it would jump over as the foot passes)
    off += (dist > 1e-3 ? d / dist : vec2(0.0)) * k * smoothstep(0.0, pu.z * 0.35, dist) * uPushBy * bend;
    press = max(press, k);
  }
  // where walkers went the grass still lies, standing back up over a few seconds, quivering as it comes free
  vec2 tuv = (at - uTraceAt.xy) / uTraceAt.z;
  if (all(greaterThan(tuv, vec2(0.0))) && all(lessThan(tuv, vec2(1.0)))) {
    vec4 tr = texture2D(uTrace, tuv);
    off += (tr.rg * 2.0 - 1.0) * (tr.b * 0.22 + (tr.a - 0.502) * 0.2) * bend;
    press = max(press, tr.b);
  }
  // a blade keeps its length: what leans over stands lower
  float lean = length(off);
  float most = tall * 0.92 + uDrift * bend;
  if (lean > most) { off *= most / max(lean, 1e-5); lean = most; }
  if (tall > 0.0) transformed.y = sqrt(max(tall * tall - min(lean, tall) * min(lean, tall), 0.0)) / size;
  transformed.y *= 1.0 - 0.55 * press * bend;
  if (uBob > 0.0) {
    // it rides the water, tipping a little, each in its own time
    float turn = inst.g * 6.2832;
    float t = uTime * 0.8 + turn;
    vec2 from = (instanceMatrix * vec4(transformed, 0.0)).xz;
    transformed.y += uBob * (0.6 * sin(t) + 0.7 * dot(from, vec2(cos(turn), sin(turn))) * sin(t * 0.77 + 1.3)) / size;
  }
  // into the instance's own frame (it is only turned and scaled evenly)
  mat3 im = mat3(instanceMatrix);
  transformed += transpose(im) * vec3(off.x, 0.0, off.y) / dot(im[0], im[0]);
  if (uCopy != 0.0 && (away < uClose.z) != (uCopy > 0.0)) transformed = vec3(0.0);
  // colour: the root is the lawn under it, the tip leans warm sunlit or dry
  float lit = clamp(shade, 0.0, 1.0);
  vec3 root = mix(uRoot, mix(uSoilSunny, uSoilShady, tone), uSoilShare);
  vec3 tip = mix(uTip, uAlt, smoothstep(0.55, 0.9, inst.r) * uAltAmount);
  tip = mix(tip, uDry, clamp(shade - 1.0, 0.0, 1.0));
  // heads (petals, seed heads): one of four colours by the tint, darker towards the heart
  vMeadowColor = shade < 0.0 ? uHeads[int(clamp(inst.r, 0.0, 0.999) * 4.0)] * (2.0 + shade) : mix(root, tip, smoothstep(0.06, 1.0, lit)) * (0.94 + 0.12 * inst.r);
  vMeadowTip = shade < 0.0 ? 0.35 : lit;
}
`

/** Put the grass's own vertex and fragment code into three's Lambert shader. */
export function patchShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERTEX_DECLS + 'varying vec3 vMeadowColor;\nvarying float vMeadowTip;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX_BODY)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uFrost;\nuniform vec2 uTakesShade;\nvarying vec3 vMeadowColor;\nvarying float vMeadowTip;')
    // the instance colour holds data (tint, a random number), not a colour: only our own colour applies
    .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vMeadowColor, vec3(0.9, 0.94, 1.0), uFrost * smoothstep(0.1, 0.9, vMeadowTip) * 0.75);')
    // both sides of a blade lit alike: keep the upward-leaning normal instead of flipping it on the back
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif')
    // how much of the corners' shade the picture may lay on it, in the alpha nothing else uses (an opaque thing writes 1: all)
    .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = mix(uTakesShade.x, uTakesShade.y, vMeadowTip);')
    // warm backlit translucency on sunlit tips so grass & flowers read velvety, never dark spiky silhouettes
    .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            vec3 mView = normalize(vViewPosition);
            float mBack = pow(clamp(dot(-mView, directLight.direction), 0.0, 1.0), 2.0);
            reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * (0.08 + 0.34 * mBack) * vMeadowTip;
          #endif`,
    )
}
