import type { Finish } from '../items/finish'
import type { WorldGenContext } from '../world/WorldGen'
import type { StillThing } from '../models/still'
import type { WaterCharacter } from '../render/waterCharacter'
import type { WaterContact } from '../render/waterField'
import type { Cell } from '../world/path'
import type { PathSpec } from '../world/WalkService'
import type { Walking, WalkRules } from '../world/land/walk'
import type { ZodType } from 'zod'
import type * as THREE from 'three'
import type { World } from 'miniplex'
import type { RegistryEntry, RegistryView } from '../registry/Registry'
import type { SystemDef } from '../loop/Scheduler'
import type { Components, Entity, GameEvents, GameHooks, Registries, CommandDef, Services } from '../types'
import type { ComponentType } from 'preact'
import type { ReadonlySignal, Signal } from '@preact/signals'
import type { HudLayout, UiSlot, WindowDef } from '../ui/UiHost'
import type { Notice } from '../ui/notices'
import type { InteractionContext, InteractionDef } from '../interact/Interactions'
import type { SaverDef } from '../save/SaveService'
import type { LoopHandle, LoopOptions, NoteOptions, PlayOptions } from '../audio/Audio'
import type { BurstOptions } from '../fx/Particles'
import type { Fits, Site, SiteMark, SiteSpec } from '../world/Placement'
import type { VoxelHit } from '../world/pick'
import type { ThingHit } from '../world/pickThing'
import type { GameDate, Season } from '../time/calendar'
import type { Dispose } from '../util/disposables'
import type { Logger } from '../util/log'
import type { IsoCamera } from '../render/IsoCamera'
import type { SkinnedAnim } from '../models/SkinnedLibrary'
import type { EngineConfig } from '../engineConfig'
import type { ModInfo } from '../mods/ModManager'
import type { FaceSlot } from '../models/ModelLibrary'
import type { PlainObject } from '../util/objects'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { PatternFn } from '../render/textures'
import type { StyleOptions } from '../render/style'
import type { SurfaceRect } from '../render/Renderer'
import type { SurfaceEdge } from '../render/surfaceGrid'

/**
 * Everything a plugin can do. Every registration made through this object belongs to the plugin
 * and is removed automatically when it unloads or hot-reloads — no manual cleanup needed.
 */
export interface PluginApi {
  /** Plugin id = namespace. */
  readonly id: string
  readonly log: Logger
  /** Read-only engine settings (camera, light, loop). */
  readonly engineConfig: Readonly<EngineConfig>
  /** Started by automated tests (`?test` in the address): skip what only gets in their way, such as cards popping up. */
  readonly testing: boolean

  /** A built-in or plugin registry: `api.registry('blocks')`, `api.registry('fishing:baits')`. */
  registry<K extends keyof Registries & string>(name: K): RegistryView<Registries[K] & RegistryEntry>
  /** Create a registry other plugins and content packs can add to. Name must be `<plugin id>:<name>`. */
  createRegistry<T extends RegistryEntry>(name: string, schema?: ZodType<T>): RegistryView<T>

  events: {
    on<K extends keyof GameEvents>(name: K, fn: (payload: GameEvents[K]) => void): Dispose
    once<K extends keyof GameEvents>(name: K, fn: (payload: GameEvents[K]) => void): Dispose
    emit<K extends keyof GameEvents>(name: K, payload: GameEvents[K]): void
  }

  hooks: {
    tap<K extends keyof GameHooks>(
      name: K,
      fn: (value: GameHooks[K]['value'], ctx: GameHooks[K]['ctx']) => GameHooks[K]['value'],
      opts?: { priority?: number },
    ): Dispose
    run<K extends keyof GameHooks>(name: K, value: GameHooks[K]['value'], ctx: GameHooks[K]['ctx']): GameHooks[K]['value']
  }

  systems: {
    /** `id` is prefixed with the plugin namespace if it has none. */
    add(def: SystemDef): Dispose
  }

