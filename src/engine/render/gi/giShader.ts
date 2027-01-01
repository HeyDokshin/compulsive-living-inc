import { CLOUD_PROJECT, type createCloudUniforms } from '../cloudField'
import { BENT_GLSL } from './bent'
import { ShaderChunk, Color, Data3DTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector3 } from 'three'

/** Stored bounce = real bounce / this (8 bits per channel hold 0…1). */
export const GI_RANGE = 1.5
/** The same for the lamps' bounce. */
export const GI_LAMP_RANGE = 2

/** Uniforms every stylized lit material reads (the island's bounced light, see `IrradianceVolume`). */
export const createGiUniforms = (cloud: ReturnType<typeof createCloudUniforms>) => ({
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
  /** Bent normals: how far the fill light's normal leans to the open sky (0 = off), and the step (blocks) the slope is taken over. */
  uGIBent: { value: 0 },
  uGIBentStep: { value: 2 },
  /** Sun colour × intensity × bounce strength × GI_RANGE: what one stored unit of bounce is worth. */
  uGISun: { value: new Color(0, 0, 0) },
  /** The lamps' own bounce (`LampBounce`), on the island and in rooms: 0 = none to show. */
  uGILampsOn: { value: 0 },
  /** rgb = bounce / GI_LAMP_RANGE, a = the share of it that came up from floors and ground. */
  uGILamps: { value: emptyVolume(0) },
  uGILampsOrigin: { value: new Vector3() },
  uGILampsScale: { value: new Vector3(1, 1, 1) },
  /** What one stored unit is worth: how bright the lamps are now × strength × GI_LAMP_RANGE. */
  uGILampsGain: { value: 0 },
  /** How much of its own bounce a floor is spared (0…1). */
  uGILampsFloor: { value: 0.85 },
  /** Shadows of passing clouds on the island: how dark (0 = none; rooms, icons), and where they have drifted (blocks). */
  ...cloud,
})

export function emptyVolume(sky = 255): Data3DTexture {
  const t = new Data3DTexture(new Uint8Array([0, 0, 0, sky]), 1, 1, 1)
  // (smooth as those that take its place: three's WebGPU renderer goes on with the filter of the first)
  t.minFilter = t.magFilter = LinearFilter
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
uniform float uGIBent;
uniform float uGIBentStep;
uniform vec3 uGISun;
uniform float uGILampsOn;
uniform highp sampler3D uGILamps;
uniform vec3 uGILampsOrigin;
uniform vec3 uGILampsScale;
uniform float uGILampsGain;
uniform float uGILampsFloor;
${CLOUD_PROJECT}
float cloudHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float cloudNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x), mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`

/**
 * Extends `lights_fragment_begin`: the fill light (sky, hemisphere) scaled by how much sky the spot
 * sees, plus the sunlight bounced to it.
 */
export const GI_FRAGMENT = `
float clSunLight = cloudLight(vGIWorld);
// Attenuate only the directional light, before its BRDF and the custom water glints.
// Point lights (including outdoor lamps at dusk) keep their full radiance.
${ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', '$&\n directLight.color *= clSunLight;')}
if (uCloudBase <= 0.0 && uClouds > 0.0) {
  // the sun dimmed where a cloud passes: broad soft shapes, drifting
  vec2 cp = vGIWorld.xz - uCloudAt;
  float cloud = cloudNoise(cp * 0.06) * 0.68 + cloudNoise(cp * 0.15 + 7.3) * 0.32;
  reflectedLight.directDiffuse *= 1.0 - uClouds * smoothstep(0.42, 0.66, cloud);
}
vec3 giN = inverseTransformDirection(normal, viewMatrix);
if (uGIOn > 0.5) {
  vec3 giUvw = (vGIWorld + giN * uGIBias - uGIOrigin) * uGIScale;
  vec4 giS = uGIMix <= 0.001 ? texture(uGIA, giUvw) : (uGIMix >= 0.999 ? texture(uGIB, giUvw) : mix(texture(uGIA, giUvw), texture(uGIB, giUvw), uGIMix));
  // the bounce comes mostly from the ground below: walls, sides and undersides take it, not the ground itself
  float giFace = 1.0 - 0.85 * max(giN.y, 0.0);
  ${BENT_GLSL}
  irradiance = irradiance * mix(1.0, giS.a, uGISky) + giS.rgb * uGISun * giFace;
}
if (uGILampsOn > 0.5) {
  // the lamps' light sent back by what stands around; a floor takes little of what came up from floors
  vec4 giL = texture(uGILamps, (vGIWorld + giN * uGIBias - uGILampsOrigin) * uGILampsScale);
  irradiance += giL.rgb * (uGILampsGain * (1.0 - uGILampsFloor * giL.a * max(giN.y, 0.0)));
}
`
