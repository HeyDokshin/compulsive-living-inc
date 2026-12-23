/**
 * Bent normals (HEY-201, an experiment): the sky's fill light is taken not along the surface's own normal but
 * along one leaning to where the spot sees more sky — ground under a crown is lit from the side it is open
 * to, a niche from its mouth. Where the sky is open is read off the bounce bake, which already stores how much
 * sky each probe sees: its slope across neighbouring probes points to the open side.
 */

type Vec = readonly [number, number, number]

/** The normal `n` (unit) bent by `amount` along `grad`, the change of sky seen per step along each axis; unit, into `out`. */
export function bentNormal(n: Vec, grad: Vec, amount: number, out: [number, number, number]): void {
  const x = n[0] + grad[0] * amount
  const y = n[1] + grad[1] * amount
  const z = n[2] + grad[2] * amount
  const len = Math.hypot(x, y, z)
  // the sky straight behind the surface: nothing to lean to
  if (len < 1e-4) {
    out[0] = n[0]
    out[1] = n[1]
    out[2] = n[2]
    return
  }
  out[0] = x / len
  out[1] = y / len
  out[2] = z / len
}

/**
 * The same in the shader, inside the block that applies the bounce bake (`giN`, `vGIWorld`, `irradiance` and
 * three.js's `geometryNormal` are there). Six more lookups of the bake, so only when `uGIBent` is not 0.
 */
export const BENT_GLSL = /* glsl */ `
if (uGIBent > 0.0) {
  vec3 giP = vGIWorld + giN * uGIBias - uGIOrigin;
  vec2 giE = vec2(uGIBentStep, 0.0);
  #define GI_SKY(p) (uGIMix < 0.5 ? texture(uGIA, (p) * uGIScale).a : texture(uGIB, (p) * uGIScale).a)
  vec3 giGrad = vec3(
    GI_SKY(giP + giE.xyy) - GI_SKY(giP - giE.xyy),
    GI_SKY(giP + giE.yxy) - GI_SKY(giP - giE.yxy),
    GI_SKY(giP + giE.yyx) - GI_SKY(giP - giE.yyx));
  vec3 giBent = giN + giGrad * uGIBent;
  #if NUM_HEMI_LIGHTS > 0
    if (dot(giBent, giBent) > 1e-8) {
      vec3 giBentView = normalize((viewMatrix * vec4(giBent, 0.0)).xyz);
      for (int i = 0; i < NUM_HEMI_LIGHTS; i++)
        irradiance += getHemisphereLightIrradiance(hemisphereLights[i], giBentView) - getHemisphereLightIrradiance(hemisphereLights[i], geometryNormal);
    }
  #endif
}
`
