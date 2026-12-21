/**
 * The island's maps the ground is drawn by, a byte a column each: where it is worn, where the sky is shut out,
 * where the snow was cleared. They share one texture, a channel each, so the shaders read all of them with one
 * sampler and one tap. Here: what the shaders and the uniforms need of them (no three.js); the texture itself is
 * `GroundFields.ts`.
 */
import type { Texture } from 'three'

export interface CoverMap {
  sizeX: number
  sizeZ: number
  data: Uint8Array
}

/** Which channel holds which map (GLSL reads them as `.r`, `.g`, `.b`). */
export const FIELD = { wear: 0, shelter: 1, snowGone: 2 } as const
export type FieldName = keyof typeof FIELD
export const CHANNELS = 4

export const createFieldsUniforms = () => ({
  /** The maps, a channel each; null while there is none. */
  uFields: { value: null as Texture | null },
  /** 1 for a channel that has a map. */
  uFieldsOn: { value: [0, 0, 0, 0] as [number, number, number, number] },
  /** The island's corner and size (blocks). */
  uFieldsOrigin: { value: [0, 0] as [number, number] },
  uFieldsSize: { value: [1, 1] as [number, number] },
})

/** Declared once for every shader that reads the maps (after it: `groundFields(xz)`). */
export const FIELDS_GLSL = `
uniform sampler2D uFields;
uniform vec4 uFieldsOn;
uniform vec2 uFieldsOrigin;
uniform vec2 uFieldsSize;
/** r — worn ground, g — shut from the sky, b — snow cleared (0…1 each; 0 for a map that is not there). */
vec4 groundFields(vec2 xz) {
  vec2 uv = (xz - uFieldsOrigin) / uFieldsSize;
  vec4 f = textureLod(uFields, uv, 0.0) * uFieldsOn;
  // (the shelter is the island's: an islet far off it has none)
  if (uv != clamp(uv, 0.0, 1.0)) f.g = 0.0;
  return f;
}
`

/** Write a map into its channel of the packed bytes (zeros where there is no map). */
export function packField(packed: Uint8Array, map: Uint8Array | null, channel: number): void {
  const n = packed.length / CHANNELS
  if (map) for (let i = 0; i < n; i++) packed[i * CHANNELS + channel] = map[i]!
  else for (let i = 0; i < n; i++) packed[i * CHANNELS + channel] = 0
}