  components: {
    /** Declare a component: its schema validates spawns and drives saves/inspector. */
    define(name: keyof Components & string, schema?: ZodType, opts?: { persistent?: boolean }): void
  }

  entities: {
    readonly world: World<Entity>
    spawn(source: string | Components, overrides?: Components): Entity
    despawn(entity: Entity): void
  }

  config: {
    /** Define this plugin's config (`config/<id>.json5`). Returns live values, tunable in the debug panel. */
    define<T extends PlainObject>(schema: ZodType<T>): T
    onChange(fn: () => void): Dispose
  }

  input: {
    /** Declare an action with default keys (`KeyboardEvent.code`, `Pad0`, `Mouse0`). With a `label` the player can rebind it in the settings. Returns the namespaced id. */
    action(name: string, keys: string[], label?: string): string
    /** Text of the key cap for an action, following the player's bindings and device (use in components). */
    keyLabel(action: string): string
    isDown(action: string): boolean
    wasPressed(action: string): boolean
    on(action: string, fn: () => void): Dispose
    consumeWheel(): number
    /** Left stick of the first gamepad (x right, y down), deadzone applied. Live object. */
    readonly stick: { readonly x: number; readonly y: number }
    /** Right stick, likewise. Live object. */
    readonly look: { readonly x: number; readonly y: number }
    /** Mouse over the canvas: client pixels, `inside`, `movedAt` (performance.now()). Live object. A finger on a touch screen moves it too. */
    readonly pointer: { readonly x: number; readonly y: number; readonly inside: boolean; readonly movedAt: number }
    /** What the player plays with now: 'keyboard' (and mouse), 'gamepad' or 'touch'. */
    readonly device: ReadonlySignal<'keyboard' | 'gamepad' | 'touch'>
    /** An on-screen button holds an action down or lets it go (`isDown` meanwhile; listeners run on press). */
    hold(action: string, down: boolean): void
    /** Gamepad presses (`Pad0`, `StickUp`…) go to `fn` first — a mode of its own, like the photo mode. True = taken. */
    capturePad(fn: (code: string) => boolean): Dispose
    /** A press on a touch screen turned into a two-finger gesture (zoom, turn, tilt): call off what it began. */
    onGesture(fn: () => void): Dispose
  }

  commands: {
    register(cmd: Omit<CommandDef, 'id'> & { id?: string }): void
  }

