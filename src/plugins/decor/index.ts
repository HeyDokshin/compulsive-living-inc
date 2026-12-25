/**
 * Decor: things you put anywhere on the island — benches, fences, lamps, a bonfire… Pieces and their
 * color variants are data (content/decor/decor.pieces.json5); every variant is an item
 * `decor:<piece>_<variant>`. Hold one and press the action key on free ground to place it (it faces
 * you); the action on it asks: take it back or turn it. Lamps and bonfires glow
 * after dark. A plugin can keep a piece from being taken (a chest with things in it) via the
 * `decor:canTake` hook.
 * Other plugins find pieces through the `decor:pieces` service (crafting repaints them).
 */
import { type Finish, registerStrings, definePlugin, phrase, t as tr, z, type Entity, type InteractionContext, type PluginApi, type RegistryEntry } from '@sdk'
import { DECOR_SAVED, DecorComponent } from './component'
import { choiceRows, expandVariants, pieceName, type ChoiceRow, type FinishDef, type PartDef } from './finishes'
import { HALF, ONE, cellsOf, holds, inCell, middles, overlap, rectAt, turnedSize, type Rect, type Size } from './footprint'
import { MovesSchema, MovingConfig, setupMoving, type Moves } from './moving'
import { SettleConfig, setupSettle } from './settle'
import { fits, topmost, type Layer, type Placed } from './layers'
import { inRooms } from '@shared/roomList'
import { makeHalo, type Halo } from '@shared/halo'
import { nightfall } from '@shared/nightfall'
import './strings'

registerStrings('en', {
  Поставить: 'Place',
  Забрать: 'Take',
  Повернуть: 'Rotate',
  'Сначала заберите то, что стоит сверху.': 'Take the item on top first.',
  'Здесь не развернуть: мало места.': 'Not enough space to turn it here.',
})

export type { ChoiceRow, FinishDef, PartDef }

export interface Variant {
  id: string
  name: string
  palette: Record<string, string>
  /** What each part is made of: zone → finish (short name), e.g. { a: 'walnut', b: 'navy' }. */
  choice?: Record<string, string>
  /** A combination of finishes the content doesn't list: made to order, not among what shops and letters bring. */
  combo?: boolean
}

export interface PieceDef extends RegistryEntry {
  name: string
  description?: string
  model: string
  price: number
  stack: number
  blocker: boolean
  round?: number
  /** floor (furniture) · rug · top (on a table) · wall (hangs on a wall, indoors). */
  layer: Layer
  /** Tables: height of the top other pieces stand on (blocks). */
  surface: number
  /** Only inside rooms (wall pieces). */
  indoor: boolean
  /** Light enough to push and pull along the ground. */
  push?: boolean
  /** Floor it takes, blocks across × along (a cell by default). */
  size?: [number, number]
  /** One of a kind (a neighbour's keepsake): tagged #decor:unique — not sold, not in letters, never in a rare pattern. */
  unique: boolean
  /** Given by someone (a neighbour's photo): as `unique`, but pieces that got a rare pattern before stay what they are. */
  given?: boolean
  /** `shade`: the light comes through its main part and takes its colour. */
  glow?: { color: string; size: number; x: number; y: number; z: number; flicker: boolean; shade?: boolean }
  /** A sound it makes over and over (a clock ticks, a fire crackles): every `every` s, ± `jitter`. */
  sound?: { id: string; every: number; jitter: number }
  /** Parts of its model that move by themselves (moving.ts). */
  moves?: Moves
  /** Painted part by part: every combination of finishes is a variant. */
  parts?: PartDef[]
  variants: Variant[]
}

/** A rare pattern a piece may come with (content/decor/decor.patterns.json5). */
export interface PatternDef extends RegistryEntry {
  /** Said after the piece's name: «Скамейка (мятная) в звёздочку». */
  name: string
  /** Motif material (light = motif). */
  material: string
  color: string
  /** How often, among the patterns. */
  weight: number
}

export interface DecorPieces {
  get(pieceId: string): PieceDef | undefined
  all(): PieceDef[]
  itemId(pieceId: string, variantId: string, patternId?: string): string
  /** What can be chosen about a variant: the finish of each part, or its colour. */
  choices(pieceId: string, variantId: string): ChoiceRow[]
  /** Which piece, variant (and rare pattern) an item is (null for other items). */
  of(itemId: string): { piece: PieceDef; variant: Variant; pattern?: PatternDef } | null
  /** Ground height if a piece can stand on this cell (free, solid ground), else null. */
  freeCell(x: number, z: number): number | null
  /**
   * Put a piece in a cell (no item needed: starting furniture, a neighbour's room) by its own
   * rules: on the floor, a rug under things, a teapot on a table, a picture on the wall in front
   * (`floorY`: the floor it hangs above). No room restrictions; `patternId` makes it a rare one.
   * Null if it doesn't fit there.
   */
  place(pieceId: string, variantId: string, x: number, z: number, rotY?: number, patternId?: string, floorY?: number): Entity | null
  /** The piece in a cell one can push along the ground (`push` in its data, yours, on the floor), or null. */
  pushable(x: number, z: number): Entity | null
  /** The floor a placed piece takes (blocks). */
  rect(piece: Entity): Rect
  /**
   * Move a pushable piece's middle to (x, z), on the half cell or not, with what stands on it: all that moved. Null:
   * no room there (`by`, who moves it, is in nobody's way), or the floor is higher or lower. It is there at once
   * (saves, paths); showing the way is up to whoever moves it.
   */
  shift(piece: Entity, x: number, z: number, by?: Entity): Entity[] | null
  /** Put a placed piece back into the actor's pockets (false: pockets full or not allowed). */
  take(actor: Entity, piece: Entity): boolean
}

