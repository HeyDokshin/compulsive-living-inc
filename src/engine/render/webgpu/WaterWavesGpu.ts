/**
 * An experiment: the step of the ripples on the water as a WebGPU compute pass, beside the WebGL
 * one (`LocalWaterWaves`), which stays the game's own. The picture is still drawn by WebGL2, so the
 * field comes back from the GPU as numbers and goes up again as a texture — a frame or two late.
 * Off unless `render.water.waveCompute` is `webgpu` and the browser gives a device.
 */
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, type WebGLRenderer } from 'three'
import type { SceneUniforms } from '../SceneUniforms'
import { WAVE_MAX_STEPS, WAVE_STEP, WAVE_TAIL, type WaterWaves } from '../LocalWaterWaves'
import {
  WAVE_CELL,
  WAVE_IMPULSES,
  WAVE_PARAMS,
  WAVE_SIZE,
  WaveWindow,
  fillLevels,
  packWaveParams,
  waterLevelAt,
  waveLevels,
  type WaveImpulse,
  type WaveShore,
} from '../waveStep'

const N = WAVE_SIZE
const FIELD_BYTES = N * N * 2 * 4
const GROUP = 8
/** WebGPU's flags for what a buffer is for and how it is mapped, by the numbers its specification gives them. */
const MAP_READ = 0x1
const COPY_SRC = 0x4
const COPY_DST = 0x8
const UNIFORM = 0x40
const STORAGE = 0x80
const MAP_MODE_READ = 0x1

/** A device to compute on, or null where the browser has none to give (no WebGPU, no adapter, a refusal). */
export async function waveDevice(): Promise<GPUDevice | null> {
  try {
    const adapter = await globalThis.navigator?.gpu?.requestAdapter()
    return (await adapter?.requestDevice()) ?? null
  } catch {
    return null
  }
}

export class WaterWavesGpu implements WaterWaves {
  private readonly fields: [GPUBuffer, GPUBuffer]
  private readonly levelBuffer: GPUBuffer
  private readonly paramBuffer: GPUBuffer
  private readonly readback: GPUBuffer
  private readonly pipeline: GPUComputePipeline
  private readonly groups: [GPUBindGroup, GPUBindGroup]
  private readonly texture: DataTexture
  private readonly pixels = new Uint16Array(N * N * 2)
  private readonly levels = waveLevels()
  private readonly params = new Float32Array(WAVE_PARAMS)
  private readonly impulses: WaveImpulse[] = Array.from({ length: WAVE_IMPULSES }, () => ({ x: 0, z: 0, radius: 1, strength: 0, dirX: 0, dirZ: 0, level: -1 }))
  private readonly shore: WaveShore = { data: null, originX: 0, originZ: 0, sizeX: 1, sizeZ: 1, mask: false, sea: 0 }
  private readonly window = new WaveWindow()
  /** Which of the two fields holds the latest step. */
  private at = 0
  private pending = 0
  private remaining = 0
  private elapsed = 0
  private hasPrevious = false
  private mapping = false
  private gone = false
  /** Raised by a reset: numbers asked for before it are not shown after it. */
  private generation = 0
  private shoreVersion = -1

