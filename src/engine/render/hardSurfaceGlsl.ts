/**
 * What man-made things are made of, worked out per pixel: wood along its grain with rings on the cut ends, stone,
 * brick in courses, tiles, plaster, paint, cloth, metal. No pictures, so it stays sharp however close the camera
 * comes and never repeats. Lengths are in sixteenths of a block, measured in the model's own space. Everything finer
 * than a couple of pixels fades out.
 */
export const HARD_SURFACE_GLSL = `
// how much of a detail this many units wide is still seen when a pixel covers px of them
float seen(float wide, float px) { return 1.0 - smoothstep(0.3, 0.9, px / wide); }

/** Smooth noise in space (0…1) out of two layers of the noise picture. */
float noise3(vec3 p) {
  float i = floor(p.z);
  float f = p.z - i;
  vec2 o = p.xy + i * vec2(37.0, 17.0);
  return mix(tNoise(o), tNoise(o + vec2(37.0, 17.0)), f * f * (3.0 - 2.0 * f));
}
vec2 cellHash(vec2 c) { return textureLod(uNoise, (mod(c, 128.0) + 0.5) / 128.0, 0.0).rg; }

/** The face's own two directions: along it level (or x on top), and up it (or z on top). */
vec2 faceUv(vec3 p, vec3 n) {
  vec3 a = abs(n);
  return a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy;
}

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
  float fibre = noise3(q * vec3(0.32, 3.1, 3.1)) - 0.5;
  float pore = noise3(q * vec3(0.55, 6.5, 6.5) + 11.0);
  float board = noise3(q * vec3(0.05, 0.21, 0.21) + 4.0) - 0.5;
  float line = seen(1.3, px);
  float fine = seen(0.32, px);
  float tone = -0.17 * ring * line + 0.13 * fibre * fine + 0.16 * board - 0.1 * smoothstep(0.68, 0.9, pore) * seen(0.16, px);
  float high = -0.05 * ring * line + 0.07 * fibre * fine;
  // a cut end: rings round the heart, darker, a crack or two out of it
  float r = length(q.yz - vec2(0.7, 0.4)) * 1.15 + noise3(q * 0.4) * 1.1;
  float end = (smoothstep(0.0, 0.7, fract(r)) - smoothstep(0.8, 1.0, fract(r)) - 0.45) * seen(0.85, px);
  tone = mix(tone, -0.2 * end - 0.1 + 0.12 * fibre * fine, endGrain);
  high = mix(high, -0.06 * end, endGrain);
  tone -= 0.34 * smoothstep(0.45, 0.95, knot) * (1.0 - endGrain);
  return vec2(tone, high);
}

vec2 stoneSurface(vec3 p, float px) {
  float broad = noise3(p * 0.23) - 0.5;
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
  float stain = noise3(p * vec3(0.4, 0.15, 0.4)) - 0.5;
  float shown = seen(1.6, px);
  return vec2((-0.4 * joint + (h.x - 0.5) * 0.24) * shown + 0.12 * grit + 0.16 * stain, (0.3 * sqrt(max(0.0, 1.0 - f * f * 0.42)) - 0.3 * joint) * shown + 0.05 * grit);
}

vec2 plasterSurface(vec3 p, float px) {
  float broad = noise3(p * 0.16) - 0.5;
  float trowel = noise3(p * vec3(0.5, 1.1, 0.5) + 6.0) - 0.5;
  float fine = (noise3(p * 3.1) - 0.5) * seen(0.32, px);
  return vec2(0.09 * broad + 0.06 * trowel + 0.06 * fine, 0.09 * trowel + 0.035 * fine);
}

vec2 paintSurface(vec3 p, vec3 n, float px) {
  vec2 uv = faceUv(p, n);
  // the brush went along the longer way; a thick coat, drops of light in it
  float stroke = (tNoise(vec2(uv.x * 0.28, uv.y * 3.3)) - 0.5) * seen(0.3, px);
  float broad = noise3(p * 0.3 + 2.0) - 0.5;
  float peel = (noise3(p * 1.5) - 0.5) * seen(0.6, px);
  return vec2(0.07 * stroke + 0.08 * broad, 0.045 * stroke + 0.035 * peel);
}

vec2 metalSurface(vec3 p, vec3 n, float px) {
  vec2 uv = faceUv(p, n);
  float brush = (tNoise(vec2(uv.x * 0.5, uv.y * 7.0)) - 0.5) * seen(0.15, px);
  float broad = noise3(p * 0.5) - 0.5;
  float dent = noise3(p * 0.9 + 4.0) - 0.5;
  return vec2(0.12 * brush + 0.16 * broad, 0.07 * dent);
}

vec2 clothSurface(vec3 p, vec3 n, float px) {
  vec2 uv = faceUv(p, n);
  // threads over and under one another
  vec2 t = uv * 3.8;
  vec2 c = floor(t);
  bool over = mod(c.x + c.y, 2.0) < 0.5;
  vec2 f = t - c - 0.5;
  float thread = (over ? 1.0 - 3.0 * f.y * f.y : 1.0 - 3.0 * f.x * f.x) - 0.75;
  float slub = tNoise(over ? vec2(uv.x * 0.7, c.y) : vec2(uv.y * 0.7, c.x + 40.0)) - 0.5;
  float weave = seen(0.27, px);
  float fold = noise3(vec3(uv.x * 0.42, uv.y * 0.12, 3.0)) - 0.5;
  float worn = noise3(p * 0.21 + 9.0) - 0.5;
  return vec2(weave * (0.12 * thread + 0.12 * slub) + 0.08 * fold + 0.08 * worn, weave * 0.055 * thread + 0.55 * fold);
}

/**
 * The surface at p (sixteenths of a block) of a face turned to n. seam: 1 on the joint between two pieces, falling
 * to 0; edge: 1 on a true outer edge. px: how much of p a pixel covers.
 */
vec2 hardSurfaceDetail(vec3 p, vec3 n, float kind, float edge, float seam, float px) {
  if (kind < 0.5) return vec2(0.0);
  vec2 d = kind < 3.5 ? woodSurface(p, n, kind, px)
         : kind < 4.5 ? stoneSurface(p, px)
         : kind < 5.5 ? paintSurface(p, n, px)
         : kind < 6.5 ? plasterSurface(p, px)
         : kind < 7.5 ? brickSurface(p, n, px)
         : kind < 8.5 ? tileSurface(p, p.x, px)
         : kind < 9.5 ? clothSurface(p, n, px)
         : kind < 10.5 ? metalSurface(p, n, px)
         : tileSurface(p, p.z, px);
  bool cloth = kind > 8.5 && kind < 9.5;
  if (edge > 0.0) {
    // hands and weather wear the edges pale, in patches; paint and plaster chip there
    float broken = noise3(p * (kind > 3.5 ? 0.9 : 0.55) + 17.0);
    float wear = edge * smoothstep(0.42, 0.7, broken) * seen(0.7, px);
    d += wear * (kind < 3.5 ? vec2(0.2, -0.03) : cloth ? vec2(0.05, 0.0) : vec2(0.13, -0.05));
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