  render: {
    readonly three: typeof THREE
    readonly scene: THREE.Scene
    readonly camera: IsoCamera
    /** Add an object to the scene; removed (and disposed if possible) when the plugin unloads. */
    add<T extends THREE.Object3D>(object: T): T
    /** Give a custom material the game's look: world curvature, optional sway (plants) or flowing UVs. */
    stylize<T extends THREE.Material>(material: T, opts?: StyleOptions): T
    /** A procedural material (`materials` registry) as a tiling sRGB texture, `size` texels across
     * (default 256). Shared: don't dispose it. Grey until rendered, then fills in by itself. */
    material(id: string, size?: number): THREE.Texture
    /** The next drawn frame as a PNG (the 3D picture alone: no HUD). Null if the browser refuses. */
    snapshot(): Promise<Blob | null>
    /** A voxel model from the `models` registry as a three.js object (appears when loaded). Not added to the scene. */
    voxelModel(id: string, opts?: { finish?: Finish; scale?: number; palette?: Record<string, string>; shadow?: boolean }): THREE.Object3D
    /** Many copies of a voxel model standing still, in one draw call per model part (props in rows:
     * tanks, pedestals, signs). Places in world units. Not added to the scene; call
     * `obj.userData.dispose()` when you throw it away. */
    instanced(
      id: string,
      places: ReadonlyArray<{ x: number; y: number; z: number; rotY?: number; scale?: number }>,
      opts?: { palette?: Record<string, string> },
    ): THREE.Object3D
    /** Different things standing still (a room's dressing), drawn together: one draw per material however many
     * models — the things of a `mesh` pack share one. Places in world units; `rotX` leans a thing back or forth
     * before it is turned. Not added to the scene; call `obj.userData.dispose()` when you throw it away. */
    still(things: readonly StillThing[]): THREE.Object3D
    /** The animations of a skinned glTF character's view (a rig model with `skin`), or null for other views
     * (or while the file loads: then the clips it is asked for start once it is there). */
    skinned(view: THREE.Object3D): SkinnedAnim | null
    /** A rig from the `rigs` registry as a three.js object; its parts are child groups named after them
     * (`obj.getObjectByName('wingL')`) — rotate those to animate. Not added to the scene.
     * `skin`: a skinned character to stand there instead, if there is one (then `skinned(obj)` animates it:
     * call its `update(dt)` every frame and `dispose()` when you throw it away). */
    rigModel(
      id: string,
      opts?: {
        skin?: string
        scale?: number
        palette?: Record<string, string>
        parts?: Record<string, string>
        face?: Record<string, string | number | boolean>
      },
    ): THREE.Object3D
    /** Size (voxels), origin and scale of a voxel model — to hold, lay down or attach it precisely. */
    modelInfo(id: string): Promise<{ size: [number, number, number]; pivot: [number, number, number]; scale: number } | null>
    /** Geometry (blocks, standing on y = 0) and picture of a `mesh` model, to draw in a way of your own
     * (dispose the geometry; the picture is shared); `light`: its light copy, if it has one. Null for other models. */
    meshParts(id: string, light?: boolean): Promise<{ geometry: THREE.BufferGeometry; map: THREE.Texture | null } | null>
    /** What the season lays on the island (each 0…1): snow on what faces up, ice on the water from the
     * banks, fallen leaves or petals in two colors (hex); `stars` — how bright the night sky shows in the water;
     * `wet` — rain soaked into the ground, standing in puddles (`wetOpen` — the same for sand, which dries
     * first, `wetShade` — for ground under crowns and by walls, which dries last), `rain` — how hard it rains into them now (may
     * pass 1), `frost` — rime on the ground and the grass;
     * `clouds` — how dark the shadows of passing clouds are; `overcast` — how grey the sky is: it mutes the colours; `mist` — a layer of mist over the
     * ground, thicker far away (only where `drawsMist`); `lawn` — the season's colour over grass and soil
     * (hex, multiplies their own; white: none). */
    setCover(c: {
      snow?: number
      ice?: number
      litter?: number
      litterColors?: [string, string]
      stars?: number
      wet?: number
      wetOpen?: number
      wetShade?: number
      rain?: number
      frost?: number
      clouds?: number
      /** Weather coverage before daylight and shadow strength. */
      cloudCover?: number
      overcast?: number
      mist?: number
      lawn?: string
    }): void
    /** How much of the weather is drawn at this quality: 0 plain, 1 with the sheen of what is wet, 2 with everything. */
    readonly weatherDetail: number
    /** Is `setCover`'s mist drawn at this quality? If not, draw your own. */
    readonly drawsMist: boolean
    /**
     * Worn ground (trails): one byte per island column (x + z · sizeX, 0 = untouched … 255 = bare),
     * drawn on the tops of the blocks `on` names (a tag, e.g. `#core:flora_soil`) as the top of block
     * `block` (its colour and close-up material), with a ragged edge where the wear passes about half.
     * Keep the array and call `wearChanged()` after changing it; `null` removes the wear.
     */
    setWear(map: { sizeX: number; sizeZ: number; data: Uint8Array } | null, look?: { block: string; on: string; color?: string }): void
    /** The wear map given to `setWear` changed: upload it (cheap; at most a few times a second). */
    wearChanged(): void
    /**
     * Ground that crowns shelter: one byte per island column (x + z · sizeX, 0 = open … 255 = right under
     * a crown). It stays wet longest after rain (`setCover`'s `wetShade`). Keep the array and call
     * `shelterChanged()` after changing it; `null` removes it.
     */
    setShelter(map: { sizeX: number; sizeZ: number; data: Uint8Array } | null): void
    shelterChanged(): void
    /**
     * Where the snow has been shovelled off: one byte per island column (x + z · sizeX, 255 = bare).
     * Keep the array and call `snowGoneChanged()` after changing it; `null` — nowhere.
     */
    setSnowGone(map: { sizeX: number; sizeZ: number; data: Uint8Array } | null): void
    snowGoneChanged(): void
    /**
     * How far the drawn ground lies above the blocks' tops at world (x, z), in blocks: the
     * ground's soft swells and the snow's slabs in winter (0 in rooms). Entities are drawn on it already; markers and
     * things a plugin draws itself on the ground add it.
     */
    groundLift(x: number, z: number): number
    /**
     * Island cells (x + z · sizeX) whose surface you draw yourself, a pier's deck: the ground doesn't swell
     * there and no snow lies on it, so what stands there stands on the block's top. `null` — none.
     */
    setFlat(cells: ReadonlySet<number> | null): void
    /** How deep the snow lies at world (x, z) (blocks; 0 in rooms). */
    snowDepth(x: number, z: number): number
    /** Is a plant at world (x, z) wholly under the snow (a `stylize` one with `hideUnderSnow`: it need not be drawn)? */
    snowBuries(x: number, z: number): boolean
    /** Goes up when the snow comes to lie differently: ask `snowBuries` again. */
    readonly snowVersion: number
    /** How much rain water stands on flat ground at world (x, z): 0 = none … 1 = a puddle (none under snow). */
    puddleAt(x: number, z: number): number
    /** How hard plants sway (1 = a light breeze). */
    setWind(strength: number): void
    /**
     * What kind of water stands where on the island: a map from `waterCharacter()` (a pond is still, a river runs
     * to the sea, the sea rolls in). Without one all water looks like the sea; `null` removes it.
     */
    setWaterCharacter(map: WaterCharacter | null): void
    /** The active float's contact with the water; null clears it on reel, cancel or reset. */
    setWaterContact(contact: WaterContact | null): void
    /** Add a ripple in world blocks, or a V-shaped wake when given a travel heading in radians. */
    waterImpulse(x: number, z: number, radius: number, strength: number, heading?: number): void
    /**
     * A house's own light: its windows and lamps are `k` (0…1) of what the hour asks — dark while nobody is in,
     * a night-light while they sleep; 1 lights it as usual, `null` forgets it (the house is gone). Changes ease in.
     * Only a dozen houses can be dimmed at a time: the rest stay lit.
     */
    setLit(entity: Entity, k: number | null): void
    /** The gust passing over world (x, z) now: × the wind's strength (1 on average, less in a lull). What plants, water and fur sway by. */
    gust(x: number, z: number): number
    /** Shake the camera a little (amplitude in blocks, fading out over `seconds`). Respects the player's setting. */
    shake(amplitude: number, seconds: number): void
    /** Smoothly zoom the camera (clamped to the configured range). */
    setZoom(zoom: number): void
    /**
     * Load these models ahead (a house's next levels): when an entity takes one on later it shows at once instead of
     * after its file loads. Unknown ids are skipped.
     */
    preload(ids: readonly string[]): Promise<void>
    /** Give an entity a model or change it (adds the component properly so it gets drawn, rebuilds the view). */
    setModel(entity: Entity, model: NonNullable<Entity['model']>): void
    /** Rebuild an entity's 3D view after changing its `model` (e.g. recolored clothes, another rig). */
    refreshView(entity: Entity): void
    /**
     * Lean a part of an entity's rig (radians round x and z at the part's pivot, in the entity's own
     * frame; parts hanging from it go along) until changed — also for `instanced` models, which stay
     * batched. `part` null stands it straight. Call each frame of an animation (a tree shaking).
     */
    tilt(entity: Entity, part: string | null, x?: number, z?: number): void
    /**
     * Draw an entity this far from where it is (blocks; `roll`: turned over, radians — not for
     * `instanced` models) until changed; `x` null puts it back. Only the picture: the entity stays
     * where it is, can be used there and is saved there. Call each frame of an animation (a fruit
     * falling out of a tree); its blob shadow waits on the ground.
     */
    offset(entity: Entity, x: number | null, y?: number, z?: number, roll?: number): void
    /** Every drawn face of round rigs in the scene (heads whose model has a `face`) — to paint expressions. */
    eachFace(fn: (slot: FaceSlot) => void): void
    /**
     * A lamp shines at (x, y, z) this frame — call every frame it is on. In rooms the quality level
     * gives the few that matter most where the camera looks a real light (`render.lamps`): warm light
     * on the furniture, the people, the floor and the walls, fading out by `reach` blocks. `intensity`
     * is about 1 for a lamp in the evening.
     */
    lamp(x: number, y: number, z: number, color: THREE.Color, intensity: number, reach: number): void
    /** How many lamps get a real light (0: none — a plugin paints its own pools of light instead). */
    readonly lampLights: number
    /** How many plants to draw as geometry (grass blades, clover…), as a share of the full count: set by the quality level. */
    readonly vegetationDensity: number
    /** Screen pixels per block at the current zoom (detail decisions: texture sizes, fur). */
    readonly pixelsPerBlock: number
    /** Camera smoothly follows this entity (null = free camera). */
    follow(entity: Entity | null): void
    /**
     * Flat surfaces textured like a block's top; follows atlas changes. Rects are [x0, z0, x1, z1]
     * or [x0, z0, x1, z1, cellSize] — split big areas into cells so world curvature bends them.
     * Water and its bed: `depth`, how deep it is (blocks), for their colour.
     * Added to the scene and removed on unload.
     */
    blockSurface(
      blockId: string,
      rects: SurfaceRect[],
      y: number,
      opts?: { transparent?: boolean; cull?: boolean; depth?: number; edge?: SurfaceEdge },
    ): THREE.Mesh
  }