declare module '@sdk' {
  interface Components {
    decor?: { finish?: Finish; piece: string; variant: string; pattern?: string }
  }
  interface Registries {
    'decor:pieces': PieceDef
    'decor:patterns': PatternDef
    'decor:finishes': FinishDef
  }
  interface Services {
    'decor:pieces': DecorPieces
  }
  interface GameHooks {
    /** May this placed piece be taken back? (e.g. not a chest with things in it) */
    'decor:canTake': { value: boolean; ctx: { entity: Entity; actor: Entity } }
    /**
     * Does this piece belong to the island rather than the player (the trail's benches)? Then it stays as
     * it is — nothing offers to take, turn or push it — and doesn't count as the player's furnishing.
     */
    'decor:fixed': { value: boolean; ctx: { entity: Entity } }
    /** May this placed piece be pushed about? */
    'decor:canPush': { value: boolean; ctx: { entity: Entity } }
  }
}

const PieceSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  name: z.string(),
  description: z.string().optional(),
  model: z.string(),
  price: z.number().int().min(0).default(100),
  stack: z.number().int().min(1).default(1),
  blocker: z.boolean().default(true),
  /** Something round on its spot (a post, a pot): one walks past its sides, this far from its middle. */
  round: z.number().min(0.05).max(0.49).optional(),
  layer: z.enum(['floor', 'rug', 'top', 'wall']).default('floor'),
  surface: z.number().min(0).max(2).default(0),
  indoor: z.boolean().default(false),
  push: z.boolean().default(false),
  size: z.tuple([z.number().min(0.2).max(4), z.number().min(0.2).max(4)]).optional(),
  unique: z.boolean().default(false),
  given: z.boolean().default(false),
  glow: z
    .object({
      color: z.string(),
      size: z.number().default(2),
      x: z.number().default(0),
      y: z.number().default(1),
      z: z.number().default(0),
      flicker: z.boolean().default(false),
      shade: z.boolean().default(false),
    })
    .optional(),
  sound: z.object({ id: z.string(), every: z.number().min(0.1).default(1), jitter: z.number().min(0).default(0) }).optional(),
  moves: MovesSchema.optional(),
  parts: z
    .array(z.object({ zone: z.enum(['a', 'b', 'c']), kind: z.enum(['wood', 'cloth', 'metal']), label: z.string(), main: z.boolean().default(false) }))
    .min(1)
    .optional(),
  variants: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().default(''),
        palette: z.record(z.string(), z.string()).default({}),
        choice: z.record(z.string(), z.string()).optional(),
      }),
    )
    .min(1),
})

