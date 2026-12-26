import type { BackdropKey } from '../../render/RoomBackdrop'
import type { InteractionContext, InteractionDef } from '../../interact/Interactions'
import { cellContext } from '../../interact/cellContext'
import type { Components, Entity } from '../../types'
import { AIR } from '../../world/BlockPalette'
import type { Fits, Grown, Site, SiteMark, SiteSpec } from '../../world/Placement'
import type { PathSpec } from '../../world/WalkService'
import type { WorldGenContext } from '../../world/WorldGen'
import type { WalkRules, Walking } from '../../world/land/walk'
import type { Cell } from '../../world/path'
import type { VoxelHit } from '../../world/pick'
import type { ThingHit } from '../../world/pickThing'
import type { ApiContext } from './context'

/** The island and its rooms: blocks, walking, placing things, interactions. */
export interface WorldApi {
  /**
   * The voxel world being played: the island, or a room's own small world while the player is in one (also as a day
   * begins or a save is opened there). Coordinates are block units; a block occupies [x, x+1).
   */
  world: {
    /** The size of the world being played. The island's, wherever the player is: `placement.sizeX`. */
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
    /** Y of the cell above the highest block of a column, water and all: an interaction there is with `topAt - 1`. */
    topAt(x: number, z: number): number
    regenerate(seed?: number): Promise<void>
    /** Debounced regenerate (use from config sliders). */
    regenerateSoon(): void
    /**
     * Run generator steps as they went for this island, on paper: same seed and settings, nothing written
     * to the world. For what generation knew and the blocks don't tell (a loaded island isn't generated).
     */
    sketch(run: (ctx: WorldGenContext) => void): WorldGenContext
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
    /** The island's size in cells, also from inside a room (where `world.sizeX` is the room's): its middle is half of it. */
    readonly sizeX: number
    readonly sizeZ: number
    /** How many cells of the island one can stand on: so many things per 1000 of them suit an island of any size. */
    readonly land: number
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
    /**
     * A building from a save made when its plot was smaller: as big as `now`, its front where it was if the ground
     * there is free, else at the nearest free place (`spec`, as for `find`). Nothing of the player's is touched.
     */
    grow(building: Entity, now: { w: number; d: number; h: number }, spec?: SiteSpec): Grown
    /**
     * Buildings the game looks a place for (`find`, `relax`) keep off these cells while there is room elsewhere: a place
     * worth walking to stays open. One set of cells per id (`null`: none). The player builds there as anywhere.
     */
    keep(id: string, cells: ((x: number, z: number) => boolean) | null): void
    /** What entities with this component are: one-cell buildings, wild things, walking bodies. */
    mark(component: keyof Components & string, as: SiteMark): void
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
     * island itself still waits, as for any room; `backdrop`: the room's own colours behind it, by the hour of light (one
     * key: the same all day), else the gradient every room has (`interior.backdrop`); `zoom`: how near one comes into it
     * (else `interior.minZoom`…`hallZoom`; never farther out than the room fills the picture). */
    define(
      id: string,
      look: { name: string; icon: string; size?: { w: number; d: number }; echo?: number; open?: boolean; backdrop?: readonly BackdropKey[]; zoom?: number },
    ): void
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
    /**
     * Go in: the veil closes, the room loads, the actor appears at `at` (the room's coordinates). `out`: where on the
     * island they come out of it, facing the door — for one who was brought here (else where they went in).
     */
    enter(id: string, actor: Entity, at: { x: number; y: number; z: number; rotY: number }, out?: { x: number; y: number; z: number; rotY: number }): void
    /** Back out where the actor came in, facing away from the door. */
    exit(actor: Entity): void
  }
}

