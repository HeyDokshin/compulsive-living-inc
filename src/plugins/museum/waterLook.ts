/**
 * The water of the aquariums as it is drawn: the ground in it with light playing over it, the deep behind it, the water
 * itself (what lies farther in is bluer; shafts of light come down through it) and the light it throws into the hall.
 */
import type { PluginApi } from '@sdk'

type Three = PluginApi['render']['three']
type Shader = Parameters<InstanceType<Three['Material']>['onBeforeCompile']>[0]

/** What all of it moves and shines by. */
export interface WaterNow {
  uClock: { value: number }
  /** How bright the light in the tanks is. */
  uLit: { value: number }
}

/** Bright threads where waves gather the light: two sets of them lie over a grid and pull it about. */
export const WEB_GLSL = `
uniform float uClock;
uniform float uLit;
float web(vec2 p) {
  vec2 q = p * 2.6;
  float bright = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    q += vec2(sin(q.y * 1.25 + uClock * 0.9 + k * 1.9), cos(q.x * 1.15 - uClock * 0.7 + k * 2.6)) * 0.62;
    bright += 1.0 - abs(sin(q.x + k * 0.7) + cos(q.y - k * 1.3)) * 0.5;
  }
  return pow(clamp(bright / 3.0, 0.0, 1.0), 5.0) * 1.9;
}
`

/** Where a ray from p along d leaves the box. */
export const LEAVES_GLSL = `
float leaves(vec3 p, vec3 d, vec3 lo, vec3 hi) {
  vec3 far = (mix(lo, hi, step(0.0, d)) - p) / (abs(d) + 1e-5) * sign(d + 1e-9);
  return max(0.0, min(far.x, min(far.y, far.z)));
}
`

const withPlace = (shader: Shader, boxed: boolean) => {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>\nvarying vec3 vAt;${boxed ? '\nattribute vec3 low; attribute vec3 high; flat varying vec3 vLow; flat varying vec3 vHigh;' : ''}`,
    )
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvAt = position;${boxed ? '\nvLow = low; vHigh = high;' : ''}`)
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <common>',
    `#include <common>\nvarying vec3 vAt;${boxed ? '\nflat varying vec3 vLow; flat varying vec3 vHigh;' : ''}\n${WEB_GLSL}${LEAVES_GLSL}`,
  )
}

const towards = 'normalize(isOrthographic ? (vec4(0.0, 0.0, -1.0, 0.0) * viewMatrix).xyz : vAt - cameraPosition)'

