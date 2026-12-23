import { HalfFloatType, LinearFilter, NoBlending, ShaderMaterial, Uniform, Vector2, Vector4, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { named } from './renderStats'
import { SCREEN_VERTEX } from './volume'
import type { SceneUniforms } from './SceneUniforms'
import { WAVE_CELL, WAVE_IMPULSES, WAVE_SIZE } from './waveStep'

const SIZE = WAVE_SIZE
const CELL = WAVE_CELL
const SPAN = SIZE * CELL
/** Seconds to a step, the most steps a frame makes up for, and how long the water runs on after the last impulse. */
export const WAVE_STEP = 1 / 60
export const WAVE_MAX_STEPS = 3
export const WAVE_TAIL = 2.5
const STEP = WAVE_STEP
const MAX_STEPS = WAVE_MAX_STEPS
const MAX_IMPULSES = WAVE_IMPULSES
const TAIL = WAVE_TAIL

/** The ripples round what moves in the water, whichever way their step is computed. */
export interface WaterWaves {
  add(x: number, z: number, radius: number, strength: number, heading?: number): void
  update(renderer: WebGLRenderer, dt: number, x: number, z: number): void
  reset(): void
  dispose(): void
}

/** The local waves as the water's shader reads them. */
export const createWaveUniforms = () => ({
  uLocalWaves: new Uniform<Texture | null>(null),
  uWaveOrigin: new Uniform(new Vector2()),
  uWaveReady: new Uniform(0),
})

/** What the wave step knows of the water's map. */
export const createWaveMapUniforms = () => ({
  hasWaveMask: new Uniform(0),
  seaLevel: new Uniform(0),
})

/** Height and velocity live in RG of two alternating targets. The field follows the
 * camera in whole-texel shifts, retaining the overlapping part in world coordinates. */
export class LocalWaterWaves implements WaterWaves {
  private read = this.target()
  private write = this.target()
  private readonly previous = new Uniform<Texture | null>(null)
  private readonly origin = new Vector2()
  private readonly shift = new Vector2()
  private readonly impulses = Array.from({ length: MAX_IMPULSES }, () => new Vector4())
  private readonly headings = Array.from({ length: MAX_IMPULSES }, () => new Vector2())
  private readonly count = new Uniform(0)
  private readonly hasPrevious = new Uniform(0)
  private readonly quad: FullScreenQuad
  private pending = 0
  private remaining = 0
  private elapsed = 0

  constructor(private readonly uniforms: Pick<SceneUniforms, 'wave' | 'waveMap' | 'waterField'>) {
    this.quad = new FullScreenQuad(
      new ShaderMaterial({
        uniforms: {
          previousWave: this.previous,
          waveOrigin: new Uniform(this.origin),
          shift: new Uniform(this.shift),
          hasPrevious: this.hasPrevious,
          impulseCount: this.count,
          impulses: new Uniform(this.impulses),
          headings: new Uniform(this.headings),
          uWaterMapSize: this.uniforms.waterField.uWaterMapSize,
          uWaterMapOrigin: this.uniforms.waterField.uWaterMapOrigin,
          uShoreMap: this.uniforms.waterField.uShoreMap,
          uHasShore: this.uniforms.waterField.uHasShore,
          ...this.uniforms.waveMap,
        },
        vertexShader: SCREEN_VERTEX,
        fragmentShader: WAVE_STEP_GLSL,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      }),
    )
  }

  private target(): WebGLRenderTarget {
    return named(
      new WebGLRenderTarget(SIZE, SIZE, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }),
      'water.waves',
    )
  }

  add(x: number, z: number, radius: number, strength: number, heading?: number): void {
    if (this.pending === MAX_IMPULSES || !Number.isFinite(x + z + radius + strength + (heading ?? 0)) || radius <= 0 || strength <= 0) return
    this.impulses[this.pending]!.set(x, z, Math.max(CELL, Math.min(2, radius)), Math.min(1, strength))
    const dir = this.headings[this.pending++]!
    if (heading === undefined) dir.set(0, 0)
    else dir.set(Math.sin(heading), Math.cos(heading))
  }

  update(renderer: WebGLRenderer, dt: number, x: number, z: number): void {
    if (this.pending) this.remaining = TAIL
    else if (this.remaining <= 0) return
    this.elapsed = Math.min(this.elapsed + dt, STEP * MAX_STEPS)
    const steps = Math.floor(this.elapsed / STEP)
    if (!steps) return
    this.elapsed -= steps * STEP
    // Match the diagonal viewing range without scrolling the texture on every small camera move.
    const move = !this.hasPrevious.value || Math.abs(x - this.origin.x - SPAN / 2) > 4 || Math.abs(z - this.origin.y - SPAN / 2) > 4
    if (move) {
      const left = Math.floor(x - SPAN / 2),
        bottom = Math.floor(z - SPAN / 2)
      this.shift.set((left - this.origin.x) / CELL, (bottom - this.origin.y) / CELL)
      this.origin.set(left, bottom)
    }
    const target = renderer.getRenderTarget()
    try {
      this.count.value = this.pending
      for (let step = 0; step < steps; step++) {
        this.previous.value = this.hasPrevious.value ? this.read.texture : null
        renderer.setRenderTarget(this.write)
        this.quad.render(renderer)
        const swap = this.read
        this.read = this.write
        this.write = swap
        this.hasPrevious.value = 1
        this.shift.set(0, 0)
        this.count.value = 0
      }
    } finally {
      renderer.setRenderTarget(target)
    }
    this.pending = 0
    this.remaining -= steps * STEP
    this.uniforms.wave.uLocalWaves.value = this.read.texture
    this.uniforms.wave.uWaveOrigin.value.copy(this.origin)
    this.uniforms.wave.uWaveReady.value = Math.min(1, this.remaining / 0.25)
    if (this.remaining <= 0) this.reset()
  }

  reset(): void {
    this.pending = this.remaining = this.elapsed = this.hasPrevious.value = 0
    this.uniforms.wave.uLocalWaves.value = this.previous.value = null
    this.uniforms.wave.uWaveReady.value = 0
  }

  dispose(): void {
    this.reset()
    this.read.dispose()
    this.write.dispose()
    this.quad.material.dispose()
    this.quad.dispose()
  }
}

