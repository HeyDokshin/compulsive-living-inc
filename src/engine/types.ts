import { ClothSchema, FinishSchema } from './items/finish'
/**
 * Extensible type maps. Plugins extend them through module augmentation:
 *
 *   declare module '@sdk' {
 *     interface Components { spin: { speed: number } }
 *     interface GameEvents { 'fishing:caught': { species: string } }
 *     interface Registries { 'fishing:baits': BaitDef }
 *   }
 */
import { z } from 'zod'
import type { DrawingDef } from './models/drawings'
import type { MarkDef } from './models/markDefs'
import type { Object3D } from 'three'
import type { RegistryEntry } from './registry/Registry'
import type { TextureDef } from './render/textures'
import type { MaterialDef } from './materials/schema'
import type { WorldGenStep } from './world/WorldGen'
import type { ModelDef, RigDef } from './models/defs'
import type { ItemDef } from './items/defs'
import type { SoundDef } from './audio/defs'
import type { ParticleDef } from './fx/defs'
import type { OptionDef } from './session/options'
import type { GameDate, Season } from './time/calendar'
import type { LightState } from './render/dayCycle'
import type { VoxelHit } from './world/pick'
import { heroBody } from './save/heroBody'
import { skinnedBody } from './save/skinnedBody'
import type { Migrations } from './save/versions'
import type { InteractionContext, InteractionDef } from './interact/Interactions'

// ---------- components ----------

export const TransformSchema = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
  rotY: z.number().default(0),
})
export type Transform = z.infer<typeof TransformSchema>

/** A number that need not be there; one spoilt in a save is not. */
const Own = z.number().optional().catch(undefined)
/** What a character says of itself by name, without what of it is spoilt in a save: that is not to cost the island the character. */
const OwnRecord = <T>(one: z.ZodType<T>) =>
  z
    .record(z.string(), one.optional().catch(undefined))
    .transform((all) => Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined)) as Record<string, T>)
    .optional()
    .catch(undefined)
const OwnMark = z.object({
  id: z.string(),
  color: z.string().optional().catch(undefined),
  strength: Own,
  side: z.enum(['left', 'right', 'both']).optional().catch(undefined),
})

