import type { Registry } from '../registry/Registry'
import type { PortraitOptions } from '../render/Portraits'
import type { ItemDef } from '../items/defs'
import type { Finish } from '../items/finish'
import type { BlockDef, ModelSpec } from '../types'
import type { ModelLibrary } from '../models/ModelLibrary'
import type { BlockAtlas } from '../render/BlockAtlas'
import { faceTextures } from '../render/BlockAtlas'
import type { IconStyle } from '../render/IconRenderer'
import type { ItemView } from '../render/ItemView'
import { TILE } from '../render/textures'
import { paintBlockIcon, paintDotIcon, paintSpriteIcon, paintVoxelIcon, prefersSprite } from './icons'

/** Item icons (data URLs), drawn once from the item's voxel model or block and cached. */
export class IconService {
  private cache = new Map<string, Promise<string>>()
  /** Draws a model as the game shows it (set by the game once there is a renderer); null: paint voxels instead. */
  render: ((modelId: string, palette: Record<string, string> | undefined, style: IconStyle, px?: number, finish?: Finish) => Promise<string | null>) | null =
    null

  /** A model to be turned about by hand (set with `render`). */
  view: ((modelId: string, palette: Record<string, string> | undefined, finish?: Finish) => Promise<ItemView | null>) | null = null

  /** Draws a character (set with `render`). */
  figure: ((spec: ModelSpec, opts?: PortraitOptions) => Promise<string>) | null = null

  constructor(
    private items: Registry<ItemDef>,
    private blocks: Registry<BlockDef>,
    private library: ModelLibrary,
    private atlas: BlockAtlas,
  ) {}

  clear(): void {
    this.cache.clear()
  }

  /** A portrait of a character; '' where nothing is drawn. */
  portrait(spec: ModelSpec, opts?: PortraitOptions): Promise<string> {
    return this.figure?.(spec, opts) ?? Promise.resolve('')
  }

  /** `px`: a larger picture than a cell's (a thing being looked at). `finish`: the thing made in it. */
  item(id: string, px?: number, finish?: Finish): Promise<string> {
    return this.kept((px ? `${id}@${px}` : id) + (finish ? JSON.stringify(finish) : ''), () => this.draw(id, px, finish))
  }

  /** A model by itself, `px` wide: what stands on the island and is no thing one carries (a fountain, a pier; a house from the 'front'). */
  model(ref: string, px: number, from: 'iso' | 'front' = 'iso'): Promise<string> {
    return this.kept(`model:${ref}@${px}${from}`, async () => (await this.render?.(ref, undefined, from, px)) ?? paintDotIcon('#cccccc'))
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

  /** The item to be turned about; null: it has no model (a block, a dot), there is only its picture. */
  async itemView(id: string, finish?: Finish): Promise<ItemView | null> {
    const def = this.items.get(id)
    return (def?.model && this.view?.(def.model, def.palette, finish)) || null
  }

  private async draw(id: string, px?: number, finish?: Finish): Promise<string> {
    const def = this.items.get(id)
    if (!def) return paintDotIcon('#ff00ff')
    if (def.model) {
      const m = await this.library.getModel(def.model, def.palette)
      if (m) {
        // (looked at closely a thing stands as it does in the world, unless it is a tool that lies across its picture)
        const style = def.icon?.style ?? (!px && prefersSprite(m.model) ? 'sprite' : 'iso')
        const drawn = this.render ? await this.render(def.model, def.palette, style, px, finish).catch(() => null) : null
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
