/**
 * The light of the sun (and the moon) through a room's windows, drawn: one mesh of patches on the
 * floor and up the walls (`windowLight.ts` says where), with the window's frame, blinds and the
 * leaves outside cut out of it in the shader. The source is wide, not a point: the cut-outs blur
 * with the distance the light has travelled, so the frame is crisp at the sill and soft across the
 * room.
 */
import type { PluginApi } from '@sdk'
import type { RoomBox, Side, WallRun } from './shell'
import { makeParts, VERT, windowPatch, type Inside, type WindowRect } from './windowLight'

type Three = PluginApi['render']['three']

/** Where the light is now: towards it (unit), and how high it stands (0 at the horizon … 1). */
export interface SunNow {
  dir: [number, number, number]
  high: number
}

export interface SunLook {
  /** How bright the patch is at most, and what is left of the soft pool under the window then (0…1). */
  light: number
  pool: number
  /** Panes across and up; half the width of a bar between them (blocks). */
  panesX: number
  panesY: number
  bar: number
  /** Blur per block the light has travelled (the sun's width), and how much dimmer per block. */
  soft: number
  fade: number
  /** Blocks added around the window for the blurred edge. */
  margin: number
  /** Leaves outside: how dark their shade (0…1), how big (blocks), how fast they stir. */
  leaves: number
  leafSize: number
  leafSpeed: number
}

export interface WindowSun {
  readonly mesh: InstanceType<Three['Mesh']>
  /**
   * Each frame: where the light comes from (unit, towards it), its colour and strength (0: none), and
   * the walls cut low for the camera (no light is drawn up those; `lowVersion` changes when they do).
   */
  update(
    dir: readonly [number, number, number],
    color: InstanceType<Three['Color']>,
    opacity: number,
    time: number,
    low: ReadonlySet<Side>,
    lowVersion: number,
    look: SunLook,
  ): void
  dispose(): void
}

/**
 * How strongly the sun's patch shows: by the light's strength (0…1), how high it stands (0 at the
 * horizon … 1), how grey the sky is (0.4 a full overcast … 1 clear) and the rain (0…1). None under a
 * full overcast, in the rain, or with the light at the horizon.
 */
export function directLight(look: SunLook, strength: number, high: number, grey: number, rain: number): number {
  return look.light * Math.min(1, strength * 1.4) * Math.min(1, high * 4) * Math.max(0, (grey - 0.4) / 0.6) * (1 - rain)
}

/** What is left of the soft pool under a window while the sun's patch lies in the room (1: all of it). */
export function poolLeft(look: SunLook, direct: number): number {
  return 1 - (1 - look.pool) * Math.min(1, direct / Math.max(0.01, look.light))
}

/** Triangles a window's light can take: three surfaces, each a fan of up to eight corners. */
const TRIS = 3 * 6
/** The patches lie this far off the floor and the walls. */
const LIFT = 0.012
const OFF_WALL = 0.03
/** The light must turn this far (cosine of the angle) to be laid out again. */
const TURNED = Math.cos((0.25 * Math.PI) / 180)

const DECLS = `
uniform vec2 uWlPanes;
uniform vec4 uWlShape; // bar, soft, fade, blinds
uniform vec4 uWlLeaves; // shade, 1 / size, time, 0
varying vec2 vWlAt;
varying vec2 vWlSize;
varying float vWlFar;
// light left by a bar of half-width b, d away from its middle, seen through a source s wide
float wlBar(float d, float b, float s) { return 1.0 - min(1.0, max(0.0, min(d + s, b) - max(d - s, -b)) / (2.0 * s)); }
// …and by an edge d inside the opening
float wlEdge(float d, float s) { return clamp((d + s) / (2.0 * s), 0.0, 1.0); }
float wlHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float wlNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wlHash(i), wlHash(i + vec2(1.0, 0.0)), f.x), mix(wlHash(i + vec2(0.0, 1.0)), wlHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float wlMask() {
  float s = uWlShape.y * vWlFar + 0.012;
  vec2 p = vWlAt * vWlSize;
  float m = wlEdge(p.x, s) * wlEdge(vWlSize.x - p.x, s) * wlEdge(p.y, s) * wlEdge(vWlSize.y - p.y, s);
  vec2 cell = vWlSize / uWlPanes;
  vec2 d = abs(mod(p + 0.5 * cell, cell) - 0.5 * cell);
  if (uWlPanes.x > 1.5) m *= wlBar(d.x, uWlShape.x, s);
  if (uWlPanes.y > 1.5) m *= wlBar(d.y, uWlShape.x, s);
  if (uWlShape.w > 0.5) {
    float slat = vWlSize.y / uWlShape.w;
    m *= wlBar(abs(mod(p.y, slat) - 0.5 * slat), 0.28 * slat, s);
  }
  if (uWlLeaves.x > 0.0) {
    vec2 q = p * uWlLeaves.y + vec2(uWlLeaves.z, uWlLeaves.z * 0.6);
    float leaf = wlNoise(q) * 0.65 + wlNoise(q * 2.3 + 5.1) * 0.35;
    m *= 1.0 - uWlLeaves.x * smoothstep(0.42, 0.68, leaf);
  }
  return m / (1.0 + vWlFar * uWlShape.z);
}
`

