/** The grass's shader: sway in the wind, parting around walkers, growth, the season's colours. */

/** Walkers the grass parts around (the nearest to the camera's focus). */
export const PUSHERS = 8

export const VERTEX_DECLS = `
attribute float bend;
attribute float shade;
uniform vec3 uRoot;
uniform vec3 uTip;
uniform vec3 uAlt;
uniform vec3 uHeads[4];
uniform float uAltAmount;
uniform float uSwayAmp;
uniform float uGrow;
uniform float uRise;
uniform vec4 uPush[${PUSHERS}];
uniform sampler2D uTrace;
/** The trace's least corner (x, z) and side, in blocks. */
uniform vec3 uTraceAt;
`

export const VERTEX_BODY = `
{
  // per instance: r = tint (dry/lush, light/dark), g = a steady random number
  vec3 inst = vec3(0.5, 0.5, 0.0);
  #ifdef USE_INSTANCING_COLOR
    inst = instanceColor.rgb;
  #endif
  vec3 base = instanceMatrix[3].xyz;
  // far view sinks grass into the ground; snow hiding is handled spatially by stylize({ hideUnderSnow })
  float grow = uGrow;
  #ifdef MEADOW_TURF
    // (a whole cell of it: how tall is its own number)
    grow *= inst.g;
  #endif
  // what grew overnight rises in the morning
  grow *= 1.0 - inst.b * (1.0 - uRise);
  transformed.y *= grow;
  #ifndef MEADOW_TURF
  transformed.xz *= mix(1.0, grow, 0.5);
  #endif
  vec3 off = vec3(0.0);
  float b2 = bend * bend;
  // wind: a sway, and the island's gusts rolling across (the grass answers after the crowns)
  float ph = uTime * 1.9 + base.x * 0.45 + base.z * 0.31;
  float gust = windGain(base.xz, WIND_GRASS_DELAY);
  float w = uWind * uSwayAmp * b2 * gust * grow;
  off.x += (sin(ph) * 0.6 + 0.45) * w;
  off.z += cos(ph * 0.83) * 0.45 * w;
  // walkers part the grass and press it down
  float press = 0.0;
  for (int i = 0; i < ${PUSHERS}; i++) {
    vec4 pu = uPush[i];
    if (pu.w <= 0.0) continue;
    vec2 d = base.xz - pu.xy;
    float dist = length(d);
    float k = (1.0 - smoothstep(pu.z * 0.25, pu.z, dist)) * pu.w;
    off.xz += (dist > 1e-3 ? d / dist : vec2(0.0)) * k * 0.22 * bend;
    press = max(press, k);
  }
  // where walkers went the grass still lies, standing back up over a few seconds
  vec2 tuv = (base.xz - uTraceAt.xy) / uTraceAt.z;
  if (all(greaterThan(tuv, vec2(0.0))) && all(lessThan(tuv, vec2(1.0)))) {
    vec4 tr = texture2D(uTrace, tuv);
    off.xz += (tr.rg * 2.0 - 1.0) * tr.b * 0.22 * bend;
    press = max(press, tr.b);
  }
  transformed.y *= 1.0 - 0.55 * press * bend;
  // into the instance's own frame (it is only turned and scaled evenly)
  mat3 im = mat3(instanceMatrix);
  transformed += transpose(im) * off / dot(im[0], im[0]);
  // colour: root matches lawn, tip leans warm sunlit or dry
  vec3 tip = mix(uTip, uAlt, smoothstep(0.55, 0.9, inst.r) * uAltAmount);
  // heads (petals, seed heads): one of four colours by the tint
  vMeadowColor = shade < 0.0 ? uHeads[int(clamp(inst.r, 0.0, 0.999) * 4.0)] : mix(uRoot, tip, shade) * (0.94 + 0.12 * inst.r);
  vMeadowTip = max(0.0, shade);
}
`

/** Put the grass's own vertex and fragment code into three's Lambert shader. */
export function patchShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERTEX_DECLS + 'varying vec3 vMeadowColor;\nvarying float vMeadowTip;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX_BODY)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uFrost;\nvarying vec3 vMeadowColor;\nvarying float vMeadowTip;')
    // the instance colour holds data (tint, a random number), not a colour: only our own colour applies
    .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vMeadowColor, vec3(0.9, 0.94, 1.0), uFrost * smoothstep(0.1, 0.9, vMeadowTip) * 0.75);')
    // both sides of a blade lit alike: keep the upward-leaning normal instead of flipping it on the back
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif')
    // warm backlit translucency on sunlit tips so grass & flowers read velvety, never dark spiky silhouettes
    .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            vec3 mView = normalize(vViewPosition);
            float mBack = pow(clamp(dot(-mView, directLight.direction), 0.0, 1.0), 2.0);
            reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * (0.08 + 0.24 * mBack) * vMeadowTip;
          #endif`,
    )
}