  /** The voxel island. Coordinates are block units; a block occupies [x, x+1). */
  world: {
    readonly sizeX: number
    readonly sizeZ: number
    readonly height: number
    /** Id returned for empty cells and used to remove blocks. */
    readonly AIR: string
    /** Seed of the current world (for deterministic placement). */
    readonly seed: number
    /** Y a walker stands at on the lowest land (level 1); the sea surface is level with it. Buildings go here. */
    readonly ground: number
    /** Levels one can stand on from the ground up (level 1 = `ground`). Natural land is at most one `tier` higher. */
    readonly levels: number
    /** Blocks from the ground to raised land: 2 (a ladder is needed), 1 on islands made before 0.50. */
    readonly tier: number
    /** Y one stands at on the top level, which only holds things put on top: blocks go no higher than `topY - 1`. */
    readonly topY: number
    /** Y of the sea surface: level with `ground`, except on islands made before 0.16 (one block lower). */
    readonly sea: number
    /** The walking-blocker entity covering a cell (tree, rock, building), if any. */
    blockerAt(x: number, z: number): Entity | undefined
    /** Call after moving an entity that has a `blocker`. */
    updateBlocker(entity: Entity): void
    /** The voxel under a screen point (client pixels), e.g. the mouse — curvature-corrected. */
    pick(clientX: number, clientY: number): VoxelHit | null
    /**
     * The thing or person drawn under a screen point, nearer than `within` (the `t` of the ground `pick` found), of those
     * `wants` says yes to. The hit tells the cell of it to walk up to: of a big thing, one on its edge.
     */
    pickThing(clientX: number, clientY: number, within: number, wants: (hit: ThingHit) => boolean): ThingHit | null
    /**
     * Let `pick` pass through the blocks `skip` says yes to — solid but not drawn where they are
     * (a room's walls cut low for the camera). Called per block on the ray: keep it cheap. Returns
     * the undo; undone with the plugin too.
     */
    pickThrough(skip: (x: number, y: number, z: number) => boolean): () => void
    getBlock(x: number, y: number, z: number): string
    /** Edits go through the `world:beforeSetBlock` hook and emit `world:blockChanged`. */
    setBlock(x: number, y: number, z: number, id: string): boolean
    isSolid(x: number, y: number, z: number): boolean
    /** Y of the cell above the highest solid block in a column — where things stand. */
    surfaceY(x: number, z: number): number
    regenerate(seed?: number): Promise<void>
    /** Debounced regenerate (use from config sliders). */
    regenerateSoon(): void
    /**
     * Run generator steps as they went for this island, on paper: same seed and settings, nothing written
     * to the world. For what generation knew and the blocks don't tell (a loaded island isn't generated).
     */
    sketch(run: (ctx: WorldGenContext) => void): WorldGenContext
    /** Low-level storage for bulk edits (no hooks/events). Call `voxels.markAllDirty()` after. */
    readonly voxels: VoxelWorld
  }

