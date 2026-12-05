import { Color, Data3DTexture, RGBAFormat, UnsignedByteType, Vector3 } from 'three'

/** Stored bounce = real bounce / this (8 bits per channel hold 0…1). */
export const GI_RANGE = 1.5

/** Uniforms every stylized lit material reads (the island's bounced light, see `IrradianceVolume`). */
export const giUniforms = {
  /** 0 = off (rooms, icons, other pictures): the light stays as it was. */
  uGIOn: { value: 0 },
  /** The bake shown and the one fading in over it, and how far it has (0…1). */
  uGIA: { value: emptyVolume() },
  uGIB: { value: emptyVolume() },
  uGIMix: { value: 0 },
  /** World blocks of the grid's corner, and 1 / its size: texture coordinates from world positions. */
  uGIOrigin: { value: new Vector3() },
  uGIScale: { value: new Vector3(1, 1, 1) },
  /** The sample moves this far (blocks) off the surface. */
  uGIBias: { value: 0.6 },
  /** How much the sky's fill follows the sky seen (0…1). */
  uGISky: { value: 0.85 },
  /** Sun colour × intensity × bounce strength × GI_RANGE: what one stored unit of bounce is worth. */
  uGISun: { value: new Color(0, 0, 0) },
}

function emptyVolume(): Data3DTexture {
  const t = new Data3DTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1)
  t.format = RGBAFormat
  t.type = UnsignedByteType
  t.needsUpdate = true
  return t
}

export const GI_VERTEX_DECLS = `
varying vec3 vGIWorld;
`

/** After `project_vertex`: where the vertex is in the (unbent) world. */
export const GI_VERTEX = `
{
  vec4 giw = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    giw = batchingMatrix * giw;
  #endif
  #ifdef USE_INSTANCING
    giw = instanceMatrix * giw;
  #endif
  vGIWorld = (modelMatrix * giw).xyz;
}
`

export const GI_FRAGMENT_DECLS = `
varying vec3 vGIWorld;
uniform float uGIOn;
uniform highp sampler3D uGIA;
uniform highp sampler3D uGIB;
uniform float uGIMix;
uniform vec3 uGIOrigin;
uniform vec3 uGIScale;
uniform float uGIBias;
uniform float uGISky;
uniform vec3 uGISun;
`

/**
 * After `lights_fragment_begin`: the fill light (sky, hemisphere) scaled by how much sky the spot
 * sees, plus the sunlight bounced to it.
 */
export const GI_FRAGMENT = `
if (uGIOn > 0.5) {
  vec3 giN = inverseTransformDirection(normal, viewMatrix);
  vec3 giUvw = (vGIWorld + giN * uGIBias - uGIOrigin) * uGIScale;
  vec4 giS = mix(texture(uGIA, giUvw), texture(uGIB, giUvw), uGIMix);
  // the bounce comes mostly from the ground below: walls, sides and undersides take it, not the ground itself
  float giFace = 1.0 - 0.85 * max(giN.y, 0.0);
  irradiance = irradiance * mix(1.0, giS.a, uGISky) + giS.rgb * uGISun * giFace;
}
`