export const ModelSchema = z.object({
  /** box: colored cuboid · voxel: a model from the `models` registry · rig: an animatable `rigs` entry · skinned: a character, a `models` entry with `skinned`. */
  shape: z.enum(['box', 'voxel', 'rig', 'skinned']).default('box'),
  /** Model or rig id for `voxel` / `skinned` / `rig`. */
  ref: z.string().optional(),
  size: z.tuple([z.number(), z.number(), z.number()]).default([1, 1, 1]),
  color: z.string().default('#cccccc'),
  /** Vertical offset so a model can stand on the ground (y = bottom). Box only. */
  anchor: z.enum(['bottom', 'center']).default('bottom'),
  /** World units per voxel; overrides the model/rig default. Of a skinned character: so many times as tall as its model says (1). */
  scale: z.number().positive().optional().catch(undefined),
  finish: FinishSchema.optional(),
  /** Cloth of a skinned character's dye channels (`t`), of what it wears (`hat`) and of its patches (`chestPatch`). */
  clothing: OwnRecord(ClothSchema),
  /** Recolor palette characters of layer-drawn models, e.g. `{ t: '#ffb3c7' }` for a pink shirt, and what a skinned character's surfaces name as `dye`. */
  palette: OwnRecord(z.string()),
  /** Rig only: swap the model of named parts, e.g. `{ wingL: 'collection:wing' }`. */
  parts: z.record(z.string(), z.string()).optional(),
  /** The skinned character whose head (face, hair, what is on it) it has on that body, one the body takes (`headsFor`); without: its own. */
  head: z.string().optional().catch(undefined),
  /** What a skinned character wears over its body: a model by slot (the slots and the letters of `palette` that colour them: `WEAR` in models/defs.ts), where its model has a place for it. */
  wear: OwnRecord(z.string()),
  /**
   * A skinned character's own build, 1 as its model is made: how tall, how large its head, how stout (within
   * `render.characters.build` of the engine's config). How fast it goes and where it fits through do not change.
   */
  build: z.object({ height: Own, head: Own, girth: Own }).optional().catch(undefined),
  /** What is drawn on a skinned character's face, by the ids of `marks`; one there is not is left out. */
  marks: z
    .array(OwnMark.optional().catch(undefined))
    .transform((all) => all.filter((mark) => mark !== undefined))
    .optional()
    .catch(undefined),
  /**
   * A skinned character's own face over its model's: `eyes` (times their size), `lashes` (so many to an eye), `browThick`,
   * `browArch` (times), `browTilt` (−1…1), `browColor`.
   */
  face: OwnRecord(z.union([z.string(), z.number(), z.boolean()])),
  /** Voxel models that just stand there (flowers, furniture): drawn together, with no `view` of their own. */
  instanced: z.boolean().optional(),
  /** A rare pattern over the model: a motif material (light = motif) in one color. */
  pattern: z
    .object({
      material: z.string(),
      color: z.string().default('#ffd76a'),
      /** Voxels one tile of the motif covers. */
      tile: z.number().positive().default(6),
    })
    .optional(),
})
export type ModelSpec = z.infer<typeof ModelSchema>
/** Steps of a saved `model` from its older versions. */
export const MODEL_MIGRATIONS: Migrations = {
  // the scarf of a skinned character was among the parts of the rig underneath
  1: (old) => {
    const model = old as { skin?: string; parts?: Record<string, string> }
    if (!model.skin || !model.parts?.wrap) return model
    const { wrap, ...parts } = model.parts
    return { ...model, parts, ...(wrap === 'none' ? {} : { wear: { wrap } }) }
  },
  // the hero put together from pieces gets a ready-made body, and the ready-made ones can be dyed
  2: (old, beside) => (beside?.player ? heroBody(old as Parameters<typeof heroBody>[0]) : old),
  // a character is its skinned model and nothing else
  3: skinnedBody,
  // everyone had a head of their own (`head`)
  4: (old) => old,
  // the patterns of clothes were of one size (`size`), and there were no patches (`chestPatch`, `backPatch`)
  5: (old) => old,
  // everyone was as their model is made, with nothing on the face (`build`, `marks`)
  6: (old) => old,
}

export const SilhouetteSchema = z.object({ color: z.string().default('#ffffff'), opacity: z.number().min(0).max(1).default(0.45) })
export const BlockerSchema = z.object({
  w: z.number().min(0.1).default(1),
  d: z.number().min(0.1).default(1),
  h: z.number().int().min(1).default(3),
  round: z.number().min(0.05).max(0.49).optional(),
  loose: z.boolean().optional(),
})
export const BlobShadowSchema = z.object({ radius: z.number().positive().default(0.4), opacity: z.number().min(0).max(1).default(0.35) })

export interface Components {
  /** Unique, stable per save (assigned at spawn). */
  uid?: number
  /** Prefab id the entity was spawned from. */
  prefab?: string
  name?: string
  transform?: Transform
  model?: ModelSpec
  /** Runtime-only three.js object created by the renderer. Never saved. */
  view?: Object3D
  /** Somebody who is drawn as an object of a room (`render.views.place`) stands here: pointed at as a character is, with no `view` or `model` of its own. Never saved. */
  placed?: true
  /** Show a soft silhouette where the entity is hidden behind terrain. */
  silhouette?: { color: string; opacity: number }
  /** Soft round shadow on the ground under the entity. */
  blobShadow?: { radius: number; opacity: number }
  /** Characters walk around it: footprint w × d cells centered on the entity, h cells tall. */
  /** In the way of walkers: w × d cells, h tall. `round`: a circle of this radius in its cell. `loose`: lies where it lies, w × d blocks, not cell by cell. */
  blocker?: { w?: number; d?: number; h?: number; round?: number; loose?: boolean }
}

export type Entity = Components

// ---------- registries ----------

