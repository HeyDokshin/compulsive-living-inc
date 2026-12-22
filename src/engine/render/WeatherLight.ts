/** Two maps the weather's shaders light by: how high the water stands (caustics) and what hides the lamps. */
import type { SceneUniforms } from './SceneUniforms'
import type { EngineConfig } from '../engineConfig'
import type { Entity } from '../types'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { BlockAtlas } from './BlockAtlas'
import { LampHorizon } from './lampHorizon'
import { WaterHeight } from './waterHeight'
import { waterDaylight } from './waterLight'

export class WeatherLight {
  private readonly waterHeight = new WaterHeight()
  private readonly lampHorizon = new LampHorizon()
  private readonly stopsLamps = (id: number) => id !== 0 && this.atlas.table.kind[id] !== 0 && this.atlas.table.liquid?.[id] !== 1

  constructor(
    private uniforms: SceneUniforms,
    private atlas: BlockAtlas,
    private cfg: EngineConfig,
    private blockers: Iterable<Entity>,
  ) {}

  /** The config changed: both maps are made again. */
  reset(): void {
    this.waterHeight.dispose()
    this.lampHorizon.invalidate()
  }

  /** Every frame; `here`: the island is shown, outdoors. */
  update(world: VoxelWorld, here: boolean): void {
    this.uniforms.terrain.uDaylight.value = this.cfg.light.dayCycle ? waterDaylight(this.cfg.light.time) : 1
    const liquid = this.atlas.table.liquid
    const litWater =
      here &&
      liquid &&
      world.sizeX > 0 &&
      world.sizeZ > 0 &&
      this.cfg.render.weatherDetail >= 2 &&
      this.uniforms.terrain.uCaustics.value > 0 &&
      this.uniforms.terrain.uDaylight.value > 0
    this.uniforms.weather.uHasWaterHeight.value = litWater ? 1 : 0
    this.uniforms.weather.uWaterHeight.value = litWater ? this.waterHeight.update(world, liquid) : null
    const occlusion = here && this.cfg.render.shadows && this.cfg.render.weatherDetail > 0 ? this.cfg.render.lamps.occlusion : 0
    this.uniforms.weather.uLampOcclusion.value = occlusion
    if (occlusion > 0 && this.uniforms.weather.uLampCount.value > 0) {
      this.lampHorizon.update(world, this.blockers, this.stopsLamps, this.uniforms.weather.uLampAt.value, this.uniforms.weather.uLampCount.value)
      this.uniforms.weather.uLampHorizon.value = this.lampHorizon.texture
    }
  }

  dispose(): void {
    this.waterHeight.dispose()
    this.uniforms.weather.uWaterHeight.value = null
    this.lampHorizon.texture.dispose()
    this.uniforms.weather.uLampHorizon.value = null
  }
}
