import { Vector2, Vector3, type Texture } from 'three'

/** One tile of world space, in blocks. Shadows are stored in the plane of the cloud base. */
export const CLOUD_PERIOD = 112
export const CLOUD_THICKNESS = 6
export const createCloudUniforms = () => ({
  uCloudField: { value: null as Texture | null },
  uCloudBase: { value: 0 },
  uCloudSlope: { value: new Vector2() },
  uCloudSun: { value: new Vector3() },
  uCloudAt: { value: new Vector2() },
  uClouds: { value: 0 },
})

export const CLOUD_PROJECT = `
uniform highp sampler2D uCloudField;
uniform float uCloudBase;
uniform vec2 uCloudSlope;
uniform vec2 uCloudAt;
uniform float uClouds;
const float cloudPeriod = ${CLOUD_PERIOD}.0;
const float cloudDepth = ${CLOUD_THICKNESS}.0;
vec2 cloudUV(vec2 worldXZ) { return (worldXZ - uCloudAt) / cloudPeriod; }
float cloudLight(vec3 world) {
  if (uCloudBase <= 0.0 || uClouds <= 0.0) return 1.0;
  vec2 hit = world.xz + (uCloudBase - world.y) * uCloudSlope;
  return 1.0 - uClouds * textureLod(uCloudField,cloudUV(hit),0.0).g;
}
`

/** The same shaped caps and gently scalloped bases feed the eye and sun integrals. */
export const CLOUD_DENSITY = `
uniform sampler2D uNoise;
// Trilinear noise from two adjacent, offset slices of the periodic texture.
// Integer tile frequencies preserve the wind wrap, including at grazing angles.
float cloudDetail(vec2 uv,float h) {
  float layer=h*3.0;
  vec2 p=uv*2.0+floor(layer)*vec2(0.173,0.317);
  float a=textureLod(uNoise,p,0.0).r;
  float b=textureLod(uNoise,p+vec2(0.173,0.317),0.0).r;
  return mix(a,b,smoothstep(0.0,1.0,fract(layer)))-0.5;
}
float cloudDensity(float shape,float h,vec2 uv) {
  if(shape<0.01) return 0.0;
  float eddy=cloudDetail(uv,h)*0.22+cloudDetail(uv*2.0,h*2.0)*0.085;
  shape=clamp(shape+eddy,0.0,1.0);
  float bottom = 0.17 - shape * 0.12 - 0.72*eddy;
  float top = 0.17 + 0.82 * shape;
  return smoothstep(0.0,0.23,shape) * smoothstep(bottom-0.045,bottom+0.045,h)
    * (1.0-smoothstep(top-0.07,top+0.035,h));
}
`
