import { t } from '../i18n/i18n'
import type { Registry, RegistryEntry } from '../registry/Registry'
import type { Hooks } from '../events/Hooks'
import type { EventBus } from '../events/EventBus'
import type { BlockDef, Entity, GameEvents, GameHooks } from '../types'
import type { ItemDef } from '../items/defs'

/** Which of the things to do there: the main one, the lesser one, or what holding the action button begins. */
export type InteractionButton = 'primary' | 'secondary' | 'hold'

/** Everything an interaction can look at: who acts, with what, on which cell. */
export interface InteractionContext {
  actor: Entity
  /** Item id held by the actor (null = empty hands). */
  held: string | null
  /** Target cell; `y` is the top block of the column (or the block in front for walls). */
  x: number
  y: number
  z: number
  /** Block at (x, y, z) — 'air' if none. */
  block: string
  /** Entities standing in the target cell. */
  entities: Entity[]
  /** The entity that matched `entity` in the definition, if any. */
  target?: Entity
  /** Default primary. */
  button?: InteractionButton
  /** How it was asked for: a click walks there first and skips `idle` rules; a key (default) does anything. */
  via?: 'click' | 'key'
}

/**
 * One cell of the interaction matrix: "with this tool, on this target → do this".
 * Matching: `tool` (item id / #tag / null = empty hands / omitted = anything) ×
 * `block` (id / #tag) × `entity` (component name the target entity must have) × `when`.
 * Highest `priority` wins.
 */
export interface InteractionDef extends RegistryEntry {
  /** Shown in the hint: "Копать", "Подобрать" (a text or its key, translated when shown). May depend on the context: then a function; a line it makes of parts it translates part by part. */
  label: string | ((ctx: InteractionContext) => string)
  priority?: number
  /**
   * Nothing really happens (an empty swing, "no fish here"): a click only walks there, the key still
   * plays it — so clicking around with a tool in hand is walking, not waving it at every cell.
   */
  idle?: boolean
  /** Done from where one stands, whatever cell is pointed at (reeling a line in): a click doesn't walk there. */
  inPlace?: boolean
  /** A click does it from this far (cells; default 1 — right next to it): a line is cast over the water. */
  reach?: number
  /** A click does it only when one is there already (on the cell or by it); from further off it just walks up. */
  near?: boolean
  /**
   * 'secondary' = the lesser thing to do with what's there (rotate, put away): where there is a main one too, one chooses. 'hold' = begun by holding the
   * action button there (`ctx.via`: the key or the pointer) instead of tapping it; whoever does it goes on until the button is let go.
   * Default 'primary'.
   */
  button?: InteractionButton
  tool?: string | null
  block?: string
  entity?: string
  when?(ctx: InteractionContext): boolean
  /** Do it. Return false if nothing happened (the actor won't play the use animation). */
  run(ctx: InteractionContext): void | boolean
  /** Animation hint for the actor: 'pickup', 'none', a tool's move… Default: the held item's `held.anim`, or 'swing'. */
  anim?: 'swing' | 'chop' | 'dig' | 'water' | 'pickup' | 'none'
  /** Sound played at the target when it happens (`sounds` registry). */
  sound?: string
  /** Particle burst at the target (`particles` registry); `particleColor: 'block'` tints it like the target block. */
  particles?: string
  particleColor?: 'block'
}

export class Interactions {
  /** Definitions by priority (highest first), rebuilt when the registry changes. */
  private sorted: InteractionDef[] | null = null

  constructor(
    private defs: Registry<InteractionDef>,
    private items: Registry<ItemDef>,
    private blocks: Registry<BlockDef>,
    private hooks: Hooks<GameHooks>,
    private events: EventBus<GameEvents>,
  ) {
    defs.onChange(() => (this.sorted = null))
  }

  /** The interaction that would happen (for hints), or null. Runs every frame for the cursor. */
  find(ctx: InteractionContext): InteractionDef | null {
    const candidates = (this.sorted ??= this.defs.all().sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)))
    let found: InteractionDef | null = null
    const button = ctx.button ?? 'primary'
    for (const def of candidates) {
      if ((def.button ?? 'primary') !== button) continue
      if (def.idle && ctx.via === 'click') continue
      if (!this.matchTool(def.tool, ctx.held)) continue
      if (def.block && !this.matchBlock(def.block, ctx.block)) continue
      let target: Entity | undefined
      if (def.entity) {
        target = ctx.entities.find((e) => (e as Record<string, unknown>)[def.entity!] !== undefined)
        if (!target) continue
      }
      const c = target ? { ...ctx, target } : ctx
      try {
        if (def.when && !def.when(c)) continue
      } catch (e) {
        console.error(`[interactions] when() of "${def.id}" failed`, e)
        continue
      }
      found = def
      if (target) ctx.target = target
      break
    }
    return this.hooks.run('interaction:resolve', found, ctx)
  }

  /** All there is to do there with the one action button: the main thing, the lesser one, both (one chooses) or nothing. */
  options(ctx: InteractionContext): InteractionDef[] {
    const mainCtx = { ...ctx, button: 'primary' as const }
    const lesserCtx = { ...ctx, button: 'secondary' as const }
    const main = this.find(mainCtx)
    const lesser = this.find(lesserCtx)
    if (!ctx.target) ctx.target = mainCtx.target ?? lesserCtx.target
    if (!lesser) return main ? [main] : []
    return main && !main.idle ? [main, lesser] : [lesser]
  }

  label(def: InteractionDef, ctx: InteractionContext): string {
    return t(this.labelText(def, ctx))
  }

  private labelText(def: InteractionDef, ctx: InteractionContext): string {
    if (typeof def.label !== 'function') return def.label
    if (!ctx.target && def.entity) {
      const target = ctx.entities.find((e) => (e as Record<string, unknown>)[def.entity!] !== undefined)
      if (target) return def.label({ ...ctx, target })
    }
    return def.label(ctx)
  }

  /** Find and run. Returns the interaction that ran (and did something), or null. */
  perform(ctx: InteractionContext): InteractionDef | null {
    const def = this.find(ctx)
    if (!def) return null
    let ok: void | boolean
    try {
      ok = def.run(ctx)
    } catch (e) {
      console.error(`[interactions] "${def.id}" failed`, e)
      return null
    }
    if (ok === false) return null
    this.events.emit('interaction:performed', { id: def.id, ctx })
    return def
  }

  private matchTool(tool: string | null | undefined, held: string | null): boolean {
    if (tool === undefined) return true
    if (tool === null) return held === null
    if (held === null) return false
    return tool.startsWith('#') ? this.items.isTagged(held, tool) : held === tool
  }

  private matchBlock(ref: string, block: string): boolean {
    return ref.startsWith('#') ? this.blocks.isTagged(block, ref) : ref === block
  }
}
