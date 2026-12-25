import type { Finish } from '../../items/finish'
import type { FaceSlot } from '../../models/ModelLibrary'
import type { EyeSlot } from '../../models/skinnedTypes'
import type { SkinnedAnim } from '../../models/SkinnedLibrary'
import type { StillThing } from '../../models/still'
import { solidOf, type Solid } from '../../models/thingFaces'
import { createCameraView, type CameraView } from './camera'
import type { GroundLayer, GroundMask } from './groundLayer'
import type { Prop, SawnSpec } from '../../render/Batches'
import { dissolver } from '../../render/dissolve'
import type { SurfaceRect } from '../../render/Renderer'
import { release, shared } from '../../render/release'
import type { Scatter, ScatterOptions } from '../../render/Scatters'
import { type StyleOptions } from '../../render/style'
import type { SurfaceEdge } from '../../render/surfaceGrid'
import type { Tread } from '../../render/FootGround'
import type { PatternFn } from '../../render/textures'
import type { WaterCharacter } from '../../render/waterCharacter'
import type { WaterContact } from '../../render/waterField'
import { gustAt, gustGain, plantLean, WIND_DIR } from '../../render/wind'
import type { Entity } from '../../types'
import * as THREE from 'three'
import type { ApiContext } from './context'
import { createWeatherLook, type WeatherLook } from './weatherLook'
import { bareSpots, shedSnow, type BareSpot } from '../../render/snowShed'
import { keepDry, type DryPlace } from '../../render/surfaceWeather'