const FinishSchema = z.object({
  id: z.string(),
  kind: z.enum(['wood', 'cloth', 'metal']),
  name: z.string(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  own: z.boolean().default(false),
  order: z.number().default(0),
})

export const Config = z.object({
  /** Set down, a piece lands and gives a little; turned, it hops round. */
  settle: SettleConfig,
  moving: MovingConfig,
  /** Brightness of lamp and bonfire light at night. */
  glow: z.number().min(0).max(2).default(1).meta({ step: 0.05 }),
  /** Ground blocks things can stand on (tags). */
  groundTags: z.array(z.string()).default(['#core:ground', '#house:floors']),
  /** Rooms where pieces may be placed, by id or `prefix*` (others, like the museum hall, are not yours to furnish). */
  rooms: z.array(z.string()).default(['house:*']),
  /** Lamps and fires glow at least this much inside rooms, day or night. */
  indoorGlow: z.number().min(0).max(1).default(0.55).meta({ label: 'indoor glow', step: 0.05 }),
  /** Lamps in rooms: how bright the pool of light on the floor and the walls is, and how far it reaches (× glow size). */
  lampPool: z.number().min(0).max(1.5).default(0.5).meta({ label: 'lamp pool', step: 0.05 }),
  lampReach: z.number().min(0.5).max(3).default(1.4).meta({ label: 'lamp reach', step: 0.05 }),
  /** …or, where the quality level gives lamps real light (`api.render.lights.max`), how bright it is and how far it reaches (× glow size). */
  lampLight: z.number().min(0).max(8).default(1.1).meta({ label: 'lamp light', step: 0.05 }),
  lampLightReach: z.number().min(0.5).max(6).default(2.5).meta({ label: 'lamp light reach', step: 0.05 }),
  /** The halo sits this far (blocks) towards the camera, so the shade it shines from glows instead of hiding it. */
  haloForward: z.number().min(0).max(2).default(0.55).meta({ label: 'halo forward', step: 0.05 }),
  /** How much a coloured lampshade colours its light. */
  shadeTint: z.number().min(0).max(1).default(0.8).meta({ label: 'shade tint', step: 0.05 }),
  /** Wall pieces hang this high above the floor (blocks). */
  /** Furniture isn't put on anyone: their half width (blocks). */
  personRadius: z.number().min(0).max(0.5).default(0.28).meta({ label: 'person radius', step: 0.01 }),
  wallHeight: z.number().min(0).max(4).default(1.1).meta({ label: 'wall height', step: 0.05 }),
  /** Chance that a piece one gets (bought, made, given) comes with a rare pattern. */
  rareChance: z.number().min(0).max(1).default(0.06).meta({ label: 'rare chance', step: 0.01 }),
  /** Rare pieces are worth this many times more. */
  rarePrice: z.number().min(1).max(20).default(3).meta({ label: 'rare price ×', step: 0.5 }),
})

export const variantItemId = (pieceId: string, variantId: string) => `${pieceId}_${variantId}`
/** A rare piece's item: the variant's item and the pattern, e.g. decor:bench_mint_rare_stars. */
export const rareItemId = (pieceId: string, variantId: string, patternId: string) => `${variantItemId(pieceId, variantId)}_rare_${patternId.split(':').pop()}`

const PatternSchema = z.object({
  id: z.string(),
  name: z.string(),
  material: z.string(),
  color: z.string().default('#ffd76a'),
  weight: z.number().min(0).default(1),
})

/** The light round a lamp or a fire: the glass shines by itself, so there is no point of light in it. */
const HALO = { core: 0, point: 0.2, soft: 0.9, fall: 2.1 }
/** Furniture reaches at most this far from its middle (blocks), the cell's half included. */
const REACH = 2.5
/** A piece that has grown looks for room this many half cells round. */
const GROW = 8
/** Turning a long piece: where it is, or half a cell to a side. */
const TURNS = [
  [0, 0],
  [HALF, 0],
  [-HALF, 0],
  [0, HALF],
  [0, -HALF],
  [HALF, HALF],
  [-HALF, HALF],
  [HALF, -HALF],
  [-HALF, -HALF],
] as const
interface Spot {
  x: number
  y: number
  z: number
}

export default definePlugin({
  id: 'decor',
  version: '0.1.0',
  description: 'Поделки: скамейки, заборы, фонари, костёр — ставить где угодно, разные цвета',
  dependsOn: ['items'],

  setup(api) {
    const cfg = api.config.define(Config)
    const pieces = api.createRegistry<PieceDef>('decor:pieces', PieceSchema)
    const patterns = api.createRegistry<PatternDef>('decor:patterns', PatternSchema)
    const byItem = new Map<string, { piece: PieceDef; variant: Variant; pattern?: PatternDef }>()
    api.components.define('decor', DecorComponent, DECOR_SAVED)

    const finishes = api.createRegistry<FinishDef>('decor:finishes', FinishSchema)

    // Pieces with all their combinations, worked out once each.
    let full = new WeakMap<PieceDef, PieceDef>()
    const complete = (p: PieceDef): PieceDef => {
      if (!p.parts) return p
      let f = full.get(p)
      if (!f) full.set(p, (f = { ...p, name: phrase(() => pieceName(p)), variants: expandVariants(p, finishes.all()) }))
      return f
    }
    const pieceOf = (id: string): PieceDef | undefined => {
      const p = pieces.get(id)
      return p && complete(p)
    }

    // Items: one per piece × variant, and its rare versions: the same with a pattern over it (hidden from shops; found by luck).
    const registerPiece = (piece: PieceDef) => {
      const items = api.registry('items')
      const rare = piece.unique ? [] : patterns.all()
      const about = phrase(() => `${tr(piece.description ?? '')} ${tr('Редкая: такой узор попадается нечасто.')}`.trim())
      for (const v of piece.variants) {
        const name = v.name && piece.variants.length > 1 ? phrase(() => `${tr(piece.name)} (${tr(v.name)})`) : piece.name
        const id = variantItemId(piece.id, v.id)
        byItem.set(id, { piece, variant: v })
        const item = {
          stack: piece.stack,
          model: piece.model,
          palette: v.palette,
          held: { tilt: 0, scale: 0.7 },
          ground: { lie: false, parcel: true },
        }
        if (!items.has(id))
          items.register({
            ...item,
            id,
            name,
            description: piece.description,
            price: piece.price,
            // the piece's own id is a tag of its plain finishes: `#decor:stool` is a stool of any colour
            tags: ['decor:pieces', ...(piece.unique || piece.given ? ['decor:unique'] : []), ...(v.combo ? ['decor:combo'] : []), piece.id],
          })
        for (const pat of rare) {
          const rareId = rareItemId(piece.id, v.id, pat.id)
          byItem.set(rareId, { piece, variant: v, pattern: pat })
          if (items.has(rareId)) continue
          items.register({
            ...item,
            id: rareId,
            name: phrase(() => `✦ ${tr(name)} ${tr(pat.name)}`),
            description: about,
            price: Math.round(piece.price * cfg.rarePrice),
            tags: ['decor:pieces', piece.given ? 'decor:unique' : v.combo ? 'decor:combo_rare' : 'decor:rare'],
          })
        }
      }
    }
    const registerItems = () => {
      byItem.clear()
      full = new WeakMap()
      for (const piece of pieces.all()) registerPiece(complete(piece))
    }
    api.events.on('content:loaded', registerItems)
    // one by one as they come and go (there are thousands of items); other plugins add pieces too (villagers' photos)
    const forget = (id: string) => byItem.forEach((what, item) => void (what.piece.id === id && byItem.delete(item)))
    pieces.onChange(({ id, kind }) => {
      const piece = kind === 'register' ? pieceOf(id) : undefined
      if (piece) registerPiece(piece)
      else if (kind === 'unregister') forget(id)
      else if (kind !== 'tag') registerItems()
    })
    patterns.onChange(registerItems)
    finishes.onChange(registerItems)

    // Luck: a piece one gets (bought, made, given) may come with a rare pattern.
    const roll = (): PatternDef | null => {
      const all = patterns.all()
      const total = all.reduce((n, p) => n + p.weight, 0)
      if (!total || api.random() >= cfg.rareChance) return null
      let r = api.random() * total
      for (const p of all) if ((r -= p.weight) <= 0) return p
      return all[all.length - 1] ?? null
    }
    api.hooks.tap('items:fresh', (id) => {
      const what = byItem.get(id)
      if (!what || what.pattern || what.piece.unique || what.piece.given) return id
      const pat = roll()
      if (!pat) return id
      const rare = rareItemId(what.piece.id, what.variant.id, pat.id)
      api.audio.play('ui:open')
      api.ui.notify(tr('Редкая находка: {name}!', { name: tr(api.registry('items').get(rare)?.name ?? rare) }), { icon: '✨' })
      return rare
    })
    registerItems()

    const look = (e: Entity) => {
      const d = e.decor!
      const piece = pieceOf(d.piece)
      const v = piece?.variants.find((x) => x.id === d.variant) ?? piece?.variants[0]
      if (!piece || !v) return
      const pat = d.pattern ? patterns.get(d.pattern) : undefined
      api.render.views.setModel(e, {
        shape: 'voxel',
        ref: piece.model,
        finish: d.finish,
        palette: v.palette,
        size: [1, 1, 1],
        color: '#ccc',
        anchor: 'bottom',
        instanced: true,
        ...(pat ? { pattern: { material: pat.material, color: pat.color, tile: 5 } } : {}),
      })
      e.name = api.registry('items').get(pat ? rareItemId(piece.id, v.id, pat.id) : variantItemId(piece.id, v.id))?.name ?? piece.name
    }

    const settle = setupSettle(api, cfg.settle, (id) => byItem.get(id)?.piece.model)

    // --- placing and taking back -------------------------------------------------------------
    const blocks = api.registry('blocks')
    const inventory = () => api.services.get('items:inventory')
    const decorQuery = api.entities.query('decor', 'transform')
    const layerOf = (e: Entity): Layer => pieces.get(e.decor!.piece)?.layer ?? 'floor'
    const sizeOf = (e: Entity): Size => pieces.get(e.decor!.piece)?.size ?? ONE
    const rect = (e: Entity): Rect => rectAt(e.transform!.x, e.transform!.z, sizeOf(e), e.transform!.rotY)
    /** Decor pieces in a cell (furniture may reach into several), as layer records. */
    const placedAt = (x: number, z: number): Array<Placed<Entity>> => {
      const out: Array<Placed<Entity>> = []
      for (const e of decorQuery) {
        if (Math.abs(e.transform.x - x - 0.5) > REACH || Math.abs(e.transform.z - z - 0.5) > REACH) continue
        const layer = layerOf(e)
        const here = layer === 'floor' || layer === 'top' ? inCell(rect(e), x, z) : Math.floor(e.transform.x) === x && Math.floor(e.transform.z) === z
        if (here) out.push({ layer, surface: pieces.get(e.decor.piece)?.surface ?? 0, y: e.transform.y, ref: e })
      }
      return out
    }
    /** What stands on a table. */
    const topOf = (e: Entity): Entity | undefined => {
      const t = e.transform!
      return placedAt(Math.floor(t.x), Math.floor(t.z)).find(
        (p) => p.layer === 'top' && Math.hypot(p.ref.transform!.x - t.x, p.ref.transform!.z - t.z) < HALF / 2,
      )?.ref
    }
    const ground = (x: number, z: number): number | null => {
      const y = api.world.surfaceY(x, z)
      if (y <= 0 || !cfg.groundTags.some((t) => blocks.isTagged(api.world.getBlock(x, y - 1, z), t))) return null
      if (api.world.getBlock(x, y, z) !== api.world.AIR || api.world.getBlock(x, y + 1, z) !== api.world.AIR) return null
      return y
    }
    /** Ground height of a cell free for furniture (rugs don't count), or null. */
    const freeCell = (x: number, z: number): number | null => {
      const y = ground(x, z)
      if (
        y === null ||
        api.world.blockerAt(x, z) ||
        api.hooks.run('movement:blocked', false, { x, y, z }) ||
        api.hooks.run('place:blocked', false, { x, y, z })
      )
        return null
      for (const e of api.entities.query('transform')) {
        if (Math.floor(e.transform.x) !== x || Math.floor(e.transform.z) !== z) continue
        if (!e.decor || layerOf(e) !== 'rug') return null
      }
      return y
    }
    /**
     * Is there room for floor furniture with its middle at (x, z) on the floor at height `y`, `self` (where it is
     * now) and `by` (who moves it) aside? Other furniture may share a cell with it as long as the two don't touch.
     */
    const roomFor = (size: Size, x: number, z: number, rotY: number, y: number, self?: Entity, by?: Entity, crowd = true): boolean => {
      const r = rectAt(x, z, size, rotY)
      const place = api.interiors.roomAt(x, z)
      for (const c of cellsOf(r)) {
        const g = ground(c.x, c.z)
        if (g === null || Math.abs(g - y) > 0.1 || api.interiors.roomAt(c.x + 0.5, c.z + 0.5) !== place) return false
        const at = { x: c.x, y: g, z: c.z }
        if (api.hooks.run('place:blocked', false, at)) return false
        const b = api.world.blockerAt(c.x, c.z)
        if (b ? !b.decor : api.hooks.run('movement:blocked', false, at)) return false
      }
      for (const e of api.entities.query('transform')) {
        if (e === self || e === by || Math.abs(e.transform.x - x) > REACH * 2 || Math.abs(e.transform.z - z) > REACH * 2) continue
        if (e.decor) {
          if (layerOf(e) === 'floor' && overlap(r, rect(e))) return false
        } else if (crowd || !e.biped)
          if (Math.abs(e.transform.y - y) < 2 && holds(r, e.transform.x, e.transform.z, e.biped ? cfg.personRadius : 0)) return false
      }
      return true
    }
    /** Where a piece would go in a cell (its middle, base height), or null. `actorY` = the floor the actor stands on. */
    const spotFor = (piece: PieceDef, x: number, z: number, actorY: number, anywhere = false, rotY = 0, wx = 1, wz = 1): Spot | null => {
      const middle = (y: number | null): Spot | null => (y === null ? null : { x: x + 0.5, y, z: z + 0.5 })
      const room = api.interiors.current
      if (!anywhere && (room ? !inRooms(cfg.rooms, room) : piece.indoor)) return null
      const here = placedAt(x, z)
      const rule = fits(piece.layer, here)
      if (!rule.ok) return null
      switch (piece.layer) {
        case 'floor': {
          const y = freeCell(x, z)
          if (y === null || !piece.size) return middle(y)
          const at = middles(x, z, piece.size, rotY, wx, wz).find((m) => roomFor(piece.size!, m.x, m.z, rotY, y))
          return at ? { x: at.x, y, z: at.z } : null
        }
        case 'rug': {
          // under furniture is fine; not under a tree or a rock
          const y = ground(x, z)
          const b = api.world.blockerAt(x, z)
          return middle(!b || !!b.decor ? y : null)
        }
        case 'top': {
          const t = rule.on?.ref.transform
          return t ? { x: t.x, y: rule.on!.y + rule.on!.surface, z: t.z } : null
        }
        case 'wall': {
          // a wall in front: solid where a picture would hang
          const y = Math.round(actorY)
          return middle(api.world.isSolid(x, y, z) && api.world.isSolid(x, y + 1, z) ? y + cfg.wallHeight : null)
        }
      }
    }
    const blockerOf = (piece: PieceDef, rotY: number): Entity['blocker'] => {
      const [w, d] = turnedSize(piece.size ?? ONE, rotY)
      return { w, d, h: 2, loose: true, ...(piece.round ? { round: piece.round } : {}) }
    }
    const spawnPiece = (piece: PieceDef, variant: Variant, at: Spot, rotY: number, pattern?: PatternDef, finish?: Finish) => {
      const e = api.entities.spawn({
        transform: { ...at, rotY },
        decor: { finish, piece: piece.id, variant: variant.id, ...(pattern ? { pattern: pattern.id } : {}) },
        ...(piece.layer === 'floor' ? { blobShadow: { radius: 0.42 * Math.max(...(piece.size ?? ONE)), opacity: 0.18 } } : {}),
        // wall pieces are found through the blocker index (the wall is the cell's top, not them)
        ...(piece.layer === 'wall' ? { blocker: { w: 1, d: 1, h: 1 } } : piece.blocker && piece.layer === 'floor' ? { blocker: blockerOf(piece, rotY) } : {}),
      })
      look(e)
      return e
    }
    const fixed = (e: Entity) => api.hooks.run('decor:fixed', false, { entity: e })
    const take = (actor: Entity, e: Entity) => {
      if (!e.decor || fixed(e) || !api.hooks.run('decor:canTake', true, { entity: e, actor })) return false
      // a table with something on it: take that first
      if (layerOf(e) === 'floor' && topOf(e)) {
        api.ui.toast(tr('Сначала заберите то, что стоит сверху.'))
        return false
      }
      const id = e.decor.pattern ? rareItemId(e.decor.piece, e.decor.variant, e.decor.pattern) : variantItemId(e.decor.piece, e.decor.variant)
      if (inventory().add(actor, id, 1, { quiet: true, finish: e.decor.finish }) > 0) {
        api.ui.toast(tr('Карманы полны'))
        return false
      }
      const name = api.registry('items').get(id)?.name ?? id
      void api.ui.itemIcon(id).then((icon) => api.ui.toast(tr(name), { icon }))
      inventory().lift(actor, id, e.transform!, e.decor.finish)
      api.entities.despawn(e)
      return true
    }
    api.services.provide('decor:pieces', {
      take,
      get: pieceOf,
      all: () => pieces.all().map(complete),
      itemId: (piece, variant, pattern) => (pattern ? rareItemId(piece, variant, pattern) : variantItemId(piece, variant)),
      choices: (pieceId, variantId) => {
        const piece = pieceOf(pieceId)
        return piece ? choiceRows(piece, variantId, finishes.all()) : []
      },
      of: (itemId) => byItem.get(itemId) ?? null,
      freeCell,
      pushable: (x, z) => {
        const room = api.interiors.current
        if (room && !inRooms(cfg.rooms, room)) return null
        for (const p of placedAt(x, z))
          if (p.layer === 'floor' && pieces.get(p.ref.decor!.piece)?.push && !fixed(p.ref) && api.hooks.run('decor:canPush', true, { entity: p.ref }))
            return p.ref
        return null
      },
      rect,
      shift: (piece, x, z, by) => {
        const t = piece.transform
        if (!t || !roomFor(sizeOf(piece), x, z, t.rotY, t.y, piece, by) || api.interiors.roomAt(x, z) !== api.interiors.roomAt(t.x, t.z)) return null
        const top = topOf(piece)
        const moved = top ? [piece, top] : [piece]
        for (const e of moved) {
          e.transform!.x = x
          e.transform!.z = z
        }
        settled(piece)
        return moved
      },
      place: (pieceId, variantId, x, z, rotY = 0, patternId, floorY) => {
        const piece = pieceOf(pieceId)
        const variant = piece?.variants.find((v) => v.id === variantId) ?? piece?.variants[0]
        const at = piece ? spotFor(piece, x, z, floorY ?? api.world.surfaceY(x, z), true, rotY) : null
        const pattern = patternId ? patterns.get(patternId) : undefined
        return piece && variant && at ? spawnPiece(piece, variant, at, rotY, pattern) : null
      },
    })
    /** A piece was moved or turned: what is indexed by place (walking, light) hears of it. */
    const settled = (e: Entity) => {
      const piece = pieceOf(e.decor!.piece)
      if (!e.blocker || !piece) return
      api.entities.set(e, 'blocker', blockerOf(piece, e.transform!.rotY)!)
    }
    /** Furniture saved when it was smaller (a bed of one cell): made room for, as near as there is any. */
    const outgrown = () => {
      for (const e of [...decorQuery]) {
        const piece = pieceOf(e.decor.piece)
        if (!piece || piece.layer !== 'floor' || !e.blocker || e.blocker.loose) continue
        const t = e.transform
        const size = sizeOf(e)
        const ring: Spot[] = []
        for (let i = -GROW; i <= GROW; i++) for (let j = -GROW; j <= GROW; j++) ring.push({ x: t.x + i * HALF, y: t.y, z: t.z + j * HALF })
        ring.sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))
        const at = piece.size ? ring.find((m) => roomFor(size, m.x, m.z, t.rotY, t.y, e, undefined, false)) : undefined
        if (at) Object.assign(t, { x: at.x, z: at.z })
        settled(e)
      }
    }
    api.events.on('session:started', outgrown)

    /** The piece the action key reaches in the target cell (what's on top of the stack). */
    const reach = (ctx: { x: number; z: number; entities: Entity[] }) => {
      const here = placedAt(ctx.x, ctx.z)
      for (const e of ctx.entities) if (e.decor && !here.some((p) => p.ref === e)) here.push({ layer: layerOf(e), surface: 0, y: e.transform?.y ?? 0, ref: e })
      return topmost(here)?.ref
    }
    const movable = (ctx: { x: number; z: number; entities: Entity[] }) => {
      const e = reach(ctx)
      return !!e && !fixed(e)
    }
    /** A piece put down faces whoever puts it there, by quarters, and lies away from them. */
    const facing = (ctx: InteractionContext) => {
      const t = ctx.actor.transform!
      return Math.round(Math.atan2(t.x - (ctx.x + 0.5), t.z - (ctx.z + 0.5)) / (Math.PI / 2)) * (Math.PI / 2)
    }
    const spotBy = (ctx: InteractionContext, piece: PieceDef) => {
      const t = ctx.actor.transform!
      return spotFor(piece, ctx.x, ctx.z, t.y, false, facing(ctx), ctx.x + 0.5 - t.x, ctx.z + 0.5 - t.z)
    }
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'decor:place',
      tags: ['core:placing'],
      tool: '#decor:pieces',
      priority: 30,
      label: (ctx) => `${tr('Поставить')}: ${tr(api.registry('items').get(ctx.held ?? '')?.name ?? '')}`,
      sound: 'core:drop',
      anim: 'pickup',
      when: (ctx) => {
        const what = ctx.held ? byItem.get(ctx.held) : undefined
        return !!what && spotBy(ctx, what.piece) !== null
      },
      run: (ctx) => {
        const what = byItem.get(ctx.held!)
        const at = what ? spotBy(ctx, what.piece) : null
        const slot = inventory().of(ctx.actor)?.equipped
        if (!what || !at || slot === null || slot === undefined || ctx.actor.inventory?.slots[slot]?.id !== ctx.held) return false
        const unit = inventory().take(ctx.actor, slot, 1)
        if (!unit) return false
        const e = spawnPiece(what.piece, what.variant, at, facing(ctx), what.pattern, unit.finish)
        if (what.piece.layer !== 'wall') settle.down(e)
        return true
      },
    })
    interactions.register({
      id: 'decor:take',
      entity: 'decor',
      priority: 12,
      label: () => tr('Забрать'),
      when: movable,
      sound: 'core:pickup',
      anim: 'pickup',
      run: (ctx) => {
        const e = reach(ctx)
        return !!e && take(ctx.actor, e)
      },
    })
    interactions.register({
      id: 'decor:rotate',
      entity: 'decor',
      button: 'secondary',
      priority: 10,
      label: () => tr('Повернуть'),
      when: movable,
      anim: 'none',
      sound: 'core:drop',
      run: (ctx) => {
        const e = reach(ctx)
        const t = e?.transform
        if (!e || !t) return false
        const rotY = Math.round(t.rotY / (Math.PI / 2) + 1) * (Math.PI / 2)
        const size = sizeOf(e)
        if (size[0] !== size[1] && layerOf(e) === 'floor') {
          // a long one needs room to turn: here, or half a cell to some side
          const at = TURNS.find(([x, z]) => roomFor(size, t.x + x, t.z + z, rotY, t.y, e))
          if (!at) {
            api.ui.toast(tr('Здесь не развернуть: мало места.'))
            return false
          }
          t.x += at[0]
          t.z += at[1]
        }
        t.rotY = rotY
        settled(e)
        settle.turned(e)
      },
    })
    // Views come back from saves without a model; after a reload the pieces may look different.
    api.events.on('plugin:loaded', ({ id }) => {
      if (id === api.id) for (const e of api.entities.query('decor')) look(e)
    })

    // --- glow after dark -----------------------------------------------------------------------
    setupGlow(api, cfg, pieceOf)
    setupSounds(api, (id) => pieces.get(id) ?? undefined)
    setupMoving(api, cfg.moving, (id) => pieces.get(id))

    api.commands.register({
      name: 'decor',
      description: 'Поделки: decor (список) · decor all (дать по одной каждого цвета)',
      usage: '[all]',
      run: ([what]) => {
        if (what === 'all') {
          const actor = api.entities.player()
          if (actor) for (const [id, what] of byItem) if (!what.variant.combo) void inventory().add(actor, id, 1, { quiet: true })
        }
        return pieces
          .all()
          .map((p) => `${p.id.padEnd(20)} ${p.name}: ${p.variants.map((v) => v.id).join(', ')}`)
          .join('\n')
      },
    })
  },
})