  /**
   * Walking on the land of the world being played (the island, a room): one set of rules for the
   * player, villagers and scenes, along the land's outline as it is drawn.
   */
  walk: {
    /** The height one stands at in a cell; null in water, or where something stands. */
    stand(x: number, z: number): number | null
    /** The height walked at, at a point: the ground's steps where they are drawn. */
    floorAt(x: number, z: number): number
    /** The way from a cell (left out) to a cell (or any that will do), round whatever is in the way; null — none. */
    path(from: Cell, spec: PathSpec): Cell[] | null
    /** A body of these measures, to be moved against the land and what stands on it (`rules` may change later). */
    walker(rules: WalkRules): Walking
  }

  /**
   * Where things may be put on the island: whatever spawns or generates something asks here first.
   * Nothing inside anything else; a free ring around buildings; nothing next to a drop or water
   * (numbers: `placement` of config/engine.json5). Works on the island even from inside a room.
   * What the player puts down by hand doesn't go through it.
   */
  placement: {
    /** The height a thing would stand at with its back left cell at (x, z), or null if it can't go there. */
    fits(x: number, z: number, spec?: SiteSpec): number | null
    /** The nearest place to a cell (looking `from`…`to` cells away); if there is none — with the rules let go one by one. */
    find(near: { x: number; z: number }, spec?: SiteSpec, from?: number, to?: number): Site | null
    /**
     * Look for a place in your own way: `attempt` gets a `fits` with all the rules and, while it
     * returns null, again with rules let go one by one. Spawn only after it found something.
     */
    relax<T>(attempt: (fits: Fits) => T | null): T | null
    /** Take the wild things (weeds…) off a plot about to be built on. */
    clear(site: { x: number; z: number }, spec: SiteSpec): void
    /** What entities with this component are: one-cell buildings, wild things, walking bodies. */
    mark(component: keyof Components & string, as: SiteMark): void
  }