  constructor(
    private readonly uniforms: Pick<SceneUniforms, 'wave' | 'waveMap' | 'waterField'>,
    private readonly device: GPUDevice,
  ) {
    const storage = STORAGE | COPY_SRC
    this.fields = [device.createBuffer({ size: FIELD_BYTES, usage: storage }), device.createBuffer({ size: FIELD_BYTES, usage: storage })]
    this.levelBuffer = device.createBuffer({ size: this.levels.byteLength, usage: STORAGE | COPY_DST })
    this.paramBuffer = device.createBuffer({ size: this.params.byteLength, usage: UNIFORM | COPY_DST })
    this.readback = device.createBuffer({ size: FIELD_BYTES, usage: MAP_READ | COPY_DST })
    this.pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: WAVE_STEP_WGSL }), entryPoint: 'main' },
    })
    const group = (from: GPUBuffer, to: GPUBuffer) =>
      device.createBindGroup({
        layout: this.pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.paramBuffer } },
          { binding: 1, resource: { buffer: this.levelBuffer } },
          { binding: 2, resource: { buffer: from } },
          { binding: 3, resource: { buffer: to } },
        ],
      })
    this.groups = [group(this.fields[0], this.fields[1]), group(this.fields[1], this.fields[0])]
    this.texture = new DataTexture(this.pixels, N, N, RGFormat, HalfFloatType)
    this.texture.name = 'water.waves'
    this.texture.magFilter = this.texture.minFilter = LinearFilter
    this.texture.needsUpdate = true
  }

  add(x: number, z: number, radius: number, strength: number, heading?: number): void {
    if (this.pending === WAVE_IMPULSES || !Number.isFinite(x + z + radius + strength + (heading ?? 0)) || radius <= 0 || strength <= 0) return
    const wave = this.impulses[this.pending++]!
    wave.x = x
    wave.z = z
    wave.radius = Math.max(WAVE_CELL, Math.min(2, radius))
    wave.strength = Math.min(1, strength)
    wave.dirX = heading === undefined ? 0 : Math.sin(heading)
    wave.dirZ = heading === undefined ? 0 : Math.cos(heading)
  }

  update(_renderer: WebGLRenderer, dt: number, x: number, z: number): void {
    if (this.gone) return
    if (this.pending) this.remaining = WAVE_TAIL
    else if (this.remaining <= 0) return
    this.elapsed = Math.min(this.elapsed + dt, WAVE_STEP * WAVE_MAX_STEPS)
    const steps = Math.floor(this.elapsed / WAVE_STEP)
    if (!steps) return
    this.elapsed -= steps * WAVE_STEP
    const moved = this.window.follow(x, z, this.hasPrevious)
    const { device, window } = this
    if (this.readShore() || moved) {
      fillLevels(this.levels, this.shore, window.originX, window.originZ)
      device.queue.writeBuffer(this.levelBuffer, 0, this.levels)
    }
    for (let i = 0; i < this.pending; i++) {
      const wave = this.impulses[i]!
      wave.level = waterLevelAt(this.shore, wave.x, wave.z)
    }
    for (let step = 0; step < steps; step++) {
      // only the first step of a frame takes the impulses
      packWaveParams(this.params, window.originX, window.originZ, window.shiftX, window.shiftZ, this.hasPrevious, this.impulses, step ? 0 : this.pending)
      device.queue.writeBuffer(this.paramBuffer, 0, this.params)
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()
      pass.setPipeline(this.pipeline)
      pass.setBindGroup(0, this.groups[this.at]!)
      pass.dispatchWorkgroups(N / GROUP, N / GROUP)
      pass.end()
      device.queue.submit([encoder.finish()])
      this.at = 1 - this.at
      this.hasPrevious = true
      window.stepped()
    }
    this.pending = 0
    this.remaining -= steps * WAVE_STEP
    this.show()
    this.uniforms.wave.uLocalWaves.value = this.texture
    this.uniforms.wave.uWaveReady.value = Math.min(1, this.remaining / 0.25)
    if (this.remaining <= 0) this.reset()
  }

  /** Has the island's shoreline map changed since the levels were filled from it? */
  private readShore(): boolean {
    const field = this.uniforms.waterField
    const map = field.uHasShore.value ? field.uShoreMap.value : null
    const data = (map?.image as { data?: Uint8Array } | undefined)?.data ?? null
    const version = map?.version ?? -1
    const { shore } = this
    const mask = this.uniforms.waveMap.hasWaveMask.value > 0.5
    const sea = this.uniforms.waveMap.seaLevel.value
    const same =
      shore.data === data &&
      this.shoreVersion === version &&
      shore.mask === mask &&
      shore.sea === sea &&
      shore.originX === field.uWaterMapOrigin.value[0] &&
      shore.originZ === field.uWaterMapOrigin.value[1]
    if (same) return false
    shore.data = data
    this.shoreVersion = version
    shore.mask = mask
    shore.sea = sea
    shore.originX = field.uWaterMapOrigin.value[0]
    shore.originZ = field.uWaterMapOrigin.value[1]
    shore.sizeX = field.uWaterMapSize.value[0]
    shore.sizeZ = field.uWaterMapSize.value[1]
    return true
  }

  /** Ask for the latest field's numbers, unless the last asking is still out; they are shown when they come. */
  private show(): void {
    if (this.mapping) return
    this.mapping = true
    const { generation } = this
    const { originX, originZ } = this.window
    const encoder = this.device.createCommandEncoder()
    encoder.copyBufferToBuffer(this.fields[this.at]!, 0, this.readback, 0, FIELD_BYTES)
    this.device.queue.submit([encoder.finish()])
    this.readback.mapAsync(MAP_MODE_READ).then(
      () => {
        if (this.gone) return
        if (generation === this.generation) {
          const field = new Float32Array(this.readback.getMappedRange())
          const { pixels } = this
          for (let i = 0; i < pixels.length; i++) pixels[i] = DataUtils.toHalfFloat(field[i]!)
          this.texture.needsUpdate = true
          this.uniforms.wave.uWaveOrigin.value.set(originX, originZ)
        }
        this.readback.unmap()
        this.mapping = false
      },
      () => {
        this.mapping = false
      },
    )
  }

  reset(): void {
    this.pending = this.remaining = this.elapsed = 0
    this.hasPrevious = false
    this.generation++
    this.uniforms.wave.uLocalWaves.value = null
    this.uniforms.wave.uWaveReady.value = 0
  }

  dispose(): void {
    this.reset()
    this.gone = true
    for (const buffer of [...this.fields, this.levelBuffer, this.paramBuffer, this.readback]) buffer.destroy()
    this.texture.dispose()
  }
}