/** The picture: scene, models, the look of the ground, camera, textures. */
export interface RenderApi {
  render: {
    readonly three: typeof THREE
    readonly scene: THREE.Scene
    /** Where the camera looks, and shots of the plugin's own (`camera.shot()`). */
    readonly camera: CameraView
    /**
     * Add an object to the scene. When the plugin unloads it is removed and what it held is freed: geometries,
     * materials and the canvas or data textures on them. No need to dispose those by hand.
     * `cull`: what is in it — now or put there later — is drawn only when in the picture, as the rolled world shows it
     * (three's own check takes the world for flat). For things spread over the island or moving about it.
     */
    add<T extends THREE.Object3D>(object: T, opts?: { cull?: boolean }): T
    /**
     * Take what `add` put there out of the scene for good (a view built anew): the engine keeps it no longer, so what
     * it held is the plugin's to free. Only out of sight for a while — `visible`.
     */
    remove(object: THREE.Object3D): void
    /** Give a custom material the game's look: world curvature, optional sway (plants) or flowing UVs. */
    stylize<T extends THREE.Material>(material: T, opts?: StyleOptions): T
    /** A procedural material (`materials` registry) as a tiling sRGB texture, `size` texels across
     * (default 256). Shared: don't dispose it. Grey until rendered, then fills in by itself. */
    material(id: string, size?: number): THREE.Texture
    /** The next drawn frame as a PNG (the 3D picture alone: no HUD). Null if the browser refuses. */
    snapshot(): Promise<Blob | null>
    /** Shake the camera a little (amplitude in blocks, fading out over `seconds`). Respects the player's setting. */
    shake(amplitude: number, seconds: number): void
    /** Smoothly zoom the camera (clamped to the configured range). */
    setZoom(zoom: number): void
    /** How many plants to draw as geometry (grass blades, clover…), as a share of the full count: set by the quality level. */
    readonly vegetationDensity: number
    /**
     * May an opaque material write into its alpha how much of the corners' shade it takes (0…1)? That shade blackens
     * thin things standing close (grass). When false nothing reads the alpha: leave it 1, or the thing shines through.
     */
    readonly shadeByAlpha: boolean
    /** The grass alone, over that: how many times thicker it stands (tufts, blades of turf). Set by the quality level. */
    readonly grassDensity: number
    /** Screen pixels per block at the current zoom (detail decisions: texture sizes, fur). */
    readonly pixelsPerBlock: number
    /**
     * Can a ball at (x, y, z) with radius r show up in the picture? Knows the rolled world and its horizon, which
     * three's own check does not: a mesh that hides itself by this sets `frustumCulled = false`.
     */
    inView(x: number, y: number, z: number, r: number): boolean
    /**
     * Things standing still by the thousand (grass, flowers): given with their places in parts (`put`: a square of the
     * island each, laid anew by itself), and of them only those in the picture and not behind a hill are drawn — one draw
     * a model, however far they are spread. With a light copy (`far`), each is drawn by it where it looks small. Removed
     * on unload; the geometry and the material stay yours.
     */
    scatter(things: ScatterOptions): Scatter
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
    /** Models by id, as objects for the scene. */
    models: {
      /** A model from the `models` registry as a three.js object (appears when loaded). Not added to the scene.
       * `weather`: snow lies on it, rain wets it and lamps light it, as they do an entity standing outdoors. `far`: the light copy of a `made` one, for where it is seen from far away. */
      voxel(
        id: string,
        opts?: { finish?: Finish; scale?: number; palette?: Record<string, string>; shadow?: boolean; weather?: boolean; far?: boolean },
      ): THREE.Object3D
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
      rig(
        id: string,
        opts?: {
          skin?: string
          scale?: number
          palette?: Record<string, string>
          parts?: Record<string, string>
          face?: Record<string, string | number | boolean>
        },
      ): THREE.Object3D
      /** Draw so much of a thing that stands in the scene (1: all, 0: none), the rest gone in fine holes: a wall that goes from
       * before the player. Ask when the share changes, not every frame; its materials stay shared with others. */
      dissolve(thing: THREE.Object3D, share: number): void
      /** Where smoke leaves a model (`smoke` in its def: chimney tops), in blocks from where it stands, before it is
       * turned; none for other models, and none until the model has loaded. The same array every call. */
      chimneys(id: string): ReadonlyArray<{ readonly x: number; readonly y: number; readonly z: number }>
      /** Size (voxels), origin (from its least corner) and scale of a model — to hold, lay down or attach it precisely. */
      info(id: string): Promise<{ size: [number, number, number]; pivot: [number, number, number]; scale: number } | null>
      /** Geometry (blocks, standing on y = 0) and picture of a `mesh` model, to draw in a way of your own
       * (dispose the geometry; the picture is shared); `light`: its light copy, if it has one. Null for other models. */
      meshParts(id: string, light?: boolean): Promise<{ geometry: THREE.BufferGeometry; far: THREE.BufferGeometry | null; map: THREE.Texture | null } | null>
      /** The faces of a thing as it stands still (whatever its model is drawn from): to find places on it — how thick
       * a trunk is, where a flower ends. Null when there is nothing to touch. */
      solid(model: NonNullable<Entity['model']>): Promise<Solid | null>
      /**
       * Load these models ahead (a house's next levels): when an entity takes one on later it shows at once instead of
       * after its file loads. Unknown ids are skipped.
       */
      preload(ids: readonly string[]): Promise<void>
      /** Every drawn face of round rigs in the scene (heads whose model has a `face`) — to paint expressions. */
      eachFace(fn: (slot: FaceSlot) => void): void
      /** The eyes and mouth of every skinned character in the scene — to blink, look and talk with (`slot.pose`). */
      eachEyes(fn: (slot: EyeSlot) => void): void
    }
    /** What is drawn for an entity: its model and how it is posed. */
    views: {
      /** Run after this frame’s entity poses and before the scene is drawn. */
      afterPose(fn: (dt: number) => void): () => void
      /**
       * A house's own light: its windows and lamps are `k` (0…1) of what the hour asks — dark while nobody is in,
       * a night-light while they sleep; 1 lights it as usual, `null` forgets it (the house is gone). Changes ease in.
       * Only a dozen houses can be dimmed at a time: the rest stay lit.
       */
      setLit(entity: Entity, k: number | null): void
      /** Give an entity a model or change it (adds the component properly so it gets drawn, rebuilds the view). */
      setModel(entity: Entity, model: NonNullable<Entity['model']>): void
      /** Rebuild an entity's 3D view after changing its `model` (e.g. recolored clothes, another rig). */
      refresh(entity: Entity): void
      /**
       * Lean a part of an entity's rig (radians round x and z at the part's pivot, in the entity's own
       * frame; parts hanging from it go along) until changed — also for `instanced` models, which stay
       * batched. `part` null stands it straight. Call each frame of an animation (a tree shaking).
       */
      tilt(entity: Entity, part: string | null, x?: number, z?: number): void
      /**
       * Turn a part of a made thing (`made.parts` of its model: a door, a flag, the hands of a clock) about its own point:
       * radians round the thing's x, y and z, kept until changed. `part` null: all of them as they were drawn. An
       * `instanced` thing with a turned part is drawn by itself. Call it each frame of an animation; it is in no save.
       */
      turn(entity: Entity, part: string | null, x?: number, y?: number, z?: number): void
      /**
       * Draw an entity this far from where it is (blocks; `roll`: turned over, radians — not for
       * `instanced` models) until changed; `x` null puts it back. Only the picture: the entity stays
       * where it is, can be used there and is saved there. Call each frame of an animation (a fruit
       * falling out of a tree); its blob shadow waits on the ground. `tall`: stretched to this share of its height (1),
       * its bulk kept — a thing that lands squashes; `size`: so many times its size (1). Set from a tick, it is mixed between ticks like the thing itself.
       */
      offset(entity: Entity, x: number | null, y?: number, z?: number, roll?: number, tall?: number, size?: number): void
      /** This thing is being taken: when it is despawned, its picture goes into that one's hands (else it shrinks where it lay). */
      leaveTo(entity: Entity, taker: Entity): void
      /**
       * A picture of a thing that is on the island no more (a felled tree coming down), drawn with the others of its
       * look: nobody meets it and no save has it. Write its fields to move it; `drop()` when it is over
       * (and when your plugin goes). `above`: only what of it stands over this height (blocks), sawn through there
       * (the tree over its stump); it is still moved by its foot.
       */
      prop(model: NonNullable<Entity['model']>, opts?: { above?: number }): Prop & { drop(): void }
      /**
       * These may come onto the island at any moment (what a felled tree leaves): what they are drawn with is made while
       * the island loads, on the ground and in a hand, or the first of them would stop the picture for as long as that
       * takes. They go with the plugin.
       */
      expect(models: ReadonlyArray<NonNullable<Entity['model']>>): void
      /** Such a picture goes from where it is into that one's hands, and is gone. */
      handTo(prop: Prop, taker: Entity): void
    }
    /** The drawn ground: what lies on it and how high it stands. */
    ground: {
      /**
       * How far the drawn ground lies above the blocks' tops at world (x, z), in blocks: the
       * ground's soft swells, its edges bent down (a terrace's lip, a shore) and the snow's slabs in winter (on an islet
       * the snow alone, 0 in closed rooms). `y`: the height of the blocks' top one means, where two levels meet; without it, the column's own. Given, it is
       * for one who walks: beside boards laid on the ground it is the step up onto them.
       * Entities are drawn on it already; markers and things a plugin draws itself on the ground add it.
       */
      lift(x: number, z: number, y?: number): number
      /** For this frame a soft round shadow lies at (x, y, z): under a small thing that is no entity (an insect), where the sun's own is too fine to be seen. */
      shade(x: number, y: number, z: number, radius: number, opacity: number): void
      /** Goes up when the hills lie differently (water or a building came or went): ask `lift` again. */
      readonly version: number
      /** Exact tops of steps drawn by a room; remove them when its shell is disposed (they also go when the plugin unloads). */
      addTreads(boards: readonly Tread[]): () => void
      /**
       * Island cells (x + z · sizeX) whose surface you draw yourself, a set of them under this id (`namespace:name`;
       * `null` — none): the ground doesn't swell there and no snow lies on it, so what stands there stands on the block's
       * top. `over`: boards laid on the ground, so much higher; it is drawn level under them. Gone with the plugin.
       */
      flatten(id: string, cells: ReadonlySet<number> | null, over?: number): void
      /** How deep the snow lies at world (x, z) (blocks; 0 in closed rooms). */
      snowDepth(x: number, z: number): number
      /** Is a plant at world (x, z) wholly under the snow (a `stylize` one with `hideUnderSnow`: it need not be drawn)? */
      snowBuries(x: number, z: number): boolean
      /** Goes up when the snow comes to lie differently: ask `snowBuries` again. */
      readonly snowVersion: number
      /** How much rain water stands on flat ground at world (x, z): 0 = none … 1 = a puddle (none under snow). */
      puddleAt(x: number, z: number): number
      /** Which way the lawn's soft patches of colour lean at world (x, z): 0 the sunny ones … 1 the shady. */
      lawnShade(x: number, z: number): number
      /** The colour a block's top is drawn in patches that lean so, the season's colour in it, before its material's
       * own light and dark (linear, written into `out`): what grows there takes it at the root. */
      lawnColor(block: string, shade: number, out: THREE.Color): THREE.Color
      /**
       * A layer of the island's ground under this id (`namespace:name`): put, replaced, or (null) taken away. There is
       * room for four at a time, and their maps are all the island's size. A layer is taken away with its plugin.
       */
      layer(id: string, layer: GroundLayer | null): void
      /** The layer's map was written into: draw it anew. */
      layerChanged(id: string): void
    }
    /** What the weather does to the picture. */
    weather: {
      /** What the season lays on the island (each 0…1): snow on what faces up, ice on the water from the
       * banks, fallen leaves or petals in two colors (hex); `stars` — how bright the night sky shows in the water;
       * `wet` — rain soaked into the ground, standing in puddles (`wetOpen` — the same for sand, which dries
       * first, `wetShade` — for ground under crowns and by walls, which dries last), `rain` — how hard it rains into them now (may
       * pass 1), `frost` — rime on the ground and the grass;
       * `clouds` — how dark the shadows of passing clouds are; `overcast` — how grey the sky is: it mutes the colours; `mist` — a layer of mist over the
       * ground, thicker far away (only where `drawsMist`); `pools` — mist lying where `mistPools` says, near and far; `seaGlow` — the sea's surf glowing where it breaks (never a river's); `lawn` — the season's colour over grass and soil
       * (hex, multiplies their own; white: none). What a plugin set goes back to what it was when the plugin unloads. */
      set(c: WeatherLook): void
      /** Knock the snow off the things that stand within `radius` blocks of (x, z) — where the thing itself stands, so
       * a shaken tree is bare and the roof beside it is not. They stay bare a while, then it gathers again. False if
       * that place is bare already: nothing came down. `ago`: it came off this many seconds ago (a place restored). */
      shedSnow(x: number, z: number, radius: number, ago?: number): boolean
      /** The places bare now (x, z, radius, seconds since the snow came off), to save; and snow back on them all. */
      bareOfSnow(): BareSpot[]
      snowBack(): void
      /** Under a roof of glass: on nothing that stands between these x and z, lower than `top`, does snow lie or rain fall
       * (null: there is none). One place on the island; the snow of the ground is the `snow` plugin's (`snow:cover`). */
      dryUnder(place: DryPlace | null): void
      /** How much of the weather is drawn at this quality: 0 plain, 1 with the sheen of what is wet, 2 with everything. */
      readonly detail: number
      /** Is `setCover`'s mist drawn at this quality? If not, draw your own. */
      readonly drawsMist: boolean
      /** Where mist pools (a byte a column of the island, 0 … 255: hollows, water, woods), drawn as much as `set({ pools })`
       * says; write into the map and call again to draw it anew. `null`: nowhere. Gone when the plugin unloads. */
      mistPools(map: GroundMask | null): void
      /** How hard plants sway (1 = a light breeze). Back to what it was when the plugin unloads. */
      wind(strength: number): void
      /**
       * When the sun comes up and goes down by the clock (hours, e.g. 8.5 and 16.25): the whole day of light — its
       * colours, the sun's way, the windows lighting up — is laid between them. `null`: the engine's own hours
       * (`light.sunrise`, `light.sunset`). Back to what it was when the plugin unloads.
       */
      daylight(hours: { sunrise: number; sunset: number } | null): void
      /** The gust passing over world (x, z) now: × the wind's strength (1 on average, less in a lull). What plants, water and fur sway by. */
      gust(x: number, z: number): number
      /** How far the wind has a flower standing at (x, z), turned by `rotY`, over at `y` blocks up it (blocks, into
       * `out`): what sits on it goes along. */
      lean(x: number, z: number, rotY: number, y: number, out: { x: number; z: number }): void
      /** Where the wind blows to (x, z; unit length): the way the gusts cross the island and the crowns lean. */
      readonly direction: readonly [number, number]
      /** Where the midday sun stands (x, z; unit length, towards it): the side of things that gets the most sun. */
      readonly noon: readonly [number, number]
    }
    /** The island water's surface. */
    water: {
      /**
       * What kind of water stands where on the island: a map from `waterCharacter()` (a pond is still, a river runs
       * to the sea, the sea rolls in). Without one all water looks like the sea; `null` removes it, and so does
       * unloading the plugin that set it.
       */
      setCharacter(map: WaterCharacter | null): void
      /** How high the water is drawn at world (x, z), a little under the top of its block: what floats lies there. Null where none is on top. */
      surfaceAt(x: number, z: number): number | null
      /** The active float's contact with the water; null clears it on reel, cancel or reset. */
      setContact(contact: WaterContact | null): void
      /** Add a ripple, or a V-shaped wake when given a travel heading in radians. */
      impulse(x: number, z: number, radius: number, strength: number, heading?: number): void
    }
    /** Small lights of the scene (lamps, windows, fires). */
    lights: {
      /**
       * A lamp shines at (x, y, z) this frame — call every frame it is on. In rooms the quality level
       * gives the few that matter most where the camera looks a real light (`render.lamps`): warm light
       * on the furniture, the people, the floor and the walls, fading out by `reach` blocks. `intensity`
       * is about 1 for a lamp in the evening.
       */
      add(x: number, y: number, z: number, color: THREE.Color, intensity: number, reach: number): void
      /** How many lamps get a real light (0: none — a plugin paints its own pools of light instead). */
      readonly max: number
      /**
       * A coloured surface that is not made of blocks (a room's wall, its floor): lamps' light bounces
       * off it onto what stands near (`fx.gi.lamps`). A box in world blocks (min inclusive, max
       * exclusive) and its colour; returns how to take it away.
       */
      reflect(box: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }, color: THREE.Color): () => void
    }
    /** What shiny things mirror. */
    reflections: {
      /**
       * The camera is in a room whose inside is this box (world blocks): things of metal, glaze and glass in it
       * mirror the room — the engine takes a picture of it from its middle (`fx.reflections`) and corrects it for
       * where each thing stands. Returns how to say the room was left (the picture is freed).
       */
      room(box: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }): () => void
    }
  }

  textures: {
    /** Add a procedural texture pattern usable from `textures.json5` (`pattern: 'name'`). */
    pattern(name: string, fn: PatternFn): void
  }
}