export function createWorldApi(ctx: ApiContext): WorldApi {
  const { game, track } = ctx
  return {
    world: {
      get sizeX() {
        return game.world.voxels.sizeX
      },
      get sizeZ() {
        return game.world.voxels.sizeZ
      },
      get height() {
        return game.world.voxels.height
      },
      AIR,
      get seed() {
        return game.worldConfig.seed
      },
      get ground() {
        return game.world.ground
      },
      get levels() {
        return game.world.levels
      },
      get tier() {
        return game.world.tier
      },
      get topY() {
        return game.world.topY
      },
      get sea() {
        return game.world.sea
      },
      pick: (clientX, clientY) => game.renderer.pick(clientX, clientY),
      pickThing: (clientX, clientY, within, wants) => game.renderer.pickThing(clientX, clientY, within, wants),
      pickThrough: (skip) => track(game.renderer.pickThrough(skip)),
      blockerAt: (x, z) => game.blockers.at(x, z),
      updateBlocker: (e) => {
        game.blockers.update(e)
        game.renderer.hillsChanged(e)
      },
      getBlock: (x, y, z) => game.world.getBlock(x, y, z),
      setBlock: (x, y, z, id) => game.world.setBlock(x, y, z, id),
      isSolid: (x, y, z) => game.world.isSolid(x, y, z),
      surfaceY: (x, z) => game.world.surfaceY(x, z),
      topAt: (x, z) => game.world.voxels.surfaceY(x, z),
      regenerate: (seed) => game.world.regenerate(seed),
      regenerateSoon: () => game.world.regenerateSoon(),
      sketch: (run) => game.world.sketch(run),
    },
    walk: {
      stand: (x, z) => game.walk.stand(x, z),
      floorAt: (x, z) => game.walk.floorAt(x, z),
      path: (from, spec) => game.walk.path(from, spec),
      walker: (rules) => game.walk.walker(rules),
    },
    placement: {
      get sizeX() {
        return game.placement.sizeX
      },
      get sizeZ() {
        return game.placement.sizeZ
      },
      get land() {
        return game.placement.land
      },
      fits: (x, z, spec) => game.placement.fits(x, z, spec),
      find: (near, spec, from, to) => game.placement.find(near, spec, from, to),
      relax: (attempt) => game.placement.relax(attempt),
      clear: (site, spec) => game.placement.clear(site, spec),
      grow: (e, now, spec) => game.placement.grow(e, now, spec),
      keep: (id, cells) => game.placement.keep(id, cells),
      mark: (component, as) => void track(game.placement.mark(component, as)),
    },
    interactions: {
      find: (ctx) => game.interactions.find(ctx),
      options: (ctx) => game.interactions.options(ctx),
      perform: (ctx) => game.interactions.perform(ctx),
      label: (d, ctx) => game.interactions.label(d, ctx),
      held: (actor) => game.hooks.run('interaction:held', null, { actor }),
      at: (actor, x, z) => cellContext(game.world.voxels, game.entities, game.hooks, actor, x, z, (cx, cz) => game.blockers.at(cx, cz)),
    },
    interiors: {
      define: (id, look) => {
        game.transit.rooms.set(ctx.mine('Room', id), {
          name: look.name,
          icon: look.icon,
          ...(look.echo !== undefined ? { echo: look.echo } : {}),
          ...(look.open ? { open: true } : {}),
          ...(look.backdrop?.length ? { backdrop: look.backdrop } : {}),
          ...(look.zoom !== undefined ? { zoom: look.zoom } : {}),
        })
        if (look.size) game.interiors.setSize(id, look.size.w, look.size.d)
        // defined again while you're in it (its config changed): it sounds the new way at once
        if (game.interiors.current === id) game.audio.setEcho(look.echo ?? game.engineConfig.interior.echo)
        track(() => game.transit.rooms.delete(id))
      },
      area: (id) => game.interiors.area(id),
      bounds: (id) => game.interiors.bounds(id),
      get current() {
        return game.interiors.current
      },
      get outdoors() {
        return game.outdoors
      },
      get changing() {
        return game.changingPlace
      },
      get back() {
        return game.interiors.back
      },
      roomAt: (x, z) => game.interiors.roomAt(x, z),
      enter: (id, actor, at, out) => void game.transit.change(actor, id, at, out),
      exit: (actor) => void game.transit.change(actor, null),
    },
  }
}
