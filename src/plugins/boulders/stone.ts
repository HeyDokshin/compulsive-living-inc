/** The surface of a boulder (GLSL): cloudy, finely grained, cracked along a few wandering lines. */

/** How deep the stone's cracks and grain are (blocks, for its light and shade alone). */
const BUMP = 0.22

export const STONE_NOISE = `
float rHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float rNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(rHash(i), rHash(i + vec3(1, 0, 0)), f.x), mix(rHash(i + vec3(0, 1, 0)), rHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(rHash(i + vec3(0, 0, 1)), rHash(i + vec3(1, 0, 1)), f.x), mix(rHash(i + vec3(0, 1, 1)), rHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float stoneCrack(vec3 p, float cloud) {
  float line = abs(rNoise(p * 2.3 + 11.0 + (cloud - 0.5) * 0.8) - 0.5);
  return (1.0 - smoothstep(0.006, 0.03, line)) * smoothstep(0.4, 0.55, rNoise(p * 1.7 + 5.0));
}
float stoneHeight(vec3 p) {
  float cloud = rNoise(p * 3.0);
  return cloud * 0.5 + rNoise(p * 22.0) * 0.05 - stoneCrack(p, cloud) * 0.25;
}
`

export const STONE_COLOR = `float cloud = rNoise(vRockPos * 3.0);
          float grain = rNoise(vRockPos * 22.0);
          diffuseColor.rgb *= 0.78 + 0.3 * cloud + 0.16 * grain;
          diffuseColor.rgb *= 1.0 - 0.5 * stoneCrack(vRockPos, cloud);`

/**
 * The light on it. The height is worked out again a pixel aside rather than taken as a derivative:
 * the GPU finds derivatives for four pixels at once, and the stone came out in little squares.
 */
export const STONE_RELIEF = `{
          float h = stoneHeight(vRockPos);
          vec2 dh = vec2(stoneHeight(vRockPos + dFdx(vRockPos)) - h, stoneHeight(vRockPos + dFdy(vRockPos)) - h) * ${BUMP.toFixed(2)};
          vec3 sx = dFdx(-vViewPosition);
          vec3 sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal);
          vec3 r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
        }`
