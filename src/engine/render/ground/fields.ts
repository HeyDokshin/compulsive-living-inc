/**
 * The layers of the island's ground: each a map, a byte a column, and what it does there — is drawn as a block,
 * thins or clears the snow, keeps the rain off, lets no plant root. The maps share one texture, a channel each, so
 * the shaders read all of them with one sampler and one tap, and what a channel does is a set of numbers: the
 * shaders know no layer by name. Here: what the shaders and the uniforms need (no three.js); the texture itself is
 * `GroundFields.ts`, who brings the layers — `GroundCover.ts`.
 */
import type { Texture } from 'three'

export interface CoverMap {
  sizeX: number
  sizeZ: number
  data: Uint8Array
}

/** As many layers as a texture has channels. */
export const CHANNELS = 4
type Vec4 = [number, number, number, number]

export const createFieldsUniforms = () => ({
  /** The maps, a channel each; null while there is none. */
  uFields: { value: null as Texture | null },
  /** The island's corner and size (blocks). */
  uFieldsOrigin: { value: [0, 0] as [number, number] },
  uFieldsSize: { value: [1, 1] as [number, number] },
  /** What each channel does (0 for one that does not, or has no layer): how much thinner the snow lies on it (0…1), */
  uFieldsThin: { value: [0, 0, 0, 0] as Vec4 },
  /** …whether the snow is cleared off it, */
  uFieldsClear: { value: [0, 0, 0, 0] as Vec4 },
  /** …whether rain does not reach it (the ground dries sooner), */
  uFieldsDry: { value: [0, 0, 0, 0] as Vec4 },
  /** …whether plants do not root on it, */
  uFieldsBare: { value: [0, 0, 0, 0] as Vec4 },
  /** …whether fallen leaves gather on it, */
  uFieldsLitter: { value: [0, 0, 0, 0] as Vec4 },
  /** …and whether it is the one drawn as a block (see `uWearSlot`, `uWearColor`, `uWearMask`). */
  uFieldsPaint: { value: [0, 0, 0, 0] as Vec4 },
})

/** Declared once for every shader that reads the layers. */
export const FIELDS_GLSL = `
uniform sampler2D uFields;
uniform vec2 uFieldsOrigin;
uniform vec2 uFieldsSize;
uniform vec4 uFieldsThin;
uniform vec4 uFieldsClear;
uniform vec4 uFieldsDry;
uniform vec4 uFieldsBare;
uniform vec4 uFieldsLitter;
uniform vec4 uFieldsPaint;
/** The layers at a point, 0…1 each (none off the island: an islet far off it has no layers). */
vec4 groundFields(vec2 xz) {
  vec2 uv = (xz - uFieldsOrigin) / uFieldsSize;
  return uv == clamp(uv, 0.0, 1.0) ? textureLod(uFields, uv, 0.0) : vec4(0.0);
}
/** Does any layer do this (\`which\` is one of uFieldsClear, uFieldsDry…)? */
bool fieldsAny(vec4 which) { return dot(which, vec4(1.0)) > 0.0; }
/** How much of the layers that do this lies here, 0…1. */
float fieldsOf(vec4 f, vec4 which) { return min(1.0, dot(f, which)); }
`

/** Write a map into its channel of the packed bytes (zeros where there is no map). */
export function packField(packed: Uint8Array, map: Uint8Array | null, channel: number): void {
  const n = packed.length / CHANNELS
  if (map) for (let i = 0; i < n; i++) packed[i * CHANNELS + channel] = map[i]!
  else for (let i = 0; i < n; i++) packed[i * CHANNELS + channel] = 0
}