  textures: {
    /** Add a procedural texture pattern usable from `textures.json5` (`pattern: 'name'`). */
    pattern(name: string, fn: PatternFn): void
  }

  /** Sounds from the `sounds` registry (synthesized or files). `at` makes it quieter far from the camera. */
  audio: {
    play(id: string, opts?: PlayOptions): void
    /** One synthesized note (default bus: music). Generative music schedules these ahead with `at`. */
    note(n: NoteOptions): void
    /** A continuous sound (surf, wind…), silent until `setGain`. Null until the player first clicks/presses a key. */
    loop(o?: LoopOptions): LoopHandle | null
    /** Audio is unlocked (browsers require a first user gesture). */
    readonly ready: boolean
    /** Audio clock in seconds. */
    readonly time: number
  }

  /** Particle bursts from the `particles` registry. */
  fx: {
    burst(id: string, at: { x: number; y: number; z: number }, opts?: BurstOptions): void
  }

  /** The game clock. Listen to `time:hour`, `time:day` (also replayed for missed days), `time:season`. */
  time: {
    now(): GameDate
    readonly hour: number
    readonly dayIndex: number
    readonly season: Season
    /** Move the clock (debug / time travel), e.g. `shift(3 * 86_400_000)`. Going back starts the day again. */
    shift(ms: number): void
    /** Set the island's date (month 0–11), keeping the hour; starts that day (see `time:day`). */
    setDate(year: number, month: number, day: number): void
    /**
     * A one-time payout: true the first time `key` is claimed on this island, false ever after
     * (reloads, date changes, returning to a date). Put the date in the key for daily payouts.
     */
    claim(key: string): boolean
    /** Was `key` claimed already? */
    claimed(key: string): boolean
  }

