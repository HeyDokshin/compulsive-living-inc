/** What a window cuts out of the sun's patch (`windowSun.ts`): its frame, the blinds, the leaves outside. Here in GLSL, in nodes in `windowSunNodes.ts`. */

/** The numbers of it, for both ways it is drawn. */
export const MASK = {
  /** The light is this wide even at the glass (blocks). */
  least: 0.012,
  /** Half of a slat, as a share of the way from one to the next. */
  slat: 0.28,
  /** The leaves' shade: how it drifts across, its two sizes of blots, from where to where it darkens. */
  drift: 0.6,
  blots: [0.65, 0.35],
  finer: 2.3,
  off: 5.1,
  shade: [0.42, 0.68],
  hash: { by: [0.1031, 0.103], add: 33.33 },
} as const

export const MASK_GLSL = `
uniform vec2 uWlPanes;
uniform vec4 uWlShape; // bar, soft, fade, blinds
uniform vec4 uWlLeaves; // shade, 1 / size, time, 0
varying vec2 vWlAt;
varying vec2 vWlSize;
varying float vWlFar;
// light left by a bar of half-width b, d away from its middle, seen through a source s wide
float wlBar(float d, float b, float s) { return 1.0 - min(1.0, max(0.0, min(d + s, b) - max(d - s, -b)) / (2.0 * s)); }
// …and by an edge d inside the opening
float wlEdge(float d, float s) { return clamp((d + s) / (2.0 * s), 0.0, 1.0); }
float wlHash(vec2 p) { p = fract(p * vec2(${MASK.hash.by[0]}, ${MASK.hash.by[1]})); p += dot(p, p.yx + ${MASK.hash.add}); return fract((p.x + p.y) * p.x); }
float wlNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wlHash(i), wlHash(i + vec2(1.0, 0.0)), f.x), mix(wlHash(i + vec2(0.0, 1.0)), wlHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float wlMask() {
  float s = uWlShape.y * vWlFar + ${MASK.least};
  vec2 p = vWlAt * vWlSize;
  float m = wlEdge(p.x, s) * wlEdge(vWlSize.x - p.x, s) * wlEdge(p.y, s) * wlEdge(vWlSize.y - p.y, s);
  vec2 cell = vWlSize / uWlPanes;
  vec2 d = abs(mod(p + 0.5 * cell, cell) - 0.5 * cell);
  if (uWlPanes.x > 1.5) m *= wlBar(d.x, uWlShape.x, s);
  if (uWlPanes.y > 1.5) m *= wlBar(d.y, uWlShape.x, s);
  if (uWlShape.w > 0.5) {
    float slat = vWlSize.y / uWlShape.w;
    m *= wlBar(abs(mod(p.y, slat) - 0.5 * slat), ${MASK.slat} * slat, s);
  }
  if (uWlLeaves.x > 0.0) {
    vec2 q = p * uWlLeaves.y + vec2(uWlLeaves.z, uWlLeaves.z * ${MASK.drift});
    float leaf = wlNoise(q) * ${MASK.blots[0]} + wlNoise(q * ${MASK.finer} + ${MASK.off}) * ${MASK.blots[1]};
    m *= 1.0 - uWlLeaves.x * smoothstep(${MASK.shade[0]}, ${MASK.shade[1]}, leaf);
  }
  return m / (1.0 + vWlFar * uWlShape.z);
}
`