/**
 * Soft halos over glowing pieces at night (sprites, pooled per entity); inside rooms a lamp also lights
 * the room around it: for real where the quality level gives lamps lights, else as painted pools of
 * warm light on the floor around it and on the walls near it, fading with distance.
 */
function setupGlow(
  api: PluginApi,
  cfg: {
    glow: number
    indoorGlow: number
    lampPool: number
    lampReach: number
    lampLight: number
    lampLightReach: number
    haloForward: number
    shadeTint: number
  },
  piece: (id: string) => PieceDef | undefined,
) {
  const T = api.render.three
  const group = api.render.add(new T.Group(), { cull: true })
  // the pools: a softer, wider falloff than the halo
  const pc = document.createElement('canvas')
  pc.width = pc.height = 64
  const pg = pc.getContext('2d')!
  const pgrad = pg.createRadialGradient(32, 32, 0, 32, 32, 32)
  pgrad.addColorStop(0, 'rgba(255,255,255,1)')
  pgrad.addColorStop(0.45, 'rgba(255,255,255,0.45)')
  pgrad.addColorStop(1, 'rgba(255,255,255,0)')
  pg.fillStyle = pgrad
  pg.fillRect(0, 0, 64, 64)
  const poolTex = new T.CanvasTexture(pc)
  const quad = new T.PlaneGeometry(1, 1)
  type Mesh = InstanceType<typeof T.Mesh<typeof quad, InstanceType<typeof T.MeshBasicMaterial>>>
  /** Floor first, then the walls in the four directions (+x, -x, +z, -z). */
  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const
  interface Lit {
    halo: Halo
    pools: Mesh[]
    /** Strength of each pool by distance (0: none). */
    reach: number[]
    /** Where the pools were laid out for. */
    at: [number, number, number]
    color: InstanceType<typeof T.Color>
  }
  const lit = new Map<Entity, Lit>()
  // the walls around may have changed (a room built, the house grown): lay the pools out again
  let stale = false
  api.events.on('world:blockChanged', () => void (stale = true))
  api.events.on('interior:changed', () => void (stale = true))
  const drop = (l: Lit) => {
    l.halo.removeFromParent()
    l.halo.material.dispose()
    for (const m of l.pools) {
      m.removeFromParent()
      m.material.dispose()
    }
  }
  api.onDispose(() => {
    poolTex.dispose()
    quad.dispose()
    for (const l of lit.values()) drop(l)
  })
  /** The colour of a piece's light: its own, through its shade. */
  const lightOf = (pieceId: string, variantId: string) => {
    const p = piece(pieceId)!
    const color = new T.Color(p.glow!.color)
    const shade = p.glow!.shade && p.variants.find((v) => v.id === variantId)?.palette.p
    if (!shade) return color
    const hue = new T.Color(shade)
    hue.multiplyScalar(1 / Math.max(hue.r, hue.g, hue.b, 0.05))
    return color.multiply(hue.lerp(new T.Color(1, 1, 1), 1 - cfg.shadeTint))
  }
  const makePool = (color: InstanceType<typeof T.Color>) => {
    const mat = api.render.stylize(
      new T.MeshBasicMaterial({
        map: poolTex,
        color,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        opacity: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    )
    const m = new T.Mesh(quad, mat) as Mesh
    m.renderOrder = 3
    m.visible = false
    group.add(m)
    return m
  }
  /** Lay the pools out around a lamp: on the floor below it, on the walls within reach. */
  const layOut = (l: Lit, x: number, y: number, z: number, size: number, height: number) => {
    l.at[0] = x
    l.at[1] = y
    l.at[2] = z
    const w = api.world
    const r = (size * cfg.lampReach) / 2
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    // the floor: the first solid block down from the lamp
    let by = Math.floor(y) - 1
    for (let i = 0; i < 6 && by > 0 && w.getBlock(cx, by, cz) === w.AIR; i++) by--
    const floor = by + 1
    const f = l.pools[0]!
    f.rotation.set(-Math.PI / 2, 0, 0)
    f.position.set(x, floor + 0.01, z)
    f.scale.set(r * 2, r * 2, 1)
    l.reach[0] = 1
    // the walls: the first solid block a step above the floor (furniture-high fixtures don't count)
    const ly = y + height
    for (let d = 0; d < 4; d++) {
      const [dx, dz] = DIRS[d]!
      l.reach[d + 1] = 0
      for (let k = 1; k <= Math.ceil(r); k++) {
        const bx = cx + dx * k
        const bz = cz + dz * k
        if (w.getBlock(bx, floor + 1, bz) === w.AIR) continue
        // the wall's face: the near side of the block
        const face = dx ? bx + (dx < 0 ? 1 : 0) : bz + (dz < 0 ? 1 : 0)
        const dist = Math.abs(face - (dx ? x : z))
        if (dist >= r) break
        const m = l.pools[d + 1]!
        const span = 2 * Math.sqrt(r * r - dist * dist)
        m.rotation.set(0, dx ? -dx * (Math.PI / 2) : dz > 0 ? Math.PI : 0, 0)
        m.position.set(dx ? face - dx * 0.02 : x, Math.max(floor + span / 2, ly), dz ? face - dz * 0.02 : z)
        m.scale.set(span, span, 1)
        l.reach[d + 1] = 1 - dist / r
        break
      }
    }
  }
  let time = 0
  const decor = api.entities.query('decor', 'transform')
  api.systems.add({
    id: 'glow',
    phase: 'render',
    run: ({ dt }) => {
      time += dt
      const n = Math.max(nightfall(api.time.sunHour), api.interiors.current ? cfg.indoorGlow : 0) * cfg.glow
      const cam = api.render.camera
      const yaw = (cam.targetYaw * Math.PI) / 180
      const sy = Math.sin(yaw)
      const cy = Math.cos(yaw)
      if (stale) {
        stale = false
        for (const l of lit.values()) l.at[0] = NaN
      }
      for (const [e, l] of lit) {
        if (!api.entities.has(e) || !e.decor) {
          drop(l)
          lit.delete(e)
        }
      }
      for (const e of decor) {
        const glow = piece(e.decor.piece)?.glow
        if (!glow) continue
        let l = lit.get(e)
        if (!l) {
          const color = lightOf(e.decor.piece, e.decor.variant)
          const halo = makeHalo(api.render, color, HALO, cfg.haloForward)
          halo.scale.setScalar(glow.size)
          group.add(halo)
          l = { halo, pools: [], reach: [0, 0, 0, 0, 0], at: [NaN, NaN, NaN], color }
          for (let i = 0; i < 5; i++) l.pools.push(makePool(color))
          lit.set(e, l)
        }
        const t = e.transform
        const flicker = glow.flicker ? 0.8 + Math.sin(time * 11 + t.x) * 0.1 + Math.sin(time * 17) * 0.1 : 1
        const here = api.interiors.roomAt(t.x, t.z)
        const shown = here === api.interiors.current
        const lift = shown ? api.render.ground.lift(t.x, t.z) : 0
        const c = Math.cos(t.rotY)
        const s = Math.sin(t.rotY)
        const x = t.x + c * glow.x + s * glow.z
        const z = t.z - s * glow.x + c * glow.z
        const y = t.y + lift + glow.y
        l.halo.position.set(x, y, z)
        l.halo.material.opacity = Math.min(1, n * flicker)
        const shines = l.halo.material.opacity > 0.01 && shown
        l.halo.visible = shines && api.render.inView(x, y, z, glow.size)
        // light on the room: real where there are lamp lights, else painted pools (only in rooms:
        // outside the ground is uneven and the sky is wide)
        const lights = api.render.lights.max > 0
        if (lights && shines) {
          api.render.lights.add(x, y, z, l.color, l.halo.material.opacity * cfg.lampLight, glow.size * cfg.lampLightReach)
        }
        const pools = !lights && shown && here !== null && cfg.lampPool > 0 && shines
        if (pools && (l.at[0] !== t.x || l.at[1] !== t.y || l.at[2] !== t.z)) layOut(l, t.x, t.y, t.z, glow.size, glow.y)
        for (let i = 0; i < 5; i++) {
          const m = l.pools[i]!
          const reach = l.reach[i]!
          // a wall between the room and the camera is cut low: no light on it
          const near = i > 0 && DIRS[i - 1]![0] * sy + DIRS[i - 1]![1] * cy > 0.01
          m.visible = pools && reach > 0 && !near
          if (m.visible) m.material.opacity = Math.min(1, n * flicker * cfg.lampPool * (i ? 0.75 * reach : 1))
        }
      }
    },
  })
}

/** Pieces that make a sound over and over (a clock, a fire), heard where the player is. */
function setupSounds(api: PluginApi, piece: (id: string) => PieceDef | undefined) {
  const due = new Map<Entity, number>()
  const decor = api.entities.query('decor', 'transform')
  const at = { x: 0, z: 0 }
  api.systems.add({
    id: 'decorSounds',
    phase: 'frame',
    run: ({ dt }) => {
      if (!api.audio.ready || api.interiors.changing) return
      for (const e of due.keys()) if (!api.entities.has(e)) due.delete(e)
      const room = api.interiors.current
      for (const e of decor) {
        const s = piece(e.decor.piece)?.sound
        if (!s) continue
        let t = (due.get(e) ?? Math.random() * s.every) - dt
        if (t <= 0) {
          t += s.every + (Math.random() * 2 - 1) * s.jitter
          // only in the place the player is in (a room, or the island)
          if (api.interiors.roomAt(e.transform.x, e.transform.z) === room) {
            at.x = e.transform.x
            at.z = e.transform.z
            api.audio.play(s.id, { at })
          }
        }
        due.set(e, Math.max(0.05, t))
      }
    },
  })
}
