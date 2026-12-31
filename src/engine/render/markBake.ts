/** Marks on a face (`models/marks.ts`), drawn into the picture of the head as it is dyed (`DyeBake.ts`): a frame costs nothing more. */
import { Color, SRGBColorSpace, Vector4, type ShaderMaterial, type Texture } from 'three'
import type { ModelDef } from '../models/defs'
import { bareColors, LIGHTER, MOST_LAID, type LaidMark } from '../models/marks'
import type { DyeRule, Rgb } from '../models/skinDye'

/** A mark is on what faces the front so much (0…1: from none of it to all): pressed onto the side of a cheek it would be drawn out. */
const FACING = [0.12, 0.45] as const
const NOWHERE = 1e6

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))

/** `most`: how many surfaces the picture's shader looks at. Uses `toLab` and `fromLab` of `DyeBake`. */
export const markGlsl = (most: number) => /* glsl */ `
uniform sampler2DArray uMarks;
uniform int uMarkCount;
/** Of every surface, four in one: the colour of a mark that is of it (its bytes in one number); −1: no mark lies on it (hair, glasses). */
uniform vec4 uMarkBare[${Math.ceil(most / 4)}];
/** The front of the head begins at this z. */
uniform float uMarkFront;
/** Of every mark: the middle and half the sides of its box; its colour and strength; x: where it is turned round for the other cheek (far off: it is not), y: how deep its edge fades, z: how deep its sheet knows; w: 1, it is of the colour of what it lies on, −0.5 and so on: it is told from that by so much. */
uniform vec4 uMarkBox[${MOST_LAID}], uMarkInk[${MOST_LAID}], uMarkEdge[${MOST_LAID}];
vec3 bareOf(int i) {
  float bytes = uMarkBare[i >> 2][i & 3];
  vec3 c = floor(vec3(bytes / 65536.0, mod(bytes / 256.0, 256.0), mod(bytes, 256.0))) / 255.0;
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
/** \`standOut\` of models/marks.ts. */
vec3 toldFrom(vec3 ink, vec3 bare, float stands) {
  vec3 own = toLab(ink);
  float under = toLab(bare).x;
  if (abs(own.x - under) >= stands) return ink;
  float l = under - stands >= ${f(LIGHTER.from)} ? under - stands : min(${f(LIGHTER.most)}, under + min(stands, ${f(LIGHTER.by)}));
  return fromLab(vec3(l, own.yz * min(l / max(1e-3, own.x), 1.0)));
}
/** \`color\` with the marks on it; \`touched\`: there are any here. */
vec3 marked(vec3 color, vec3 bare, vec3 at, vec3 turned, float fine, inout bool touched) {
  if (at.z < uMarkFront) return color;
  float facing = smoothstep(${FACING[0]}, ${FACING[1]}, normalize(turned).z);
  for (int i = 0; i < uMarkCount; i++) {
    vec4 box = uMarkBox[i], ink = uMarkInk[i], edge = uMarkEdge[i];
    float x = edge.x < ${(NOWHERE / 2).toFixed(1)} ? edge.x + abs(at.x - edge.x) : at.x;
    vec2 q = (vec2(x, at.y) - box.xy) / box.zw;
    if (max(abs(q.x), abs(q.y)) >= 1.0) continue;
    float deep = (textureLod(uMarks, vec3(q * 0.5 + 0.5, float(i)), 0.0).r * 2.0 - 1.0) * edge.z;
    float much = smoothstep(-fine, max(fine, edge.y), deep) * ink.a * facing;
    if (much <= 0.0) continue;
    color = mix(color, edge.w > 0.5 ? bare : toldFrom(ink.rgb, bare, -edge.w), much);
    touched = true;
  }
  return color;
}`

const many = <T>(n: number, one: () => T): T[] => Array.from({ length: n }, one)

export const markUniforms = (most: number): ShaderMaterial['uniforms'] => ({
  uMarks: { value: null },
  uMarkCount: { value: 0 },
  uMarkBare: { value: many(Math.ceil(most / 4), () => new Vector4()) },
  uMarkFront: { value: 0 },
  uMarkBox: { value: many(MOST_LAID, () => new Vector4()) },
  uMarkInk: { value: many(MOST_LAID, () => new Vector4()) },
  uMarkEdge: { value: many(MOST_LAID, () => new Vector4()) },
})

const bytesOf = (rgb: Rgb | null | undefined): number => (rgb ? rgb.reduce((sum, c) => sum * 256 + Math.round(Math.min(1, Math.max(0, c)) * 255), 0) : -1)

/** `sheet`: their tiles, one after another. */
export function tellMarks(
  u: ShaderMaterial['uniforms'],
  def: NonNullable<ModelDef['skinned']>,
  rules: readonly DyeRule[],
  marks: readonly LaidMark[],
  sheet: Texture | null,
): void {
  u.uMarks!.value = sheet
  u.uMarkCount!.value = marks.length
  u.uMarkFront!.value = def.eyes?.front ?? 0
  const ink = new Color()
  const bare = bareColors(def, rules)
  ;(u.uMarkBare!.value as Vector4[]).forEach((to, i) => {
    for (let k = 0; k < 4; k++) to.setComponent(k, bytesOf(bare[i * 4 + k]))
  })
  marks.forEach(({ at, half, color, strength, about, soft, reach, stands }, i) => {
    ;(u.uMarkBox!.value as Vector4[])[i]!.set(...at, ...half)
    ink.setRGB(...((color === 'skin' ? [0, 0, 0] : color) as [number, number, number]), SRGBColorSpace)
    ;(u.uMarkInk!.value as Vector4[])[i]!.set(ink.r, ink.g, ink.b, strength)
    ;(u.uMarkEdge!.value as Vector4[])[i]!.set(about ?? NOWHERE, soft, reach, color === 'skin' ? 1 : -stands)
  })
}
