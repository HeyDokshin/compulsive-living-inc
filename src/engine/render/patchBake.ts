/**
 * A patch sewn on somebody's clothes, for `DyeBake`: laid over the dyed picture where the model says it is (`patches`), from
 * straight before or behind, so that it goes with the cloth under it. The whole of its pattern's tile is on it, once.
 */
import { Color, Vector4, type ShaderMaterial } from 'three'
import { PATCHES, type ModelDef } from '../models/defs'
import type { DyeRule } from '../models/skinDye'

/**
 * In halves of its width: how round its corners are, how wide its hem, how soft its outline; where in the hem the thread runs
 * and how wide that is, stitches to a half; how dark the hem is, how much of the pattern and of the thread shows.
 */
const PATCH = { round: 0.3, hem: 0.2, soft: 0.03, thread: [0.07, 0.13], stitches: 4, dark: 0.72, motif: 0.9, seam: 0.75 } as const
/** A side of the body that turns away more than this (its normal's way to the front) has none of it. */
const FACING = 0.2
const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))

export const PATCH_GLSL = /* glsl */ `
/** Of each patch: its middle, half its width, w: 1 before, −1 behind, 0: there is none; its colour, and its pattern's tile (−1: none). */
uniform vec4 uPatchAt[${PATCHES.length}], uPatchOf[${PATCHES.length}];
vec4 patched(vec4 spot) {
  for (int i = 0; i < ${PATCHES.length}; i++) {
    vec4 at = uPatchAt[i], of = uPatchOf[i];
    if (vAt.z * at.w <= 0.0 || normalize(vTurned).z * at.w < ${f(FACING)}) continue;
    // (to the right and up as one looks at it)
    vec2 to = (vAt.xy - at.xy) * vec2(at.w, 1.0) / at.z;
    vec2 corner = abs(to) - ${f(1 - PATCH.round)};
    float deep = ${f(PATCH.round)} - length(max(corner, 0.0)) - min(max(corner.x, corner.y), 0.0);
    if (deep <= 0.0) continue;
    vec3 color = of.rgb;
    if (of.w > -0.5) color = mix(color, vec3(1.0), texture(uTiles, vec3(0.5 + 0.5 * vec2(to.x, -to.y) / ${f(1 - PATCH.hem)}, of.w)).r * ${f(PATCH.motif)});
    float hem = 1.0 - smoothstep(${f(PATCH.hem - PATCH.soft)}, ${f(PATCH.hem)}, deep);
    float along = corner.x > corner.y ? to.y : to.x;
    float thread = step(${f(PATCH.thread[0])}, deep) * step(deep, ${f(PATCH.thread[1])}) * step(0.35, fract(along * ${f(PATCH.stitches)} + 0.675));
    color = mix(color, mix(of.rgb * ${f(PATCH.dark)}, vec3(1.0), thread * ${f(PATCH.seam)}), hem);
    spot = vec4(mix(spot.rgb, color, smoothstep(0.0, ${f(PATCH.soft)}, deep)), 1.0);
  }
  return spot;
}`

export const patchUniforms = (): ShaderMaterial['uniforms'] => ({
  uPatchAt: { value: PATCHES.map(() => new Vector4()) },
  uPatchOf: { value: PATCHES.map(() => new Vector4()) },
})

/** Tell the shader what is sewn on; `patterns`: whose tiles it has, in their order. */
export function tellPatches(
  u: ShaderMaterial['uniforms'],
  def: NonNullable<ModelDef['skinned']>,
  rules: readonly DyeRule[],
  patterns: readonly string[],
): void {
  PATCHES.forEach((patch, i) => {
    const at = def.patches?.[patch]
    const rule = rules.find((r) => r.channel === patch)
    ;(u.uPatchAt!.value as Vector4[])[i]!.set(...(at ?? [0, 0, 1]), at && rule ? (patch === 'backPatch' ? -1 : 1) : 0)
    if (!rule) return
    const { r, g, b } = new Color().setRGB(...rule.to, 'srgb')
    ;(u.uPatchOf!.value as Vector4[])[i]!.set(r, g, b, rule.finish?.quality === 'patterned' ? patterns.indexOf(rule.finish.pattern) : -1)
  })
}