export const BlockSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  name: z.string().optional(),
  /** Fallback color: used for the auto texture when `textures` is missing, and on maps/particles. */
  color: z.string().default('#ff00ff'),
  /** Blocks movement. */
  solid: z.boolean().default(true),
  /** Not drawn at all (still walked on and into if `solid`): for places that draw their own
   * surfaces over the blocks, like rooms with real walls and floors. */
  invisible: z.boolean().default(false),
  /** A table, a shelf, a counter standing on the floor: things are put on it, but nobody walks onto
   * it (the cell above it counts as blocked, so the automatic step-up doesn't climb it). */
  furniture: z.boolean().default(false),
  /** Rendered in the see-through pass (water, glass). */
  transparent: z.boolean().default(false),
  /** Liquid surface: drawn slightly below the block top and animated (needs `transparent`). */
  liquid: z.boolean().default(false),
  /** Rain soaks in: puddles stand on it less (0 as on any ground … 1 never). */
  soaks: z.number().min(0).max(1).default(0),
  /** Laid by hand (paving, a boardwalk): its border keeps to its cells (1) instead of wandering as between grass and sand (0). */
  laid: z.number().min(0).max(1).default(0),
  /**
   * Boards laid over the ground, drawn by the `decking` plugin in the block's `color`: the ground round it runs on level
   * under them. `boards`: how many side by side in a cell.
   */
  decking: z.object({ boards: z.number().int().min(1).max(8).default(3) }).optional(),
  /** Top face gets soft sunny/shady color patches (engine `render.tint`). */
  tint: z.boolean().default(false),
  /** Sounds of this block (`sounds` registry ids): footsteps on it. */
  sounds: z.object({ step: z.string().optional() }).optional(),
  /** Texture ids per face; `all`, then `top` / `bottom` / `side`, then `east|west|south|north`. */
  textures: z
    .object({
      all: z.string().optional(),
      top: z.string().optional(),
      bottom: z.string().optional(),
      side: z.string().optional(),
      east: z.string().optional(),
      west: z.string().optional(),
      south: z.string().optional(),
      north: z.string().optional(),
    })
    .optional(),
})
export type BlockDef = z.infer<typeof BlockSchema>

export const PrefabSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  /** Inherit components from another prefab. */
  extends: z.string().optional(),
  components: z.record(z.string(), z.unknown()).default({}),
})
export type PrefabDef = z.infer<typeof PrefabSchema>

export interface CommandContext {
  print(text: string): void
}
export interface CommandDef extends RegistryEntry {
  /** Short name typed in the console (`spawn`); the full id (`debug:spawn`) also works. */
  name: string
  description: string
  usage?: string
  run(args: string[], ctx: CommandContext): void | string | Promise<void | string>
}

export interface Registries {
  sounds: SoundDef
  particles: ParticleDef
  items: ItemDef
  interactions: InteractionDef
  models: ModelDef
  rigs: RigDef
  blocks: BlockDef
  textures: TextureDef
  materials: MaterialDef
  prefabs: PrefabDef
  commands: CommandDef
  options: OptionDef
  worldgen: WorldGenStep
  /** Pictures of a few strokes: on signs and papers of the world, and in windows. */
  drawings: DrawingDef
  /** What is drawn on characters' faces: a blush, freckles, a heart. */
  marks: MarkDef
}

// ---------- events & hooks ----------

export interface GameEvents {
  'engine:started': {}
  'plugin:loaded': { id: string }
  'plugin:unloaded': { id: string }
  'content:loaded': { packs: string[] }
  'entity:spawned': { entity: Entity }
  'entity:despawned': { entity: Entity }
  'world:generated': { seed: number; ms: number }
  'world:blockChanged': { x: number; y: number; z: number; from: string; to: string }
  'interaction:performed': { id: string; ctx: InteractionContext }
  /** A new game or a loaded save is fully set up (plugins started). */
  'session:started': { loaded: boolean; slot: string }
  /** A new island from the title screen is ready and shown: time to create the character
   * (`intro`: play the introduction — false for quick starts and tests). */
  'session:created': { slot: string; intro: boolean }
  'save:saved': { slot: string }
  /** A new game hour started. */
  'time:hour': { hour: number; dayIndex: number }
  /**
   * A new day started: at local midnight, after a date change, or replayed for days missed while away
   * (`catchUp` true for all but the last). `back`: the date was moved back and this day starts again —
   * daily state follows the date, one-time payouts are guarded with `api.time.claim`.
   */
  'time:day': { dayIndex: number; date: GameDate; catchUp: boolean; back: boolean }
  'time:season': { season: Season }
  'ui:opened': { id: string }
  /** The player went into a room (id) or back outside (null). */
  'interior:changed': { id: string | null }
  /**
   * The player sees where they are (a room's id, null: the island) and can act there: the veil or the title opens on it.
   * What is to be watched begins with this; what the place is made of is there since `interior:changed`.
   */
  'place:opened': { id: string | null }
  'ui:closed': { id: string }
  /** Models are not what they were: what was made of them by hand (`render.models.meshParts`, `solid`) is to be made anew. */
  'models:changed': object
  'save:loaded': { slot: string }
}

