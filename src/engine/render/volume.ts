/** HEY-142. The directional shadow projection is affine. Transform the first point
 * and the stride once per pixel, then sample raw PCSS depth along the view ray. */
export const VOLUME_GLSL = `
uniform highp sampler2D volumeDepth;
uniform mat4 volumeMatrix;
uniform vec3 volumeSun;
uniform vec3 volumeEye;
uniform float volumeReady;
uniform vec3 volumeLook;

uniform vec4 lampSphere;
uniform vec3 lampRadiance;

// Integrate a softened inverse-square source over the visible chord of a
// finite sphere. Subtract the boundary value so the halo fades to zero.
vec3 scatterLamp(vec2 uv, float depth) {
  vec4 endH = toWorld * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 ray = endH.xyz / endH.w - volumeEye;
  vec3 dir = normalize(ray);
  vec3 center = lampSphere.xyz - volumeEye;
  float along = dot(center, dir);
  vec3 offset = center - along * dir;
  float rr = lampSphere.w * lampSphere.w;
  float d2 = dot(offset, offset);
  if (d2 >= rr) return vec3(0.0);
  float halfChord = sqrt(rr - d2);
  float a = max(-along, -halfChord);
  float b = min(length(ray) - along, halfChord);
  if (a >= b) return vec3(0.0);
  float width = sqrt(d2 + 0.09);
  float integral = (atan(b / width) - atan(a / width)) / width - (b - a) / (rr + 0.09);
  return lampRadiance * integral;
}

vec3 scatterSun(vec3 color, vec2 uv, float depth) {
  vec4 endH = toWorld * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 ray = endH.xyz / endH.w - volumeEye;
  float distanceToSurface = length(ray);
  vec3 dir = ray / max(distanceToSurface, 0.0001);
  // Limit the march to the air near the island, even for a long camera boom.
  float beginRay = max(0.0, (focusZ - volumeLook.y) * distanceToSurface / max(-getViewZ(depth), 0.001));
  float span = min(max(distanceToSurface - beginRay, 0.0), 2.0 * volumeLook.y);
  float stride = span / 32.0;
  float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 p = volumeEye + dir * (beginRay + stride * jitter);
  vec3 delta = dir * stride;
  vec3 shadow = (volumeMatrix * vec4(p, 1.0)).xyz;
  vec3 stepShadow = (volumeMatrix * vec4(delta, 0.0)).xyz;
  float g = volumeLook.z;
  float phase = (1.0 - g*g) * pow(1.0 + g*g - 2.0*g*dot(dir, volumeSun), -1.5);
  float transmission = 1.0;
  float light = 0.0;
  for (int i = 0; i < 32; ++i) {
    vec3 edge = min(shadow, 1.0 - shadow);
    float coverage = smoothstep(0.0, 0.04, min(edge.x, min(edge.y, edge.z)));
    float visibility = step(shadow.z - 0.00035, texture2D(volumeDepth, shadow.xy).r);
    float height = exp(-max(p.y - focusY, 0.0) * 0.28);
    float density = height * (0.65 + 0.7 * mNoise(p.xz * 0.21 - mistDrift * 0.1));
    float through = exp(-density * volumeLook.x * shaftStrength * stride * coverage);
    light += transmission * (1.0 - through) * visibility;
    transmission *= through;
    shadow += stepShadow;
    p += delta;
  }
  return color * transmission + sunColor * light * phase;
}
`