export const WAVE_STEP_GLSL = `
uniform highp sampler2D previousWave;
uniform sampler2D uShoreMap;
uniform vec2 waveOrigin, shift, uWaterMapOrigin, uWaterMapSize;
uniform float hasPrevious, uHasShore, hasWaveMask, seaLevel;
uniform int impulseCount;
uniform vec4 impulses[${MAX_IMPULSES}];
uniform vec2 headings[${MAX_IMPULSES}];
const float size = ${SIZE}.;
const float cell = ${CELL};

float waterLevel(vec2 p) {
  vec2 uv = (p - uWaterMapOrigin) / uWaterMapSize;
  if(uHasShore < .5 || any(lessThan(uv,vec2(0.))) || any(greaterThanEqual(uv,vec2(1.)))) return seaLevel;
  vec3 shore = texture2D(uShoreMap,uv).rgb;
  if(shore.y < .01 || (hasWaveMask > .5 && shore.z < .5)) return -1.;
  return round(shore.x * 255.);
}
vec2 history(vec2 p) {
  vec2 old = p + shift;
  if(hasPrevious < .5 || any(lessThan(old,vec2(0.))) || any(greaterThanEqual(old,vec2(size)))) return vec2(0.);
  return texture2D(previousWave, old / size).rg;
}
float neighbour(vec2 pixel, vec2 world, vec2 offset, float level, float height) {
  return waterLevel(world + offset * cell) == level ? history(pixel + offset).r : height;
}
void main() {
  vec2 pixel = gl_FragCoord.xy;
  vec2 world = waveOrigin + pixel * cell;
  float level = waterLevel(world);
  if(level < 0.) {
    gl_FragColor = vec4(0.);
    return;
  }
  vec2 old = history(pixel);
  float lap = neighbour(pixel,world,vec2(1.,0.),level,old.x) + neighbour(pixel,world,vec2(-1.,0.),level,old.x)
            + neighbour(pixel,world,vec2(0.,1.),level,old.x) + neighbour(pixel,world,vec2(0.,-1.),level,old.x) - 4.*old.x;
  float kick = 0.;
  for(int i=0;i<${MAX_IMPULSES};i++) {
    if(i>=impulseCount) break;
    vec4 wave = impulses[i];
    vec2 q = (world - wave.xy) / wave.z;
    if(dot(q,q) > 4. || waterLevel(wave.xy) != level) continue;
    vec2 dir = headings[i];
    float strength = exp(-6.*dot(q,q));
    if(dot(dir,dir) > .5) {
      float back = -dot(q,dir);
      float side = abs(dot(q,vec2(-dir.y,dir.x)));
      float arm = side - .52 * back;
      strength = smoothstep(0.,.35,back)*(1.-smoothstep(.65,1.65,back))*exp(-32.*arm*arm);
    }
    kick += strength * wave.w * .046;
  }
  vec2 edge = min(pixel, size - pixel);
  float fade = smoothstep(.5,10.,min(edge.x,edge.y));
  float velocity = clamp(old.y * mix(.55,.965,fade) + .24 * lap + kick, -.13, .13);
  float height = clamp((old.x + velocity) * mix(.7,.99,fade), -.22, .22) * fade;
  gl_FragColor = vec4(height,velocity*fade,0.,1.);
}
`

export const LOCAL_WAVE_GLSL = `
uniform highp sampler2D uLocalWaves;
uniform vec2 uWaveOrigin;
uniform float uWaveReady;
vec2 localWaveSlope(vec2 worldXZ) {
  if(uWaveReady <= 0.) return vec2(0.);
  vec2 uv = (worldXZ - uWaveOrigin) / ${SPAN}.;
  if(any(lessThanEqual(uv,vec2(0.))) || any(greaterThanEqual(uv,vec2(1.)))) return vec2(0.);
  const vec2 d = vec2(1.,0.) / ${SIZE}.;
  vec2 slope = vec2(texture2D(uLocalWaves,uv+d.xy).r-texture2D(uLocalWaves,uv-d.xy).r,
                   texture2D(uLocalWaves,uv+d.yx).r-texture2D(uLocalWaves,uv-d.yx).r) / ${2 * CELL};
  return slope * uWaveReady;
}
`
