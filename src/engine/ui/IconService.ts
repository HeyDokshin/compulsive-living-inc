import type { Registry } from '../registry/Registry'
import type { ItemDef } from '../items/defs'
import type { BlockDef, ModelSpec } from '../types'
import type { ModelLibrary } from '../models/ModelLibrary'
import type { BlockAtlas } from '../render/BlockAtlas'
import { faceTextures } from '../render/BlockAtlas'
import { TILE } from '../render/textures'
import { paintBlockIcon, paintDotIcon, paintSpriteIcon, paintVoxelIcon, prefersSprite } from './icons'

/** Item icons (data URLs), drawn once from the item's voxel model or block and cached. */
export class IconService {
  private cache = new Map<string, Promise<string>>()
  /** Draws a model as the game shows it (set by the game once there is a renderer); null: paint voxels instead. */
  render: ((modelId: string, palette: Record<string, string> | undefined, style: 'iso' | 'sprite', px?: number) => Promise<string | null>) | null = null

  /** Draws somebody's head and shoulders (set by the game as above); null: nobody to draw. */
  person: ((model: ModelSpec, px: number) => Promise<string | null>) | null = null

  constructor(
    private items: Registry<ItemDef>,
    private blocks: Registry<BlockDef>,
    private library: ModelLibrary,
    private atlas: BlockAtlas,
  ) {}

  clear(): void {
    this.cache.clear()
  }

  /** `px`: a larger picture than a cell's (a thing being looked at). */
  item(id: string, px?: number): Promise<string> {
    return this.kept(px ? `${id}@${px}` : id, () => this.draw(id, px))
  }

  /** Somebody's portrait, as `model` has them dressed. Empty if there is none. */
  portrait(model: ModelSpec, px = 128): Promise<string> {
    const { ref, skin, parts, palette, face } = model
    return this.kept(`portrait@${px} ${JSON.stringify([ref, skin, parts, palette, face])}`, async () => (await this.person?.(model, px)) ?? '')
  }

  private kept(key: string, draw: () => Promise<string>): Promise<string> {
    let p = this.cache.get(key)
    if (!p) {
      p = draw().catch((e) => {
        if (this.cache.get(key) === p) this.cache.delete(key)
        throw e
      })
      this.cache.set(key, p)
    }
    return p
  }

  private async draw(id: string, px?: number): Promise<string> {
    const def = this.items.get(id)
    if (!def) return paintDotIcon('#ff00ff')
    if (def.model) {
      const m = await this.library.getModel(def.model, def.palette)
      if (m) {
        // (looked at closely a thing stands as it does in the world, unless it is a tool that lies across its picture)
        const style = def.icon?.style ?? (!px && prefersSprite(m.model) ? 'sprite' : 'iso')
        const drawn = this.render ? await this.render(def.model, def.palette, style, px).catch(() => null) : null
        if (drawn) return drawn
        return style === 'sprite' ? paintSpriteIcon(m.model, m.colors) : paintVoxelIcon(m.model, m.colors)
      }
    }
    if (def.icon?.block) {
      const block = this.blocks.get(def.icon.block)
      if (block) {
        const faces = faceTextures(block)
        const plan = this.atlas.plan
        const rect = (tex: string): [number, number, number, number] => {
          const i = Math.max(0, plan.tiles.indexOf(tex))
          return [(i % plan.cols) * TILE, Math.floor(i / plan.cols) * TILE, TILE, TILE]
        }
        return paintBlockIcon(this.atlas.canvas, rect(faces[2]!), rect(faces[4]!))
      }
    }
    return paintDotIcon(def.icon?.color ?? '#cccccc')
  }
}