/**
 * Services plugins offer each other (`api.services.provide` / `get`). Augment to type them:
 *   declare module '@sdk' { interface Services { 'items:inventory': InventoryService } }
 */
export interface Services {}

export interface GameHooks {
  /** Change components before an entity is created. */
  'entity:beforeSpawn': { value: Components; ctx: { prefab?: string } }
  /** Override which interaction happens (or return null to block it). */
  'interaction:resolve': { value: InteractionDef | null; ctx: InteractionContext }
  /**
   * Is the cell (x, y, z) a wall for walking, even though no solid block is there?
   * E.g. a dug hole blocks its column so characters walk around it.
   */
  'movement:blocked': { value: boolean; ctx: { x: number; y: number; z: number } }
  /** May one get from the cell (ax, az) to the next one (bx, bz) though it is too high or too low to step (a ladder)? */
  'movement:link': { value: boolean; ctx: { ax: number; az: number; bx: number; bz: number } }
  /**
   * The radius (blocks) of what `movement:blocked` finds in the cell (x, y, z), when it is something round
   * in its middle (a trunk, a hole) rather than as big as the cell (0): one walks past its sides.
   */
  'movement:round': { value: number; ctx: { x: number; y: number; z: number } }
  /** How fast one walks (blocks per second): a meal makes the run faster. */
  'movement:speed': { value: number; ctx: { entity: Entity; gait: 'sneak' | 'walk' | 'run' } }
  /**
   * May nothing be put down in the cell (x, y, z): furniture set out, an item dropped, a seed or a
   * sapling planted? E.g. weeds grow there (pulled up, the cell is free again). Walking is not affected.
   */
  'place:blocked': { value: boolean; ctx: { x: number; y: number; z: number } }
  /**
   * Which cell a point of the ground under the pointer means (value: the block met there). `passed`: the empty cells
   * the ray went through last on its way, the first of them first (not to be kept: used again for the next point). E.g. a hole is meant wherever its mouth is pointed
   * at, whatever wall shows behind it.
   */
  'world:pick': { value: VoxelHit; ctx: { passed: ReadonlyArray<{ x: number; y: number; z: number }> } }
  /** Which item an actor holds (the inventory plugin answers this). */
  'interaction:held': { value: string | null; ctx: { actor: Entity } }
  /** Somebody sets out for a room (`to`), or out of one (null): how long (s) the way there is seen before the screen is covered — a door that swings open. */
  'interior:way': { value: number; ctx: { actor: Entity; to: string | null } }
  /** Adjust the light every frame (weather: darker skies, tints). Mutate and return the state. */
  'light:adjust': { value: LightState; ctx: { hour: number } }
  /** Change or cancel a block edit made through `api.world.setBlock`. */
  'world:beforeSetBlock': { value: { id: string; cancelled: boolean }; ctx: { x: number; y: number; z: number; from: string } }
}

// ---------- systems ----------

export type TickPhase = 'input' | 'preUpdate' | 'update' | 'postUpdate'
/**
 * A fixed step of the simulation runs the tick phases in turn; then, once per drawn frame, `frame` (what happens at
 * the rate of the screen: who moves where, what is due, what sounds) and `render` (how it looks now: poses, pictures,
 * what is drawn over them), which sees everything `frame` did.
 */
export type Phase = TickPhase | 'frame' | 'render'

export interface TickContext {
  /** Fixed step in seconds (simulation) or frame delta (render). */
  dt: number
  tick: number
  /** Interpolation factor between the previous and current tick (render phase only). */
  alpha: number
  /** Seconds of simulated time since start. */
  time: number
}