  /** Preact UI: HUD slots, windows, toasts, item icons. */
  ui: {
    /** Put a component on screen. `order` sorts within the slot. */
    slot(slot: UiSlot, component: ComponentType, opts?: { order?: number }): void
    /** Register a window (opened with `open(id)` / `toggle(id)`; Esc closes). */
    window(def: WindowDef): void
    open(id: string): void
    close(): void
    toggle(id: string): void
    /** Take Esc when no window is open: `fn` returns true if it was for it (no menu then). Returns the undo. */
    captureEscape(fn: () => boolean): Dispose
    /** A short message on top. `icon`: an image URL (an item icon) or a short text such as an emoji. */
    toast(text: string, opts?: { icon?: string; ms?: number }): void
    /** News for the phone instead of a toast (achievements, tasks, letters…): kept until read. */
    notify(text: string, opts?: { icon?: string }): void
    /** The notifications, newest first. */
    readonly notices: ReadonlySignal<readonly Notice[]>
    /** Mark them all read (the phone was looked at). */
    readNotices(): void
    /** True while a modal window is open — pause gameplay input. */
    readonly modalOpen: ReadonlySignal<boolean>
    /** The window open now (its id), if any. */
    readonly openId: ReadonlySignal<string | null>
    /** Cut-scene mode: set true and the HUD fades out (windows and the 'screen' slot stay). */
    readonly cinema: Signal<boolean>
    /** Show every quiet part of the HUD (`ui.Quiet`) — e.g. while the phone is out. */
    readonly peek: Signal<boolean>
    /** How much the HUD shows: 'comfortable' (all of it) or 'minimal' (tools, a small map and clock). */
    readonly layout: Signal<HudLayout>
    /** Set true and the HUD steps aside for a while (hints, toasts and windows stay) — walking in the minimal layout. */
    readonly hush: Signal<boolean>
    /** Bring the calendar card out (or put it away), as a tap on the clock does. */
    toggleCalendar(): void
    /** Is a window with this id registered (some plugin may be missing)? */
    hasWindow(id: string): boolean
    /** Icon (data URL) of an item, drawn from its model. */
    itemIcon(id: string): Promise<string>
  }

  /** The interaction matrix (definitions live in `api.registry('interactions')`). */
  interactions: {
    /** Context for the column (x, z) as seen by `actor`. */
    at(actor: Entity, x: number, z: number): InteractionContext
    find(ctx: InteractionContext): InteractionDef | null
    /** All there is to do there with the one action button, main thing first (two: the player chooses). */
    options(ctx: InteractionContext): InteractionDef[]
    perform(ctx: InteractionContext): InteractionDef | null
    label(def: InteractionDef, ctx: InteractionContext): string
    /** Item the actor holds (answered by the inventory plugin through the `interaction:held` hook). */
    held(actor: Entity): string | null
  }