/**
 * The patches for a room's windows (`plane` of a run is its wall's inner face): the room inside its
 * ring of walls, the floor at `floorY`, the windows from `sill` to `top` above it; `blinds`: slats
 * across each window (0: none).
 */
export function buildWindowSun(
  api: PluginApi,
  openings: ReadonlyArray<{ run: WallRun; a: number; b: number }>,
  box: RoomBox,
  floorY: number,
  sill: number,
  top: number,
  blinds: number,
): WindowSun {
  const T = api.render.three
  const room: Inside = { x0: box.x0 + 1, x1: box.x0 + box.w - 1, z0: box.z0 + 1, z1: box.z0 + box.d - 1, floor: floorY }
  const windows: WindowRect[] = openings.map(({ run, a, b }) => ({
    alongX: run.side === 'north' || run.side === 'south',
    plane: run.plane,
    a,
    b,
    y0: floorY + sill,
    y1: floorY + top,
    inward: [-run.out[0], -run.out[1]],
  }))
  const max = Math.max(1, windows.length) * TRIS * 3
  const pos = new Float32Array(max * 3)
  const at = new Float32Array(max * 2)
  const size = new Float32Array(max * 2)
  const far = new Float32Array(max)
  const geo = new T.BufferGeometry()
  const attrs = [new T.BufferAttribute(pos, 3), new T.BufferAttribute(at, 2), new T.BufferAttribute(size, 2), new T.BufferAttribute(far, 1)]
  for (const a of attrs) a.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', attrs[0]!)
  geo.setAttribute('aWlAt', attrs[1]!)
  geo.setAttribute('aWlSize', attrs[2]!)
  geo.setAttribute('aWlFar', attrs[3]!)
  geo.setDrawRange(0, 0)
  const uniforms = {
    uWlPanes: { value: new T.Vector2(2, 2) },
    uWlShape: { value: new T.Vector4(0.05, 0.05, 0.1, 0) },
    uWlLeaves: { value: new T.Vector4(0, 1, 0, 0) },
  }
  // (both sides: which way a patch's corners wind depends on where the light comes from)
  const mat = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, color: '#ffffff', side: T.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 aWlAt;\nattribute vec2 aWlSize;\nattribute float aWlFar;\nvarying vec2 vWlAt;\nvarying vec2 vWlSize;\nvarying float vWlFar;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWlAt = aWlAt;\nvWlSize = aWlSize;\nvWlFar = aWlFar;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DECLS)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= wlMask();')
  }
  mat.customProgramCacheKey = () => 'rooms:window-sun'
  api.render.stylize(mat)
  const mesh = new T.Mesh(geo, mat)
  mesh.renderOrder = 3
  mesh.frustumCulled = false
  mesh.visible = false

  const parts = makeParts()
  const laid: [number, number, number] = [0, 0, 0]
  let laidLow = -1
  const sideOf = (nx: number, nz: number): Side => (nx > 0 ? 'west' : nx < 0 ? 'east' : nz > 0 ? 'north' : 'south')

  /** Lay the patches out for a direction of light. */
  const lay = (dir: readonly [number, number, number], low: ReadonlySet<Side>, margin: number) => {
    let v = 0
    for (const win of windows) {
      const n = windowPatch(win, dir, room, margin, parts)
      const w = win.b - win.a
      const h = win.y1 - win.y0
      for (let k = 0; k < n; k++) {
        const part = parts[k]!
        const wall = part.surface === 'wall'
        if (wall && low.has(sideOf(part.nx, part.nz))) continue
        const dx = wall ? part.nx * OFF_WALL : 0
        const dy = wall ? 0 : LIFT
        const dz = wall ? part.nz * OFF_WALL : 0
        // a fan from the first corner
        for (let i = 1; i + 1 < part.count; i++)
          for (const c of [0, i, i + 1]) {
            const o = c * VERT
            pos[v * 3] = part.verts[o]! + dx
            pos[v * 3 + 1] = part.verts[o + 1]! + dy
            pos[v * 3 + 2] = part.verts[o + 2]! + dz
            at[v * 2] = part.verts[o + 3]!
            at[v * 2 + 1] = part.verts[o + 4]!
            size[v * 2] = w
            size[v * 2 + 1] = h
            far[v] = part.verts[o + 5]!
            v++
          }
      }
    }
    for (const a of attrs) a.needsUpdate = true
    geo.setDrawRange(0, v)
  }

  return {
    mesh,
    update(dir, color, opacity, time, low, lowVersion, look) {
      mat.opacity = opacity
      mesh.visible = opacity > 0.005
      if (!mesh.visible) return
      mat.color.copy(color)
      uniforms.uWlPanes.value.set(look.panesX, look.panesY)
      uniforms.uWlShape.value.set(look.bar, look.soft, look.fade, blinds)
      uniforms.uWlLeaves.value.set(look.leaves, 1 / Math.max(0.05, look.leafSize), time * look.leafSpeed, 0)
      if (dir[0] * laid[0] + dir[1] * laid[1] + dir[2] * laid[2] > TURNED && lowVersion === laidLow) return
      laid[0] = dir[0]
      laid[1] = dir[1]
      laid[2] = dir[2]
      laidLow = lowVersion
      lay(dir, low, look.margin)
    },
    dispose() {
      geo.dispose()
      mat.dispose()
    },
  }
}