export function createRenderApi(ctx: ApiContext): RenderApi {
  const { game, track } = ctx
  const weather = createWeatherLook(game, track)
  // what the plugin switched on in the engine is switched off with it, once however often it was set
  const undone = new Set<string>()
  const once = (what: string, undo: () => void) => {
    if (undone.has(what)) return
    undone.add(what)
    track(undo)
  }
  /** Whom the plugin gave the camera to last. */
  let followed: Entity | null = null
  /** What the plugin has in the scene, and how the engine forgets it. */
  const added = new Map<THREE.Object3D, () => void>()
  return {
    render: {
      three: THREE,
      scene: game.renderer.scene,
      camera: createCameraView(game.renderer.iso, track),
      stylize: (material, opts) => game.renderer.stylize(material, opts),
      snapshot: () => game.renderer.picture(),
      shake: (amplitude, seconds) => {
        if (game.engineConfig.camera.shake > 0) game.renderer.iso.shake(amplitude * game.engineConfig.camera.shake, seconds)
      },
      setZoom: (zoom) => {
        const c = game.engineConfig.camera
        game.config.set('engine', 'camera.zoom', Math.min(c.maxZoom, Math.max(c.minZoom, zoom)))
      },
      get pixelsPerBlock() {
        return game.renderer.pixelsPerBlock
      },
      inView: (x, y, z, r) => game.renderer.inView(x, y, z, r),
      scatter: (things) => {
        const field = game.renderer.sighting.scatters.add(things)
        const free = field.dispose.bind(field)
        field.dispose = track(free)
        return field
      },
      get shadeByAlpha() {
        const { pipeline, hdr } = game.renderer
        return pipeline === 'hdr' && !!hdr?.readsShare
      },
      get vegetationDensity() {
        return game.engineConfig.render.vegetation.density
      },
      get grassDensity() {
        return game.engineConfig.render.vegetation.grass
      },
      follow: (entity) => {
        game.camera.follow = entity
        if (entity) game.camera.placed = true
        followed = entity
        once('follow', () => {
          if (game.camera.follow === followed) game.camera.follow = null
        })
      },
      blockSurface: (blockId, rects, y, opts) => {
        const block = game.blocks.get(blockId)
        const mesh = game.renderer.createBlockSurface(blockId, rects, y, opts?.transparent ?? !!block?.transparent, opts?.cull, opts?.depth, opts?.edge)
        game.renderer.scene.add(mesh)
        const free = track(() => {
          mesh.removeFromParent()
          mesh.geometry.dispose()
        })
        // out of the scene it is over (`BlockSurfaces` keeps it no longer either)
        mesh.addEventListener('removed', free)
        return mesh
      },
      material: (id, size = 256) => shared(game.materialTextures.get(id, size)),
      add: (obj, opts) => {
        game.renderer.scene.add(obj)
        const uncull = opts?.cull ? game.viewCulled.add(obj) : undefined
        if (added.has(obj)) return obj // (put back)
        const forget = track(() => {
          uncull?.()
          if (!added.delete(obj)) return // `remove`: the plugin's alone
          obj.removeFromParent()
          // (the object's own way of freeing itself first, then everything in it)
          ;(obj.userData.dispose as (() => void) | undefined)?.()
          obj.userData.dispose = undefined
          release(obj)
        })
        added.set(obj, forget)
        return obj
      },
      remove: (obj) => {
        obj.removeFromParent()
        const forget = added.get(obj)
        added.delete(obj)
        forget?.()
      },
      models: {
        voxel: (id, opts) => game.modelLibrary.createVoxel(id, opts),
        skinned: (view) => (view.userData.skinned as SkinnedAnim | undefined) ?? null,
        instanced: (id, places, opts) => game.modelLibrary.createInstanced(id, places, opts),
        still: (things) => game.modelLibrary.createStill(things),
        rig: (id, opts) =>
          opts?.skin && game.modelLibrary.skinned.has(opts.skin) ? game.modelLibrary.skinned.create(opts.skin) : game.modelLibrary.createRig(id, opts),
        dissolve: dissolver(track),
        info: (id) => game.modelLibrary.info(id),
        preload: (ids) => game.modelLibrary.preload(ids),
        chimneys: (id) => game.modelLibrary.chimneysOf(id),
        meshParts: (id, light) => game.modelLibrary.meshParts(id, light).then((parts) => (parts?.map && shared(parts.map), parts)),
        solid: (model) => solidOf(game.modelLibrary, model),
        eachFace: (fn) => game.modelLibrary.eachFace(fn),
        eachEyes: (fn) => game.modelLibrary.skinned.eachEyes(fn),
      },
      views: {
        afterPose: (fn) => {
          const callbacks = game.renderer.entityRenderer.posed
          callbacks.add(fn)
          return track(() => void callbacks.delete(fn))
        },
        refresh: (e) => game.renderer.entityRenderer.refresh(e),
        tilt: (e, part, x, z) => game.renderer.entityRenderer.tilt(e, part, x, z),
        turn: (e, part, x, y, z) => game.renderer.entityRenderer.turn(e, part, x, y, z),
        offset: (e, x, y, z, roll, tall, size) => game.renderer.entityRenderer.offset(e, x, y, z, roll, tall, size),
        expect: (models) => {
          const { expected } = game.renderer.entityRenderer
          for (const m of models) expected.add(m)
          track(() => models.forEach((m) => expected.delete(m)))
        },
        prop: (model, opts) => {
          const { props } = game.renderer.entityRenderer
          const p: Prop = {
            model: opts?.above ? ({ ...model, above: opts.above } as SawnSpec) : model,
            x: 0,
            y: 0,
            z: 0,
            rotY: 0,
            lean: { part: null, x: 0, z: 0 },
            size: 1,
            tall: 1,
          }
          props.add(p)
          return Object.assign(p, { drop: () => void props.delete(p) })
        },
        handTo: (prop, taker) => game.renderer.entityRenderer.handTo(prop, taker),
        leaveTo: (e, taker) => game.renderer.entityRenderer.leaveTo(e, taker),
        setModel: (e, model) => {
          // a plain assignment would not put a new component into the ECS queries (nothing would draw it)
          if (e.model) {
            e.model = model
            game.renderer.entityRenderer.refresh(e)
          } else game.entities.world.addComponent(e, 'model', model)
        },
        setLit: (e, k) => game.renderer.setLit(e, k),
      },
      ground: {
        lift: (x, z, y) => game.renderer.groundLift(x, z, y),
        shade: (x, y, z, radius, opacity) => game.renderer.entityRenderer.shade(x, y, z, radius, opacity),
        get version() {
          return game.renderer.ground.version
        },
        addTreads: (boards) => {
          // (the plugin's steps go with it, whether or not it took them away itself)
          return track(game.renderer.entityRenderer.footSurfaces.add(boards))
        },
        flatten: (id, cells, over = 0) => {
          ctx.mine('Flat ground', id)
          once(`flat:${id}`, () => game.renderer.flatten(id, null, 0))
          game.renderer.flatten(id, cells, over)
        },
        snowBuries: (x, z) => game.renderer.cover.snowBuries(x, z),
        get snowVersion() {
          return game.renderer.cover.snowVersion
        },
        snowDepth: (x, z) => game.renderer.snowDepthAt(x, z),
        puddleAt: (x, z) => game.renderer.ground.puddle(x, z),
        lawnShade: (x, z) => game.renderer.cover.lawnShade(x, z),
        lawnColor: (block, shade, out) => game.renderer.cover.lawnColor(block, shade, out),
        layer: (id, layer) => {
          ctx.mine('Ground layer', id)
          if (layer) once(`layer:${id}`, () => game.renderer.cover.setLayer(id, null))
          game.renderer.cover.setLayer(
            id,
            layer && {
              map: layer.map,
              paint: layer.paint && { block: layer.paint.block, color: layer.paint.color, on: game.blocks.resolve(layer.paint.on).map((b) => b.id) },
              snowThin: layer.snow?.thin,
              snowClear: layer.snow?.clear,
              dry: layer.dry,
              bare: layer.bare,
              litter: layer.litter,
              gradual: layer.gradual,
            },
          )
        },
        layerChanged: (id) => game.renderer.cover.layerChanged(id),
      },
      weather: {
        set: (c) => weather.set(c),
        daylight: (hours) => weather.daylight(hours),
        shedSnow: (x, z, radius, ago) => {
          const u = game.renderer.uniforms
          return shedSnow(u.weather.uSnowShed.value, x, z, radius, u.style.uTime.value, u.weather.uSnowBack.value, ago)
        },
        bareOfSnow: () => {
          const u = game.renderer.uniforms
          return bareSpots(u.weather.uSnowShed.value, u.style.uTime.value, u.weather.uSnowBack.value)
        },
        dryUnder: (place) => {
          once('dry', () => keepDry(game.renderer.uniforms, null))
          keepDry(game.renderer.uniforms, place)
        },
        snowBack: () => void game.renderer.uniforms.weather.uSnowShed.value.fill(0),
        get detail() {
          return game.renderer.uniforms.weather.uWeatherDetail.value
        },
        get drawsMist() {
          return game.renderer.drawsMist
        },
        mistPools: (map) => weather.mistPools(map),
        wind: (strength) => weather.wind(strength),
        gust: (x, z) =>
          gustGain(
            gustAt(x, z, game.renderer.uniforms.style.uTime.value, game.renderer.uniforms.style.uGust.value),
            game.renderer.uniforms.style.uGust.value[3],
          ),
        lean: (x, z, rotY, y, out) => {
          const { uTime, uGust, uWind } = game.renderer.uniforms.style
          plantLean(x, z, rotY, y, uTime.value, uGust.value, uWind.value, out)
        },
        direction: WIND_DIR,
        get noon(): readonly [number, number] {
          const az = (game.engineConfig.light.sunAzimuth * Math.PI) / 180
          return [Math.sin(az), Math.cos(az)]
        },
      },
      water: {
        surfaceAt: (x, z) => game.world.waterY(x, z),
        setCharacter: (map) => {
          if (map) once('water:character', () => game.renderer.water.setCharacter(null))
          game.renderer.water.setCharacter(map)
        },
        setContact: (contact) => {
          if (contact) once('water:contact', () => game.renderer.water.setContact(null))
          game.renderer.water.setContact(contact)
        },
        impulse: (x, z, radius, strength, heading) => {
          if (game.renderer.chunks === game.renderer.island) game.renderer.water.impulse(x, z, radius, strength, heading)
        },
      },
      lights: {
        add: (x, y, z, c, intensity, reach) => game.renderer.lamps.add(x, y, z, c.r, c.g, c.b, intensity, reach),
        get max() {
          return game.engineConfig.render.lamps.lights
        },
        reflect: (box, color) => track(game.renderer.gi.lamps.reflect(box, color)),
      },
      reflections: {
        room: (box) => track(game.renderer.lighting.reflections.room(box)),
      },
    },
    textures: {
      pattern: (name: string, fn: PatternFn) => {
        const patterns = game.renderer.atlas.patterns
        if (patterns.has(name)) throw new Error(`Texture pattern "${name}" already exists`)
        patterns.set(name, fn)
        game.scheduleAtlas()
        track(() => {
          patterns.delete(name)
          game.scheduleAtlas()
        })
      },
    },
  }
}