  /** Put this plugin's own state into saves (entities and voxels are saved by the engine). */
  /**
   * Rooms: worlds of their own, loaded when you go in, lying far off the island (things placed in a
   * room are simply at its coordinates). While the player is in one, `api.world` is that room's
   * world, only that room's things are drawn, and systems marked `outdoors` wait; the island stays as
   * it was until you come back out.
   */
  interiors: {
    /** Name and icon shown on the loading veil; `size` (cells, walls included) for a room bigger than
     * the usual 16 × 16 — up to 48 × 48; `echo` (0…1) how much steps and sounds ring in it; `open`:
     * a place under the sky (an expedition's islet), lit, rained on and heard like the island — the
     * island itself still waits, as for any room. */
    define(id: string, look: { name: string; icon: string; size?: { w: number; d: number }; echo?: number; open?: boolean }): void
    /** Where a room is built (world coordinates, far off the island): build its voxels there with
     * `world.setBlock` on `interior:changed` (the room's world starts empty each time). */
    area(id: string): { x: number; z: number; w: number; d: number }
    /** The whole of the room's own world, margin included (an open-air place fills it with sea). */
    bounds(id: string): { x: number; z: number; w: number; d: number }
    /** Room the player is in, or null outside. */
    readonly current: string | null
    /** Under the sky: on the island, or in an open-air place (`open`). */
    readonly outdoors: boolean
    /** True while the veil is up (going in or out). */
    readonly changing: boolean
    /** Where the player stood on the island before going in (they come back there), or null outside. */
    readonly back: { x: number; y: number; z: number; rotY: number } | null
    /** The room a point lies in (rooms are far off the island), or null on the island. */
    roomAt(x: number, z: number): string | null
    /** Go in: the veil closes, the room loads, the actor appears at `at` (the room's coordinates). */
    enter(id: string, actor: Entity, at: { x: number; y: number; z: number; rotY: number }): void
    /** Back out where the actor came in, facing away from the door. */
    exit(actor: Entity): void
  }
  /** Settings a plugin adds (registry `options`), as the player chose them on this device. */
  options: {
    /** Current value (read in a component or `effect`, it stays current). */
    get(id: string): string | boolean
  }

  /** The island being played. */
  session: {
    /** The island's name. */
    readonly name: string
    /** The player's name ('' = not given). */
    readonly player: string
    rename(names: { name?: string; player?: string }): void
  }
  save: {
    /**
     * `save()` returns plain data; `load(data)` gets it back before `start()` runs.
     * Bump `version` when the data shape changes and upgrade old data in `migrate(data, fromVersion)`.
     */
    register<T>(def: SaverDef<T>, name?: string): void
    /** True when this session was restored from a save (skip first-time setup in `start`). */
    readonly loaded: boolean
    /**
     * True when the loaded save had data for this plugin. False on a new island — and on an older
     * save made before the plugin existed: that's the moment to set the island up for it.
     */
    readonly hasData: boolean
    saveNow(): Promise<void>
  }

  /** Content as data: for tools that show or edit any registry. */
  content: {
    /** Registries described by a schema, with how many entries they have. */
    registries(): Array<{ name: string; owner: string; size: number }>
    /** JSON Schema of a registry's entries (null: it has none). */
    schema(registry: string): Record<string, unknown> | null
    ids(registry: string): string[]
    /** The entry with all changes applied. */
    get(registry: string, id: string): RegistryEntry | undefined
    /** The entry as it is without one mod's changes. */
    without(registry: string, id: string, modId: string): RegistryEntry | undefined
    /** Who registered it: 'content:<pack>' or a plugin id. */
    ownerOf(registry: string, id: string): string | undefined
    /** What is wrong with an entry (empty = fine). */
    check(registry: string, entry: RegistryEntry): string[]
  }

  /** Mods of the player. Only installed ones can be edited. */
  mods: {
    list(): ModInfo[]
    create(m: { id: string; name: string; author?: string; description?: string }): Promise<void>
    read(id: string, path: string): string | undefined
    /** Save a text file of a mod (null removes it); content takes effect at once. */
    write(id: string, path: string, text: string | null): Promise<void>
    /** The mod as a .zip. */
    exportZip(id: string): Promise<Uint8Array>
  }

  /** APIs that plugins offer each other. Add the provider to `dependsOn`. */
  services: {
    provide<K extends keyof Services & string>(name: K, impl: Services[K]): void
    get<K extends keyof Services & string>(name: K): Services[K]
    has(name: string): boolean
  }

  /** Register any extra cleanup. */
  onDispose(fn: Dispose): void
}
