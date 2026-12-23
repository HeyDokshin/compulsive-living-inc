/** A field of rain streaks or snow flakes the graphics card places itself (see fall.ts): nothing is moved or sent each frame. */
import { type PluginApi } from '@sdk'
import { FALL_GLSL, SWAY_RATE, seedOf } from './fall'
import { NEAR_DROPS } from './particles'

type Three = PluginApi['render']['three']

/** The drops start over (unseen: each just takes another column) after this many falls of the box's height: keeps the numbers small enough for the shader. */
const FALLS = 4096

export class GpuField {
  private mesh: InstanceType<Three['InstancedMesh']>
  private material: InstanceType<Three['MeshBasicMaterial']>
  private m: InstanceType<Three['Matrix4']>
  private streak: InstanceType<Three['Matrix4']>
  private readonly uniforms: {
    uFallAt: { value: InstanceType<Three['Vector3']> }
    /** Half the box's width, its floor from the camera's focus, its height. */
    uFallBox: { value: InstanceType<Three['Vector3']> }
    /** Blocks fallen, blocks blown sideways, seconds, how wide flakes sway. */
    uFall: { value: InstanceType<Three['Vector4']> }
    /** How a drop is stretched and leant. */
    uFallShape: { value: InstanceType<Three['Matrix3']> }
    /** The smallest and the largest flake; the third is 1 when sizes differ from drop to drop. */
    uFallSize: { value: InstanceType<Three['Vector3']> }
  }
  private fallen = 0
  private drifted = 0
  private time = 0

  constructor(
    api: PluginApi,
    geo: NonNullable<ConstructorParameters<Three['InstancedMesh']>[0]>,
    color: string,
    opacity: number,
    private max: number,
    private varyScale = false,
  ) {
    const T = api.render.three
    this.uniforms = {
      uFallAt: { value: new T.Vector3() },
      uFallBox: { value: new T.Vector3(1, 0, 1) },
      uFall: { value: new T.Vector4() },
      uFallShape: { value: new T.Matrix3() },
      uFallSize: { value: new T.Vector3(1, 1, varyScale ? 1 : 0) },
    }
    const seeds = new Float32Array(max * 4)
    const seed: [number, number, number, number] = [0, 0, 0, 0]
    for (let i = 0; i < max; i++) {
      seedOf(i, seed)
      seeds.set(seed, i * 4)
    }
    geo.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4))
    const basic = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    basic.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform mat3 uFallShape;\nuniform vec3 uFallSize;\n${FALL_GLSL}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        vec3 fallAt = fallPos();
        float fallK = 0.5 + 0.5 * sin(aSeed.w * 3.7);
        transformed = uFallShape * transformed * mix(1.0, uFallSize.x + (uFallSize.y - uFallSize.x) * fallK * fallK * fallK, uFallSize.z);
        // close to the eye a drop stays as thin as the others: no thick bars across the picture
        transformed *= clamp(-(viewMatrix * vec4(fallAt, 1.0)).z / ${NEAR_DROPS.toFixed(1)}, 0.0, 1.0);
        transformed += fallAt;`,
        )
    }
    basic.customProgramCacheKey = () => 'falling-gpu'
    this.material = api.render.stylize(basic)
    // every drop's own matrix stays as made (none): the shader places it
    this.mesh = api.render.add(new T.InstancedMesh(geo, this.material, max))
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.m = new T.Matrix4()
    this.streak = new T.Matrix4()
  }

  /** The smallest and the largest (blocks across). */
  sizes(small: number, large: number): void {
    this.uniforms.uFallSize.value.x = small
    this.uniforms.uFallSize.value.y = large
  }

  /** How thick and long each is, and how opaque. */
  shape(width: number, length: number, opacity: number): void {
    this.streak.makeScale(width, length, width)
    this.material.opacity = opacity
  }

  update(dt: number, count: number, c: { x: number; y: number; z: number }, r: number, motion: { fall: number; drift: number; sway: number }): void {
    const n = Math.min(this.max, count)
    this.mesh.count = n
    this.mesh.visible = n > 0
    const height = (this.varyScale ? 14 : 10) + 3
    // the clock runs on while nothing is shown, so the drops are somewhere new when they are
    this.fallen = (this.fallen + motion.fall * dt) % (height * FALLS)
    this.drifted = (this.drifted + motion.drift * dt) % (r * 2)
    this.time = (this.time + dt) % ((Math.PI * 2) / SWAY_RATE)
    if (!n) return
    const u = this.uniforms
    u.uFallAt.value.set(c.x, c.y, c.z)
    u.uFallBox.value.set(r, -3, height)
    u.uFall.value.set(this.fallen, this.drifted, this.time, motion.sway)
    // streaks lean the way they fall
    if (this.varyScale) u.uFallShape.value.identity()
    else u.uFallShape.value.setFromMatrix4(this.m.makeRotationZ(Math.atan2(motion.drift, motion.fall)).multiply(this.streak))
  }
}