export function waterLook(api: PluginApi, now: WaterNow) {
  const T = api.render.three
  const made: Array<InstanceType<Three['Material']>> = []
  const make = <M extends InstanceType<Three['Material']>>(m: M, key: string, prepare: (shader: Shader) => void): M => {
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, now)
      prepare(shader)
    }
    m.customProgramCacheKey = () => `museum:${key}`
    made.push(m)
    return api.render.stylize(m)
  }
  return {
    /** The ground of a tank: what it is of, with the light dancing on it. */
    bed: (material: string) =>
      make(new T.MeshLambertMaterial({ map: api.render.material(material, 512), vertexColors: true }), 'bed', (shader) => {
        withPlace(shader, true)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `{
            float deep = clamp((vHigh.y - vAt.y) / max(0.2, vHigh.y - vLow.y), 0.0, 1.0);
            outgoingLight += diffuseColor.rgb * uLit * (0.28 + 0.85 * web(vAt.xz)) * mix(1.0, 0.72, deep);
          }
          #include <opaque_fragment>`,
        )
      }),
    /** What stands in the water: its own colours, the light over it. */
    sunk: () =>
      make(new T.MeshLambertMaterial({ vertexColors: true }), 'sunk', (shader) => {
        withPlace(shader, false)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vUp;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = normal.y;')
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace(
          '#include <opaque_fragment>',
          `outgoingLight += diffuseColor.rgb * uLit * (0.32 + 0.16 * vUp + 0.7 * web(vAt.xz + vAt.y * 0.4) * smoothstep(-0.2, 0.8, vUp));
            #include <opaque_fragment>`,
        )
      }),
    /** What is seen behind a tank in a wall: the deep, darker towards the foot, with far rocks and shafts of light. */
    deep: () =>
      make(new T.MeshBasicMaterial({ vertexColors: true }), 'deep', (shader) => {
        withPlace(shader, true)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `{
            float along = vAt.x + vAt.z;
            float far = 0.55 + 0.26 * sin(along * 0.9 + 1.0) + 0.14 * sin(along * 2.3) + 0.06 * sin(along * 5.1 + 2.0);
            float near = 0.3 + 0.2 * sin(along * 1.3 + 4.0) + 0.1 * sin(along * 3.4 + 1.0);
            float y = clamp((vAt.y - vLow.y) / max(0.2, vHigh.y - vLow.y), 0.0, 1.0);
            outgoingLight = vColor.rgb;
            outgoingLight *= 1.0 - 0.2 * (1.0 - smoothstep(far, far + 0.05, y * 2.6)) - 0.2 * (1.0 - smoothstep(near, near + 0.04, y * 2.6));
            float ray = sin((along + y * 0.7) * 2.1 + uClock * 0.16) + sin((along + y * 0.5) * 3.7 - uClock * 0.11);
            outgoingLight *= 0.75 + uLit * (0.5 + 0.34 * smoothstep(0.35, 1.7, ray) * y);
          }
          #include <opaque_fragment>`,
        )
      }),
    /** The water in its glass: its front, its sides, its surface. */
    water: () =>
      make(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), 'water', (shader) => {
        withPlace(shader, true)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vOut;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = normal;')
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOut;').replace(
          '#include <opaque_fragment>',
          `{
            vec3 look = ${towards};
            float through = leaves(vAt + look * 0.001, look, vLow, vHigh);
            float haze = 1.0 - exp(-through * 0.1);
            float up = clamp((vAt.y - vLow.y) / max(0.2, vHigh.y - vLow.y), 0.0, 1.0);
            vec3 body = vColor.rgb * (0.7 + 0.5 * up) * (0.45 + 0.75 * uLit);
            float alpha = haze;
            float shine = 0.0;
            if (vOut.y > 0.5) {
              // the surface: threads of light, and the sky of the room on it
              shine = 0.02 + 0.1 * web(vAt.xz * 0.9 + 3.0);
              alpha = 0.04 + haze * 0.3;
            } else {
              // glass: a slanting gleam, a brighter line where the water ends
              float along = dot(vAt.xz, vec2(vOut.z, -vOut.x));
              float gleam = smoothstep(0.86, 1.0, sin((along + vAt.y * 0.8) * 1.15 + 0.6)) * 0.06 + smoothstep(0.93, 1.0, sin((along + vAt.y * 0.8) * 1.15 + 1.35)) * 0.05;
              float rays = max(0.0, sin((along + up * 0.6) * 2.4 + uClock * 0.2) + sin((along + up * 0.45) * 4.1 - uClock * 0.14) - 0.5) * up * 0.07;
              shine = gleam + rays * uLit + 0.35 * smoothstep(vHigh.y - 0.035, vHigh.y - 0.01, vAt.y);
            }
            diffuseColor.a = clamp(alpha + shine * 0.6, 0.0, 0.92);
            outgoingLight = (body * alpha + vec3(0.8, 0.95, 1.0) * shine) / max(diffuseColor.a, 0.02);
          }
          #include <opaque_fragment>`,
        )
      }),
    /** Glass over dry land: hardly there but for a slanting gleam. */
    glass: () =>
      make(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), 'glass', (shader) => {
        withPlace(shader, false)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vOut;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = normal;')
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOut;').replace(
          '#include <opaque_fragment>',
          `{
            float along = vOut.y > 0.5 ? vAt.x - vAt.z : dot(vAt.xz, vec2(vOut.z, -vOut.x)) + vAt.y * 0.8;
            diffuseColor.a = 0.03 + 0.09 * smoothstep(0.8, 1.0, sin(along * 3.1 + 0.6)) + 0.05 * smoothstep(0.9, 1.0, sin(along * 3.1 + 1.5));
            outgoingLight = vColor.rgb;
          }
          #include <opaque_fragment>`,
        )
      }),
    /** The light of the tanks on the hall's floor: it brightens what is under it. */
    thrown: () =>
      make(
        new T.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          blending: T.CustomBlending,
          blendSrc: T.DstColorFactor,
          blendDst: T.OneFactor,
          blendSrcAlpha: T.ZeroFactor,
          blendDstAlpha: T.OneFactor,
        }),
        'thrown',
        (shader) => {
          withPlace(shader, false)
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `outgoingLight = vColor.rgb * uLit * (0.3 + 1.5 * web(vAt.xz * 0.62));
            #include <opaque_fragment>`,
          )
        },
      ),
    dispose: () => made.forEach((m) => m.dispose()),
  }
}
