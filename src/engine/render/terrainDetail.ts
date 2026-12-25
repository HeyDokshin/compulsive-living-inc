import type { SceneUniforms } from './SceneUniforms'
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three'
import type { MaterialService } from '../materials/MaterialService'
import type { DetailPlan } from './BlockAtlas'

/** What the weather makes of any ground: mud where water stands, the crust of lying snow. */
const MUD_TAG = '#core:ground_mud'
const SNOW_TAG = '#core:ground_snow'

/** How the ground's materials are drawn: texels of a tile, the most anisotropy the GPU takes, with their own normals. */
export interface DetailLook {
  size: number
  anisotropy: number
  normals: boolean
}

/**
 * The rounded island's materials (grass, rock, sand…), a layer each: how their color differs from
 * their average (the ground's own color tints it) with their height, and their normals with the
 * shade in their grooves. Mipmaps make the detail fade with distance by themselves.
 */
export class TerrainDetail {
  private token = 0
  private color: DataArrayTexture | null = null
  private normal: DataArrayTexture | null = null
  private readonly blank: DataArrayTexture
  private last: { plan: DetailPlan; look: DetailLook } | null = null

  constructor(
    private uniforms: SceneUniforms,
    private materials: MaterialService,
  ) {
    // until the pictures are drawn the ground keeps its plain color
    this.blank = layered(new Uint8Array(4).fill(128), 1, 1, 1)
    this.uniforms.terrain.uDetailAtlas.value = this.uniforms.terrain.uDetailNormals.value = this.blank
  }

  /** Draw the same materials anew if they should look otherwise now. */
  restyle(look: DetailLook): void {
    if (this.last && (this.last.look.size !== look.size || this.last.look.normals !== look.normals)) void this.build(this.last.plan, look)
  }

  async build(plan: DetailPlan, look: DetailLook): Promise<void> {
    this.last = { plan, look }
    const { size } = look
    const token = ++this.token
    const ids = [...plan.materials]
    const slotOf = (tag: string): number => {
      const id = this.materials.tagged(tag)
      return id === undefined ? -1 : ids.push(id) - 1
    }
    const mud = slotOf(MUD_TAG)
    const crust = slotOf(SNOW_TAG)
    const layers = Math.max(1, ids.length)
    const bytes = size * size * 4
    const color = new Uint8Array(bytes * layers).fill(128)
    const normal = look.normals ? new Uint8Array(bytes * layers) : null
    if (normal) for (let i = 0; i < normal.length; i += 4) normal.set([128, 128, 255, 255], i)
    await Promise.all(
      ids.map(async (id, slot) => {
        if (!this.materials.has(id)) return
        const px = await this.materials.surface(id, size)
        if (!px || token !== this.token) return
        color.set(px.color, slot * bytes)
        normal?.set(px.normal, slot * bytes)
      }),
    )
    if (token !== this.token) return
    this.color?.dispose()
    this.normal?.dispose()
    this.color = layered(color, size, layers, look.anisotropy)
    this.normal = normal && layered(normal, size, layers, look.anisotropy)
    const u = this.uniforms.terrain
    u.uDetailAtlas.value = this.color
    u.uDetailNormals.value = this.normal ?? this.color
    u.uDetailNormalsOn.value = this.normal ? 1 : 0
    u.uVariants.value = plan.variants
    u.uVariantLooks.value = plan.looks
    u.uSoaks.value = plan.soaks
    u.uLaid.value = plan.laid
    u.uMudSlot.value = mud
    u.uCrustSlot.value = crust
  }

  dispose(): void {
    this.token++
    this.color?.dispose()
    this.normal?.dispose()
    this.blank.dispose()
    this.color = null
    this.normal = null
    this.last = null
    this.uniforms.terrain.uDetailAtlas.value = null
    this.uniforms.terrain.uDetailNormals.value = null
  }
}

function layered(data: Uint8Array<ArrayBuffer>, size: number, layers: number, anisotropy: number): DataArrayTexture {
  const tex = new DataArrayTexture(data, size, size, layers)
  tex.format = RGBAFormat
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.magFilter = LinearFilter
  tex.minFilter = LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = anisotropy
  tex.needsUpdate = true
  return tex
}
