import { Uint8BufferAttribute, type BufferGeometry, type Material } from 'three'

const hardSurfaceIds = { 'wood-x': 1, 'wood-y': 2, 'wood-z': 3, stone: 4 } as const

export function setHardSurfaceAttributes(
  geometry: BufferGeometry,
  colorIndex: readonly number[],
  chars: readonly string[],
  surfaces: Record<string, keyof typeof hardSurfaceIds>,
): void {
  const materials = colorIndex.map((i) => {
    const kind = surfaces[chars[i - 1] ?? '']
    return kind ? hardSurfaceIds[kind] : 0
  })
  geometry.setAttribute('hardSurface', new Uint8BufferAttribute(materials, 1))
  // The still-life batch transforms position and normal into world space.
  geometry.setAttribute('surfacePosition', geometry.getAttribute('position'))
  geometry.setAttribute('surfaceNormal', geometry.getAttribute('normal'))
}

export const HARD_SURFACE_GLSL = `
// Use the phase's fastest possible change across one pixel to fade out unresolved bands.
float surfaceBand(float phase, float span) {
  return sin(phase) * (1.0 - smoothstep(0.85, 2.7, span));
}

vec2 woodSurface(vec3 p, vec3 n, float kind, float footprint) {
  // q.x always runs along the grain. q.yz is the cross section of the timber.
  vec3 q = kind < 1.5 ? p.xyz : kind < 2.5 ? p.yzx : p.zxy;
  float across = kind < 1.5 ? n.x : kind < 2.5 ? n.y : n.z;
  vec2 section = q.yz + 0.19 * vec2(sin(q.x * 0.47), cos(q.x * 0.37));
  float distanceFromPith = length(section);
  float phase = distanceFromPith * 3.6 + 0.62 * sin(section.x * 0.83 + section.y * 1.03);
  float ring = surfaceBand(phase, footprint * 4.5);
  float stripes = surfaceBand(phase + 0.4 * sin(q.x * 0.6), footprint * 4.7);
  float fibers = surfaceBand(q.y * 8.7 + q.z * 6.7 + sin(q.x * 0.72), footprint * 11.1);
  float endGrain = smoothstep(0.45, 0.83, across);
  float tone = mix(0.12 * stripes + 0.042 * fibers, 0.19 * ring - 0.025, endGrain);
  float relief = mix(0.045 * stripes + 0.026 * fibers, 0.04 * ring, endGrain);
  return vec2(tone, relief);
}

float stoneHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float stoneNoise(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(stoneHash(cell), stoneHash(cell + vec3(1,0,0)), f.x);
  float b = mix(stoneHash(cell + vec3(0,1,0)), stoneHash(cell + vec3(1,1,0)), f.x);
  float c = mix(stoneHash(cell + vec3(0,0,1)), stoneHash(cell + vec3(1,0,1)), f.x);
  float d = mix(stoneHash(cell + vec3(0,1,1)), stoneHash(cell + vec3(1,1,1)), f.x);
  return mix(mix(a,b,f.y), mix(c,d,f.y), f.z) - 0.5;
}

vec2 stoneSurface(vec3 p, float footprint) {
  float coarse = stoneNoise(p * 0.95);
  float fineFade = 1.0 - smoothstep(0.34, 0.89, footprint * 2.6);
  float fine = fineFade > 0.0 ? fineFade * stoneNoise(p * 2.6 + vec3(9,17,31)) : 0.0;
  float pores = max(0.0, -fine - 0.12);
  return vec2(0.29 * coarse + 0.14 * fine - 0.11 * pores, 0.17 * coarse + 0.072 * fine - 0.054 * pores);
}

vec2 hardSurfaceDetail(vec3 p, vec3 n, float kind, float rim, float footprint) {
  float resolved = 1.0 - smoothstep(0.22, 0.95, footprint);
  if (resolved <= 0.0 || kind < 0.5) return vec2(0.0);
  bool stone = kind > 3.5;
  vec2 detail = stone ? stoneSurface(p, footprint) : woodSurface(p, abs(n), kind, footprint);
  float edge = 1.0 - smoothstep(0.035, stone ? 0.42 : 0.32, rim);
  if (edge > 0.0) {
    float broken = stone ? 2.0 * stoneNoise(p * 1.6 + vec3(4,7,11))
                         : 0.57 * sin(dot(p, vec3(2.9, 1.7, 2.5))) + 0.43 * sin(dot(p, vec3(-4.1, 3.2, 1.2)));
    float wear = edge * smoothstep(-0.04, 0.62, broken);
    detail += wear * (stone ? vec2(0.30, -0.095) : vec2(0.25, -0.045));
  }
  return detail * resolved;
}
`

/** Add model-local detail after the voxel shader has installed the exposed-edge attribute. */
export function withHardSurface<T extends Material>(material: T): T {
  const prepare = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float hardSurface; attribute vec3 surfacePosition, surfaceNormal;\nvarying float vHardSurface; varying vec3 vSurfacePos, vSurfaceNormal;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfacePos = surfacePosition; vSurfaceNormal = surfaceNormal; vHardSurface = hardSurface;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHardSurface; varying vec3 vSurfacePos, vSurfaceNormal;\n' + HARD_SURFACE_GLSL)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float surfaceFootprint = max(length(dFdx(vSurfacePos)), length(dFdy(vSurfacePos)));
        float surfaceRim = min(min(vRimDistance.x, vRimDistance.y), min(vRimDistance.z, vRimDistance.w));
        vec2 surfaceDetail = hardSurfaceDetail(vSurfacePos, normalize(vSurfaceNormal), vHardSurface, surfaceRim, surfaceFootprint);
        diffuseColor.rgb *= 1.0 + surfaceDetail.x;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          float voxelSize = max(length(sx), length(sy)) / max(surfaceFootprint, 1e-5);
          vec3 rx = cross(sy, normal), ry = cross(normal, sx);
          float det = dot(sx, rx);
          vec3 grad = sign(det) * voxelSize * (dFdx(surfaceDetail.y) * rx + dFdy(surfaceDetail.y) * ry);
          if (abs(det) > 1e-10) normal = normalize(abs(det) * normal - grad);
        }
        #include <emissivemap_fragment>`,
      )
  }
  material.customProgramCacheKey = () => key() + '|hard-surface'
  return material
}
