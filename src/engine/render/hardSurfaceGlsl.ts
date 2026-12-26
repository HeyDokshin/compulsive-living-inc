/**
 * What man-made things are made of, worked out per pixel: wood along its grain with rings on the cut ends, stone,
 * brick in courses, tiles, plaster, paint, cloth, metal, leather, wicker, clay and the rest. No pictures, so it stays sharp however close the camera
 * comes and never repeats. Lengths are in sixteenths of a block, measured in the model's own space. Everything finer
 * than a couple of pixels fades out.
 */
export const HARD_SURFACE_GLSL = `
// how much of a detail this many units wide is still seen when a pixel covers px of them
float seen(float wide, float px) { return 1.0 - smoothstep(0.3, 0.9, px / wide); }

vec2 cellHash(vec2 c) { return textureLod(uNoise, (mod(c, 128.0) + 0.5) / 128.0, 0.0).rg; }

/** The face's own two directions: along it level (or x on top), and up it (or z on top). */
vec2 faceUv(vec3 p, vec3 n) {
  vec3 a = abs(n);
  return a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy;
}

// The slope of the relief asks the surface once more a pixel, and only for its height: what is lighter or darker without
// being higher is left out then, and so is whatever is too fine to be seen.
bool hardTone = true;
#define TONE_ONLY(value) (hardTone ? (value) : 0.0)

// each gives (tone: how much lighter or darker, relief: how high)
vec2 woodSurface(vec3 p, vec3 n, float kind, float px) {
  // q.x runs along the grain, q.yz is the cross section of the timber
  vec3 q = kind < 1.5 ? p.xyz : kind < 2.5 ? p.yzx : p.zxy;
  float cut = kind < 1.5 ? n.x : kind < 2.5 ? n.y : n.z;
  float endGrain = smoothstep(0.55, 0.85, abs(cut));
  vec2 bow = vec2(tNoise(vec2(q.x * 0.11, 3.0)), tNoise(vec2(q.x * 0.09, 9.0))) * 2.6;
  // a knot here and there: the grain flows round it
  vec2 flat2 = vec2(q.x, q.y + q.z * 0.83);
  vec2 cell = floor(flat2 / vec2(17.0, 6.0));
  vec2 h = cellHash(cell + 5.0);
  vec2 off = (flat2 - (cell + 0.3 + 0.4 * h.yx) * vec2(17.0, 6.0)) * vec2(0.42, 1.0);
  float knot = h.x > 0.72 ? exp(-dot(off, off) * 0.9) : 0.0;
  float rings = length(q.yz - vec2(9.0, -7.0) + bow) * 0.62 + (noise3(q * vec3(0.16, 0.5, 0.5)) - 0.5) * 1.5 + knot * 2.4;
  float t = fract(rings);
  // the summer wood darkens slowly, the next spring starts pale
  float ring = (smoothstep(0.0, 0.78, t) - smoothstep(0.84, 1.0, t)) - 0.45;
  float line = seen(1.3, px);
  float fine = seen(0.32, px);
  float finest = seen(0.16, px);
  float fibre = fine > 0.0 ? noise3(q * vec3(0.32, 3.1, 3.1)) - 0.5 : 0.0;
  float pore = finest > 0.0 ? TONE_ONLY(noise3(q * vec3(0.55, 6.5, 6.5) + 11.0)) : 0.0;
  float board = TONE_ONLY(noise3(q * vec3(0.05, 0.21, 0.21) + 4.0) - 0.5);
  float tone = -0.17 * ring * line + 0.13 * fibre * fine + 0.16 * board - 0.1 * smoothstep(0.68, 0.9, pore) * finest;
  float high = -0.05 * ring * line + 0.07 * fibre * fine;
  // a cut end: rings round the heart, darker, a crack or two out of it
  if (endGrain > 0.0) {
    float r = length(q.yz - vec2(0.7, 0.4)) * 1.15 + noise3(q * 0.4) * 1.1;
    float end = (smoothstep(0.0, 0.7, fract(r)) - smoothstep(0.8, 1.0, fract(r)) - 0.45) * seen(0.85, px);
    tone = mix(tone, -0.2 * end - 0.1 + 0.12 * fibre * fine, endGrain);
    high = mix(high, -0.06 * end, endGrain);
  }
  tone -= 0.34 * smoothstep(0.45, 0.95, knot) * (1.0 - endGrain);
  return vec2(tone, high);
}

vec2 stoneSurface(vec3 p, float px) {
  float broad = TONE_ONLY(noise3(p * 0.23) - 0.5);
  float mid = noise3(p * 0.85 + 7.0) - 0.5;
  float fine = (noise3(p * 2.7 + 3.0) - 0.5) * seen(0.37, px);
  float pit = smoothstep(0.7, 0.86, noise3(p * 1.7 + 21.0)) * seen(0.55, px);
  return vec2(0.2 * broad + 0.14 * mid + 0.16 * fine - 0.11 * pit, 0.12 * mid + 0.07 * fine - 0.09 * pit);
}

vec2 brickSurface(vec3 p, vec3 n, float px) {
  vec2 uv = faceUv(p, n);
  // hand-laid: the courses are not quite level
  uv += (vec2(tNoise(uv * 0.35 + 3.0), tNoise(uv * 0.35 + 8.0)) - 0.5) * 0.3;
  vec2 q = uv / vec2(4.0, 2.0);
  q.x += 0.5 * mod(floor(q.y), 2.0);
  vec2 id = floor(q);
  vec2 f = (q - id) * vec2(4.0, 2.0);
  vec2 d2 = min(f, vec2(4.0, 2.0) - f);
  float d = min(d2.x, d2.y) + (tNoise(uv * 2.3) - 0.5) * 0.12;
  float brick = smoothstep(0.13, 0.13 + max(0.12, px), d);
  vec2 h = cellHash(id + 17.0);
  float grit = (noise3(p * 2.1) - 0.5) * seen(0.45, px);
  float tone = mix(0.38 + 0.1 * grit, (h.x - 0.5) * 0.36 + 0.2 * grit - 0.12 * smoothstep(0.72, 0.9, noise3(p * 1.3 + 5.0)), brick);
  float high = brick * (0.16 * smoothstep(0.1, 0.55, d) + 0.05 * h.y) + 0.06 * grit;
  return mix(vec2(0.0), vec2(tone, high), seen(2.2, px));
}

/** Roof tiles: rows of them, a step of the roof each, running along x or z. */
vec2 tileSurface(vec3 p, float along, float px) {
  // (the tread of a step belongs to the row that ends under it)
  float row = floor(p.y * 0.5 - 0.02);
  float q = along / 3.0 + 0.5 * mod(row, 2.0);
  vec2 h = cellHash(vec2(floor(q), row));
  float f = abs(fract(q) - 0.5) * 3.0;
  float joint = 1.0 - smoothstep(0.0, 0.14 + px, 1.5 - f);
  float grit = (noise3(p * 1.9) - 0.5) * seen(0.5, px);
  float stain = TONE_ONLY(noise3(p * vec3(0.4, 0.15, 0.4)) - 0.5);
  float shown = seen(1.6, px);
  return vec2((-0.4 * joint + (h.x - 0.5) * 0.24) * shown + 0.12 * grit + 0.16 * stain, (0.3 * sqrt(max(0.0, 1.0 - f * f * 0.42)) - 0.3 * joint) * shown + 0.05 * grit);
}

vec2 plasterSurface(vec3 p, float px) {
  float broad = TONE_ONLY(noise3(p * 0.16) - 0.5);
  float trowel = noise3(p * vec3(0.5, 1.1, 0.5) + 6.0) - 0.5;
  float fine = (noise3(p * 3.1) - 0.5) * seen(0.32, px);
  return vec2(0.09 * broad + 0.06 * trowel + 0.06 * fine, 0.09 * trowel + 0.035 * fine);
}

vec2 paintSurface(vec3 p, vec3 n, float px) {
  vec2 uv = faceUv(p, n);
  // the brush went along the longer way; a thick coat, drops of light in it
  float stroke = (tNoise(vec2(uv.x * 0.28, uv.y * 3.3)) - 0.5) * seen(0.3, px);
  float broad = TONE_ONLY(noise3(p * 0.3 + 2.0) - 0.5);
  float peel = (noise3(p * 1.5) - 0.5) * seen(0.6, px);
  return vec2(0.07 * stroke + 0.08 * broad, 0.045 * stroke + 0.035 * peel);
}

vec2 metalSurface(vec3 p, vec3 n, float px) {
  vec2 uv = faceUv(p, n);
  float brush = TONE_ONLY(tNoise(vec2(uv.x * 0.5, uv.y * 7.0)) - 0.5) * seen(0.15, px);
  float broad = TONE_ONLY(noise3(p * 0.5) - 0.5);
  float dent = noise3(p * 0.9 + 4.0) - 0.5;
  return vec2(0.12 * brush + 0.16 * broad, 0.07 * dent);
}

/** threads: how many to a sixteenth of a block; the finer they are, the less they stand out. */
vec2 clothSurface(vec3 p, vec3 n, float px, float threads) {
  vec2 uv = faceUv(p, n);
  // threads over and under one another
  vec2 t = uv * threads;
  vec2 c = floor(t);
  bool over = mod(c.x + c.y, 2.0) < 0.5;
  vec2 f = t - c - 0.5;
  float thread = (over ? 1.0 - 3.0 * f.y * f.y : 1.0 - 3.0 * f.x * f.x) - 0.75;
  float slub = TONE_ONLY(tNoise(over ? vec2(uv.x * 0.7, c.y) : vec2(uv.y * 0.7, c.x + 40.0)) - 0.5);
  float weave = seen(1.03 / threads, px) * sqrt(3.8 / threads);
  float raised = weave * 3.8 / threads;
  float fold = noise3(vec3(uv.x * 0.42, uv.y * 0.12, 3.0)) - 0.5;
  float worn = TONE_ONLY(noise3(p * 0.21 + 9.0) - 0.5);
  return vec2(weave * (0.12 * thread + 0.12 * slub) + 0.08 * fold + 0.08 * worn, raised * 0.055 * thread + 0.55 * fold);
}

/** Boards under paint: x runs along the grain, which shows through as ridges; the brush went the same way. */
vec2 paintedSurface(vec3 p, float px) {
  float stroke = (tNoise(vec2(p.x * 0.2, dot(p.yz, vec2(2.7, 3.3)))) - 0.5) * seen(0.3, px);
  float grain = (noise3(p * vec3(0.24, 2.3, 2.3) + 5.0) - 0.5) * seen(0.4, px);
  float broad = TONE_ONLY(noise3(p * vec3(0.12, 0.3, 0.3) + 2.0) - 0.5);
  return vec2(0.05 * stroke + 0.07 * grain + 0.1 * broad, 0.03 * stroke + 0.055 * grain);
}

vec2 barkSurface(vec3 p, float px) {
  // long ridges that part and meet, cracks across them
  float ridge = 1.0 - abs(noise3(p * vec3(0.2, 1.05, 1.05)) * 2.0 - 1.0);
  float crack = smoothstep(0.62, 0.9, 1.0 - abs(noise3(p * vec3(0.75, 0.5, 0.5) + 13.0) * 2.0 - 1.0));
  float fine = (noise3(p * vec3(1.1, 3.6, 3.6)) - 0.5) * seen(0.3, px);
  float deep = smoothstep(0.5, 0.95, ridge) * seen(0.9, px);
  float broad = TONE_ONLY(noise3(p * 0.17 + 9.0) - 0.5);
  return vec2(-0.34 * deep - 0.14 * crack + 0.16 * fine + 0.24 * broad, -0.26 * deep - 0.09 * crack + 0.08 * fine);
}

vec2 leatherSurface(vec3 p, float px) {
  float pebble = (noise3(p * 4.2) - 0.5) * seen(0.24, px);
  float crease = smoothstep(0.8, 1.0, 1.0 - abs(noise3(p * vec3(0.8, 0.8, 0.8) + 3.0) * 2.0 - 1.0)) * seen(0.4, px);
  float worn = TONE_ONLY(noise3(p * 0.24 + 6.0) - 0.5);
  return vec2(0.09 * pebble - 0.12 * crease + 0.2 * worn, 0.05 * pebble - 0.06 * crease);
}

/** Withies along uv.x, over and under stakes that stand across them. */
vec2 wickerSurface(vec3 p, vec3 n, float px) {
  vec2 uv = faceUv(p, n) / vec2(2.0, 0.8);
  float row = floor(uv.y);
  float f = (uv.y - row) * 2.0 - 1.0;
  float over = 0.5 + 0.5 * cos(3.14159 * (uv.x + mod(row, 2.0)));
  float round1 = sqrt(max(0.0, 1.0 - f * f));
  float high = round1 * (0.35 + 0.65 * over);
  vec2 h = cellHash(vec2(floor(uv.x * 0.5), row));
  float fibre = (tNoise(vec2(uv.x * 1.6, uv.y * 9.0)) - 0.5) * seen(0.15, px);
  float shown = seen(0.8, px);
  return vec2(shown * (0.62 * (high - 0.62) + 0.26 * (h.x - 0.5)) + 0.12 * fibre, shown * 0.32 * high + 0.03 * fibre);
}

vec2 paperSurface(vec3 p, float px) {
  float fibre = (noise3(p * vec3(2.2, 5.0, 5.0)) - 0.5) * seen(0.2, px);
  float broad = noise3(p * 0.4 + 4.0) - 0.5;
  return vec2(0.05 * fibre + 0.07 * broad, 0.012 * fibre + 0.1 * broad);
}

/** The potter's rings run round x, the axis of the wheel. */
vec2 claySurface(vec3 p, float px) {
  float ring = sin(p.x * 5.2 + 2.4 * noise3(p * vec3(0.5, 0.25, 0.25))) * seen(0.6, px);
  float fleck = TONE_ONLY(smoothstep(0.7, 0.84, noise3(p * 3.1 + 15.0))) * seen(0.32, px);
  float broad = TONE_ONLY(noise3(p * 0.3 + 1.0) - 0.5);
  float grit = (noise3(p * 4.4) - 0.5) * seen(0.22, px);
  return vec2(0.035 * ring - 0.16 * fleck + 0.2 * broad + 0.08 * grit, 0.05 * ring + 0.03 * grit);
}

vec2 waxSurface(vec3 p, float px) {
  float broad = noise3(p * vec3(0.35, 0.8, 0.8) + 3.0) - 0.5;
  return vec2(0.09 * broad, 0.1 * broad + 0.015 * (noise3(p * 2.4) - 0.5) * seen(0.4, px));
}

vec2 ironSurface(vec3 p, float px) {
  // flats left by the hammer
  float blow = noise3(p * 1.05 + 8.0);
  float blow2 = noise3(p * 1.9 + 31.0) - 0.5;
  float rust = TONE_ONLY(smoothstep(0.64, 0.82, noise3(p * 0.7 + 23.0)));
  float grit = (noise3(p * 5.0) - 0.5) * seen(0.2, px);
  return vec2(0.22 * (blow - 0.5) + 0.12 * grit + 0.12 * rust, 0.16 * abs(blow - 0.5) + 0.07 * blow2 + 0.02 * grit);
}

/** Glass melted on tin: even, with the faintest waves. */
vec2 enamelSurface(vec3 p, float px) {
  float wave = noise3(p * 0.55 + 2.0) - 0.5;
  float peel = (noise3(p * 2.2) - 0.5) * seen(0.45, px);
  return vec2(0.05 * wave, 0.05 * wave + 0.012 * peel);
}

/** Skin of a fruit: ripe unevenly, dimpled where it breathes, a pale speck in some of the dimples. */
vec2 peelSurface(vec3 p, float px) {
  float ripe = TONE_ONLY(noise3(p * vec3(0.24, 0.6, 0.6) + 12.0) - 0.5);
  // a dimple in each cell of a grid laid askew, somewhere near its middle, one deeper than the next
  vec3 q = vec3(p.x * 0.8 - p.y * 0.6, p.x * 0.48 + p.y * 0.64 - p.z * 0.6, p.x * 0.36 + p.y * 0.48 + p.z * 0.8) * 1.75;
  vec3 c = floor(q);
  vec2 h = cellHash(c.xy + c.z * vec2(37.0, 17.0));
  float pore = (1.0 - smoothstep(0.06, 0.3, length(q - c - 0.35 - 0.3 * vec3(h, fract(h.x * 7.0 + h.y * 3.0))))) * (0.35 + 0.65 * h.y) * seen(0.4, px);
  float speck = TONE_ONLY(smoothstep(0.74, 0.86, noise3(p * 2.1 + 27.0))) * seen(0.4, px);
  return vec2(0.2 * ripe + 0.12 * speck - 0.06 * pore, -0.035 * pore + 0.05 * noise3(p * 0.5 + 2.0));
}

// how much of its coat a spot has lost, and what shows there (linear): wood under paint, dark tin under enamel
float hardBare = 0.0;
#define WORN_THROUGH(kind) (kind > 15.0 ? vec3(0.06, 0.055, 0.055) : vec3(0.36, 0.2, 0.095))

/**
 * The surface at p (sixteenths of a block) of a face turned to n. seam: 1 on the joint between two pieces, falling
 * to 0; edge: 1 on a true outer edge. px: how much of p a pixel covers.
 */
vec2 hardSurfaceDetail(vec3 p, vec3 n, float kind, float edge, float seam, float px) {
  if (kind < 0.5) return vec2(0.0);
  if (kind > 22.5) return vec2(0.3 * (noise3(p * vec3(0.35, 0.9, 0.9)) - 0.5), 0.0); // fire: brighter and darker tongues
  vec2 d = kind < 3.5 ? woodSurface(p, n, kind, px)
         : kind < 4.5 ? stoneSurface(p, px)
         : kind < 5.5 ? paintSurface(p, n, px)
         : kind < 6.5 ? plasterSurface(p, px)
         : kind < 7.5 ? brickSurface(p, n, px)
         : kind < 8.5 ? tileSurface(p, p.x, px)
         : kind < 9.5 ? clothSurface(p, n, px, 3.8)
         : kind < 10.5 ? metalSurface(p, n, px)
         : kind < 11.5 ? tileSurface(p, p.z, px)
         : kind < 12.5 ? paintedSurface(p, px)
         : kind < 13.5 ? barkSurface(p, px)
         : kind < 14.5 ? leatherSurface(p, px)
         : kind < 15.5 ? wickerSurface(p, n, px)
         : kind < 16.5 ? paperSurface(p, px)
         : kind < 17.5 ? claySurface(p, px)
         : kind < 18.5 ? waxSurface(p, px)
         : kind < 19.5 ? ironSurface(p, px)
         : kind < 20.5 ? enamelSurface(p, px)
         : kind < 21.5 ? peelSurface(p, px)
         : clothSurface(p, n, px, 11.0);
  bool cloth = (kind > 8.5 && kind < 9.5) || kind > 21.5;
  if (edge > 0.0) {
    // hands and weather wear the edges pale, in patches; paint and plaster chip there
    bool enamel = kind > 19.5 && kind < 20.5;
    float broken = noise3(p * (enamel ? 1.7 : kind > 3.5 ? 0.9 : 0.55) + 17.0);
    float wear = edge * smoothstep(0.42, 0.7, broken) * seen(0.7, px);
    if (enamel || (kind > 11.5 && kind < 12.5)) {
      // through to what is under the coat
      hardBare = edge * smoothstep(enamel ? 0.8 : 0.6, enamel ? 0.83 : 0.68, broken) * seen(0.5, px);
      d += vec2(0.06 * wear, -0.05 * hardBare);
    } else d += wear * (kind < 3.5 ? vec2(0.2, -0.03) : cloth ? vec2(0.05, 0.0) : vec2(0.13, -0.05));
  }
  if (seam > 0.0) {
    // cloth is sewn: a row of stitches beside the joint
    float joint = smoothstep(0.55, 1.0, seam);
    d += vec2(-0.3, -0.3) * joint * joint * seen(0.7, px);
    if (cloth) {
      float dash = smoothstep(0.2, 0.3, abs(fract((p.x + p.y + p.z) * 0.55) - 0.5));
      d += vec2(0.2, 0.12) * dash * (1.0 - smoothstep(0.1, 0.2, abs(seam - 0.35))) * seen(0.4, px);
    }
  }
  return d;
}
`

/** How each surface shines (render/sheen.ts: about 0 is cloth, from 0.8 up glaze). */
export const HARD_GLOSS_GLSL = `
float hardGloss(float kind) {
  return kind < 0.5 ? 0.12
       : kind < 3.5 ? 0.2     // wood, rubbed with oil
       : kind < 4.5 ? 0.12
       : kind < 5.5 ? 0.3
       : kind < 8.5 ? 0.06
       : kind < 9.5 ? 0.0     // cloth
       : kind < 10.5 ? 0.7
       : kind < 11.5 ? 0.1
       : kind < 12.5 ? 0.36   // painted
       : kind < 13.5 ? 0.03
       : kind < 14.5 ? 0.42   // leather
       : kind < 15.5 ? 0.16
       : kind < 16.5 ? 0.04
       : kind < 17.5 ? 0.12
       : kind < 18.5 ? 0.5    // wax
       : kind < 19.5 ? 0.5    // iron
       : kind < 20.5 ? 0.88   // enamel
       : kind < 21.5 ? 0.34   // peel
       : 0.0;                 // linen, fire
}
`