/** The same sum as `WAVE_STEP_GLSL` and `stepWaves`. */
export const WAVE_STEP_WGSL = /* wgsl */ `
struct Impulse { at: vec4f, dir: vec4f }
struct Params { origin: vec2f, shift: vec2f, hasPrevious: f32, count: f32, pad0: f32, pad1: f32, impulses: array<Impulse, ${WAVE_IMPULSES}> }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> levels: array<f32>;
@group(0) @binding(2) var<storage, read> previous: array<vec2f>;
@group(0) @binding(3) var<storage, read_write> next: array<vec2f>;
const N: i32 = ${N};
const ROW: i32 = ${N + 2};
const CELL: f32 = ${WAVE_CELL};

fn history(x: i32, y: i32) -> vec2f {
  let ox = x + i32(params.shift.x);
  let oy = y + i32(params.shift.y);
  if (params.hasPrevious < .5 || ox < 0 || oy < 0 || ox >= N || oy >= N) { return vec2f(0.); }
  return previous[oy * N + ox];
}
fn neighbour(l: i32, x: i32, y: i32, level: f32, height: f32) -> f32 {
  if (levels[l] == level) { return history(x, y).x; }
  return height;
}
@compute @workgroup_size(${GROUP}, ${GROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = i32(id.x);
  let y = i32(id.y);
  if (x >= N || y >= N) { return; }
  let l = (y + 1) * ROW + x + 1;
  let level = levels[l];
  if (level < 0.) {
    next[y * N + x] = vec2f(0.);
    return;
  }
  let old = history(x, y);
  let lap = neighbour(l + 1, x + 1, y, level, old.x) + neighbour(l - 1, x - 1, y, level, old.x)
          + neighbour(l + ROW, x, y + 1, level, old.x) + neighbour(l - ROW, x, y - 1, level, old.x) - 4. * old.x;
  let pixel = vec2f(f32(x) + .5, f32(y) + .5);
  let world = params.origin + pixel * CELL;
  var kick = 0.;
  let count = i32(params.count);
  for (var i = 0; i < count; i++) {
    let wave = params.impulses[i];
    let q = (world - wave.at.xy) / wave.at.z;
    if (dot(q, q) > 4. || wave.dir.z != level) { continue; }
    let dir = wave.dir.xy;
    var strength = exp(-6. * dot(q, q));
    if (dot(dir, dir) > .5) {
      let back = -dot(q, dir);
      let side = abs(dot(q, vec2f(-dir.y, dir.x)));
      let arm = side - .52 * back;
      strength = smoothstep(0., .35, back) * (1. - smoothstep(.65, 1.65, back)) * exp(-32. * arm * arm);
    }
    kick += strength * wave.at.w * .046;
  }
  let edge = min(pixel, vec2f(f32(N)) - pixel);
  let fade = smoothstep(.5, 10., min(edge.x, edge.y));
  let velocity = clamp(old.y * mix(.55, .965, fade) + .24 * lap + kick, -.13, .13);
  let height = clamp((old.x + velocity) * mix(.7, .99, fade), -.22, .22) * fade;
  next[y * N + x] = vec2f(height, velocity * fade);
}
`
