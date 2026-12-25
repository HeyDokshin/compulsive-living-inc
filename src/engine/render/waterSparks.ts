/** What is small and quick on the water's face: the light's sparks in the waves and the rings of the rain (GLSL, for the water's shader). */

/** Needs `uRain`, `uTime` and `wHash(vec2)`. */
export const RAIN_RINGS_GLSL = `
/**
 * Rings of rain drops round \`p\` in a net of cells, a drop at a time in each: xy — the slope of the water, z — how much
 * of a crest is here. Each drop falls elsewhere and spreads its own way; a ring thins out and flattens as it grows.
 */
vec3 rainRing(vec2 p, float t, float pixel) {
  vec2 c = floor(p);
  float h = wHash(c + 2.7);
  float beat = t * (0.8 + 0.5 * h) + h * 17.0;
  float drop = floor(beat);
  float life = beat - drop;
  vec2 seed = c + vec2(drop * 3.1, drop * 7.7);
  // (some cells rest, more of them in a light rain)
  if (wHash(seed + 11.9) > 0.22 + clamp(uRain, 0.0, 1.6) * 0.42) return vec3(0.0);
  float most = mix(0.14, 0.4, pow(wHash(seed + 1.3), 2.0));
  vec2 off = fract(p) - mix(vec2(most + 0.06), vec2(0.94 - most), vec2(wHash(seed + 5.1), wHash(seed + 8.3)));
  float d = length(off);
  float r = sqrt(life) * most;
  float wide = max(mix(0.026, 0.012, life), pixel * 0.7);
  float k = (d - r) / wide;
  float crest = exp(-k * k) * pow(1.0 - life, 1.6) * min(1.0, 0.02 / wide);
  return vec3(off / max(d, 0.001) * -k * crest, crest);
}
/** All of them at a place of the sea: three nets of different size, so no grid shows. */
vec3 rainRings(vec2 q, float t) {
  float pixel = max(length(dFdx(q)), length(dFdy(q)));
  // (too far to be told one from another: gone, not a shimmer)
  float near = 1.0 - smoothstep(0.03, 0.09, pixel);
  if (near <= 0.0) return vec3(0.0);
  vec2 turned = mat2(0.8, 0.6, -0.6, 0.8) * q;
  return near * (rainRing(q * 1.25, t, pixel * 1.25)
    + rainRing(turned * 1.9 + 3.7, t * 1.15 + 0.4, pixel * 1.9) * 0.85
    + rainRing(q.yx * 2.7 + 9.2, t * 1.3 + 0.7, pixel * 2.7) * 0.7);
}
`

/** Needs `waveGrad`, `wHash` and `uTime`. */
export const GLINTS_GLSL = `
/** One net of points of light, each flashing in its own time: 0…1. */
float sparkle(vec2 p, float t, float pixel) {
  vec2 c = floor(p);
  float h = wHash(c + 0.7);
  vec2 off = fract(p) - (0.25 + 0.5 * vec2(wHash(c + 3.3), wHash(c + 6.1)));
  float size = max(0.06 + 0.09 * h, pixel * 0.8);
  float flash = pow(0.5 + 0.5 * sin(t * (1.6 + 2.6 * h) + h * 71.0), 9.0);
  return (1.0 - smoothstep(size * 0.35, size, length(off))) * flash;
}
/** How near a place is to the light's path over the water (0…1), by what is halfway between the light and the eye (in the world). */
float lightPath(vec3 halfway) { return smoothstep(0.62, 0.99, halfway.y); }
/**
 * The light playing in the waves: fine sparks where a wave leans to throw it at the eye, thicker along the light's own path over the water.
 */
float glints(vec2 q, vec2 slope, vec3 halfway, float path, float t) {
  float pixel = max(length(dFdx(q)), length(dFdy(q)));
  vec3 wave = normalize(vec3(-slope.x, 1.0, -slope.y));
  float lean = pow(max(dot(wave, halfway), 0.0), mix(46.0, 14.0, path));
  if (lean < 0.02) return 0.0;
  float far = 1.0 - smoothstep(0.05, 0.14, pixel);
  return lean * mix(0.5, 1.5, path) * far * (sparkle(q * 4.3, t, pixel * 4.3) + 0.7 * sparkle(q.yx * 7.1 + 2.9, t * 1.2, pixel * 7.1));
}
`
