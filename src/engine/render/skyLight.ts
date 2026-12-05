/**
 * Light from the whole sky as spherical harmonics (the nine coefficients a three.js `LightProbe`
 * holds): a gradient from the horizon to the zenith, a glow around the sun, and the ground below.
 * At golden hour the side of things facing the sun is lit warm and the other side cool — what a flat
 * hemisphere light can't do.
 *
 * Scaled like a `HemisphereLight`: a sky of one colour C at strength k lights every surface with C·k.
 * Pure: no three.js, no allocations per call (the sample directions are made once), tested in Vitest.
 */

export type Rgb = [number, number, number]

export interface SkyLook {
  /** Linear colours. */
  zenith: Rgb
  horizon: Rgb
  ground: Rgb
  sun: Rgb
  /** Unit direction towards the sun. */
  sunDir: readonly [number, number, number]
  /** Overall strength (as `HemisphereLight.intensity`). */
  intensity: number
  /** How fast the horizon colour gives way to the zenith's going up (lower: more horizon). */
  horizonFalloff: number
  /** Brightness of the glow around the sun, relative to the sky, and how tight it is. */
  glow: number
  glowPower: number
}

const SAMPLES = 256
/** Directions spread evenly over the sphere and the nine basis values for each. */
const dirs = new Float32Array(SAMPLES * 3)
const basis = new Float32Array(SAMPLES * 9)
{
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < SAMPLES; i++) {
    const y = 1 - ((i + 0.5) / SAMPLES) * 2
    const r = Math.sqrt(1 - y * y)
    const x = Math.cos(i * golden) * r
    const z = Math.sin(i * golden) * r
    dirs.set([x, y, z], i * 3)
    shBasis(x, y, z, basis, i * 9)
  }
}

/** Real SH basis up to band 2, in three.js order (SphericalHarmonics3.getBasisAt). */
function shBasis(x: number, y: number, z: number, out: Float32Array, o: number): void {
  out[o] = 0.282095
  out[o + 1] = 0.488603 * y
  out[o + 2] = 0.488603 * z
  out[o + 3] = 0.488603 * x
  out[o + 4] = 1.092548 * x * y
  out[o + 5] = 1.092548 * y * z
  out[o + 6] = 0.315392 * (3 * z * z - 1)
  out[o + 7] = 1.092548 * x * z
  out[o + 8] = 0.546274 * (x * x - y * y)
}

const radiance: Rgb = [0, 0, 0]

/** The sky's radiance in one direction (before the overall scale). */
function sky(look: SkyLook, x: number, y: number, z: number, out: Rgb): Rgb {
  if (y >= 0) {
    const t = Math.pow(y, look.horizonFalloff)
    for (let c = 0; c < 3; c++) out[c] = look.horizon[c]! + (look.zenith[c]! - look.horizon[c]!) * t
  } else {
    // the ground bounces light back, the horizon's colour still close to it
    const t = Math.min(1, -y * 4)
    for (let c = 0; c < 3; c++) out[c] = look.horizon[c]! + (look.ground[c]! - look.horizon[c]!) * t
  }
  const d = x * look.sunDir[0] + y * look.sunDir[1] + z * look.sunDir[2]
  if (d > 0 && look.glow > 0) {
    const g = look.glow * Math.pow(d, look.glowPower)
    for (let c = 0; c < 3; c++) out[c] = out[c]! + look.sun[c]! * g
  }
  return out
}

/**
 * The sky as an equirectangular picture (RGBA, linear radiance as the sky's colours show, without
 * `intensity`), laid out as three.js reads one: u around from -x through +z, v from straight down
 * (row 0) to straight up. For reflections (PMREM). `out` holds w·h·4 numbers.
 */
export function skyEquirect(look: SkyLook, w: number, h: number, out: Float32Array): Float32Array {
  for (let j = 0; j < h; j++) {
    const lat = ((j + 0.5) / h - 0.5) * Math.PI
    const cy = Math.cos(lat)
    const y = Math.sin(lat)
    for (let i = 0; i < w; i++) {
      const phi = ((i + 0.5) / w - 0.5) * 2 * Math.PI
      const L = sky(look, cy * Math.cos(phi), y, cy * Math.sin(phi), radiance)
      const o = (i + j * w) * 4
      out[o] = L[0]
      out[o + 1] = L[1]
      out[o + 2] = L[2]
      out[o + 3] = 1
    }
  }
  return out
}

/** Project the sky onto 9 SH coefficients: `out` holds 27 numbers (r, g, b for each). */
export function skySH(look: SkyLook, out = new Float32Array(27)): Float32Array {
  out.fill(0)
  // radiance that gives irradiance C·k for a uniform sky (E = π·L), over the sample weight 4π/N
  const w = ((4 * Math.PI) / SAMPLES) * (look.intensity / Math.PI)
  for (let i = 0; i < SAMPLES; i++) {
    const L = sky(look, dirs[i * 3]!, dirs[i * 3 + 1]!, dirs[i * 3 + 2]!, radiance)
    for (let j = 0; j < 9; j++) {
      const b = basis[i * 9 + j]! * w
      out[j * 3] = out[j * 3]! + L[0] * b
      out[j * 3 + 1] = out[j * 3 + 1]! + L[1] * b
      out[j * 3 + 2] = out[j * 3 + 2]! + L[2] * b
    }
  }
  return out
}

/** The light a surface facing `n` gets from the coefficients (the shader's shGetIrradianceAt). */
export function shIrradiance(sh: Float32Array, nx: number, ny: number, nz: number, out: Rgb = [0, 0, 0]): Rgb {
  const k = [
    0.886227,
    2 * 0.511664 * ny,
    2 * 0.511664 * nz,
    2 * 0.511664 * nx,
    2 * 0.429043 * nx * ny,
    2 * 0.429043 * ny * nz,
    0.743125 * nz * nz - 0.247708,
    2 * 0.429043 * nx * nz,
    0.429043 * (nx * nx - ny * ny),
  ]
  out[0] = out[1] = out[2] = 0
  for (let j = 0; j < 9; j++) for (let c = 0; c < 3; c++) out[c] = out[c]! + sh[j * 3 + c]! * k[j]!
  return out
}
