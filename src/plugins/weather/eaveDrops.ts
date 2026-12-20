/**
 * Drops falling from the eaves: one draw, each drop reused when it has landed. Where they start and how
 * often is the plugin's business (eaves.ts, drip.ts); this only shows them fall and says when one lands.
 */
import type { PluginApi } from '@sdk'
import { fallTime } from './eaves'

type Three = PluginApi['render']['three']

/** Drops in the air at once. */
const DROPS = 64

export class EaveDrops {
  private readonly mesh: InstanceType<Three['InstancedMesh']>
  /** Per drop: when it left the eave, and how far it falls (blocks). */
  private readonly born: InstanceType<Three['InstancedBufferAttribute']>
  private readonly m: InstanceType<Three['Matrix4']>
  private readonly now = { value: 0 }
  private readonly gravity = { value: 14 }
  /** Per drop: when it lands (0 = it has), and where. */
  private readonly due = new Float32Array(DROPS)
  private readonly at = new Float32Array(DROPS * 2)
  private next = 0
  private live = 0

  constructor(
    api: PluginApi,
    private readonly land: (x: number, z: number) => void,
  ) {
    const T = api.render.three
    this.m = new T.Matrix4()
    const geo = new T.BoxGeometry(0.014, 0.11, 0.014)
    this.born = new T.InstancedBufferAttribute(new Float32Array(DROPS * 2).fill(-99), 2)
    this.born.setUsage(T.DynamicDrawUsage)
    geo.setAttribute('born', this.born)
    const mat = new T.MeshBasicMaterial({ color: '#dce9f2', transparent: true, opacity: 0.6, depthWrite: false })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNow = this.now
      shader.uniforms.uFallG = this.gravity
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 born;\nuniform float uNow;\nuniform float uFallG;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        float fallen = 0.5 * uFallG * (uNow - born.x) * (uNow - born.x);
        // (it stretches as it speeds up, and is gone when it lands)
        transformed.y *= 1.0 + fallen * 1.5;
        transformed *= fallen < born.y ? 1.0 : 0.0;
        transformed.y -= fallen;`,
        )
    }
    mat.customProgramCacheKey = () => 'eave-drops'
    this.mesh = api.render.add(new T.InstancedMesh(geo, api.render.stylize(mat), DROPS))
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    api.onDispose(() => {
      geo.dispose()
      mat.dispose()
    })
  }

  /** A drop leaves the eave at (x, top, z) and falls to `ground` under gravity `g`. */
  spawn(x: number, top: number, z: number, ground: number, g: number): void {
    const fall = top - ground
    if (fall <= 0) return
    const i = this.next
    this.next = (i + 1) % DROPS
    if (!this.due[i]) this.live++
    this.gravity.value = g
    this.mesh.setMatrixAt(i, this.m.makeTranslation(x, top, z))
    this.born.setXY(i, this.now.value, fall)
    this.due[i] = this.now.value + fallTime(fall, g)
    this.at[i * 2] = x
    this.at[i * 2 + 1] = z
    this.mesh.instanceMatrix.needsUpdate = true
    this.born.needsUpdate = true
    this.mesh.visible = true
  }

  update(dt: number): void {
    this.now.value += dt
    if (!this.live) {
      this.mesh.visible = false
      return
    }
    for (let i = 0; i < DROPS; i++) {
      const due = this.due[i]!
      if (!due || due > this.now.value) continue
      this.due[i] = 0
      this.live--
      this.land(this.at[i * 2]!, this.at[i * 2 + 1]!)
    }
  }
}
