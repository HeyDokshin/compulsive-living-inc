import type { Finish } from '../../items/finish'
import type { FaceSlot } from '../../models/ModelLibrary'
import type { SkinnedAnim } from '../../models/SkinnedLibrary'
import type { StillThing } from '../../models/still'
import type { IsoCamera } from '../../render/IsoCamera'
import type { SurfaceRect } from '../../render/Renderer'
import { type StyleOptions, styleUniforms } from '../../render/style'
import type { SurfaceEdge } from '../../render/surfaceGrid'
import type { Tread } from '../../render/FootGround'
import { weatherUniforms } from '../../render/surfaceWeather'
import { terrainUniforms } from '../../render/terrainMaterial'
import type { PatternFn } from '../../render/textures'
import type { WaterCharacter } from '../../render/waterCharacter'
import type { WaterContact } from '../../render/waterField'
import { gustAt, gustGain } from '../../render/wind'
import type { Entity } from '../../types'
import * as THREE from 'three'
import type { ApiContext } from './context'

/** The picture: scene, models, the look of the ground, camera, textures. */
/** The maps the ground is drawn by (`api.render.ground.mask`). */
export type GroundMaskKind = 'wear' | 'shelter' | 'snowGone'
export interface GroundMask {
  sizeX: number
  sizeZ: number
  data: Uint8Array
}

export interface RenderApi {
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
    /** Shake the camera a little (amplitude in blocks, fading out over `seconds`). Respects the player's setting. */
    shake(amplitude: number, seconds: number): void
    /** Smoothly zoom the camera (clamped to the configured range). */
    setZoom(zoom: number): void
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
    /** Models by id, as objects for the scene. */
    models: {
      /** A voxel model from the `models` registry as a three.js object (appears when loaded). Not added to the scene. */
      voxel(id: string, opts?: { finish?: Finish; scale?: number; palette?: Record<string, string>; shadow?: boolean }): THREE.Object3D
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
      /** Size (voxels), origin and scale of a voxel model — to hold, lay down or attach it precisely. */
      info(id: string): Promise<{ size: [number, number, number]; pivot: [number, number, number]; scale: number } | null>
      /** Geometry (blocks, standing on y = 0) and picture of a `mesh` model, to draw in a way of your own
       * (dispose the geometry; the picture is shared); `light`: its light copy, if it has one. Null for other models. */
      meshParts(id: string, light?: boolean): Promise<{ geometry: THREE.BufferGeometry; map: THREE.Texture | null } | null>
      /**
       * Load these models ahead (a house's next levels): when an entity takes one on later it shows at once instead of
       * after its file loads. Unknown ids are skipped.
       */
      preload(ids: readonly string[]): Promise<void>
      /** Every drawn face of round rigs in the scene (heads whose model has a `face`) — to paint expressions. */
      eachFace(fn: (slot: FaceSlot) => void): void
    }
    /** What is drawn for an entity: its model and how it is posed. */
    views: {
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
       * Draw an entity this far from where it is (blocks; `roll`: turned over, radians — not for
       * `instanced` models) until changed; `x` null puts it back. Only the picture: the entity stays
       * where it is, can be used there and is saved there. Call each frame of an animation (a fruit
       * falling out of a tree); its blob shadow waits on the ground.
       */
      offset(entity: Entity, x: number | null, y?: number, z?: number, roll?: number): void
    }
    /** The drawn ground: what lies on it and how high it stands. */
    ground: {
      /**
       * How far the drawn ground lies above the blocks' tops at world (x, z), in blocks: the
       * ground's soft swells and the snow's slabs in winter (0 in rooms). Entities are drawn on it already; markers and
       * things a plugin draws itself on the ground add it.
       */
      lift(x: number, z: number): number
      /** Exact tops of steps drawn by a room; remove them when its shell is disposed. */
      addTreads(boards: readonly Tread[]): () => void
      /**
       * Island cells (x + z · sizeX) whose surface you draw yourself, a pier's deck: the ground doesn't swell
       * there and no snow lies on it, so what stands there stands on the block's top. `null` — none.
       */
      flatten(cells: ReadonlySet<number> | null): void
      /** How deep the snow lies at world (x, z) (blocks; 0 in rooms). */
      snowDepth(x: number, z: number): number
      /** Is a plant at world (x, z) wholly under the snow (a `stylize` one with `hideUnderSnow`: it need not be drawn)? */
      snowBuries(x: number, z: number): boolean
      /** Goes up when the snow comes to lie differently: ask `snowBuries` again. */
      readonly snowVersion: number
      /** How much rain water stands on flat ground at world (x, z): 0 = none … 1 = a puddle (none under snow). */
      puddleAt(x: number, z: number): number
      /**
       * A map of the island, a byte per column, that the ground is drawn by: `wear` — how trodden it is (paths),
       * `shelter` — where no rain or snow falls, `snowGone` — where the snow was cleared. `look` (for `wear`): the
       * block drawn on trodden ground, the blocks it shows on and its colour. Null takes the map away.
       */
      mask(kind: GroundMaskKind, map: GroundMask | null, look?: { block: string; on: string; color?: string }): void
      /** The map of this kind was written into: draw it anew. */
      maskChanged(kind: GroundMaskKind): void
    }
    /** What the weather does to the picture. */
    weather: {
      /** What the season lays on the island (each 0…1): snow on what faces up, ice on the water from the
       * banks, fallen leaves or petals in two colors (hex); `stars` — how bright the night sky shows in the water;
       * `wet` — rain soaked into the ground, standing in puddles (`wetOpen` — the same for sand, which dries
       * first, `wetShade` — for ground under crowns and by walls, which dries last), `rain` — how hard it rains into them now (may
       * pass 1), `frost` — rime on the ground and the grass;
       * `clouds` — how dark the shadows of passing clouds are; `overcast` — how grey the sky is: it mutes the colours; `mist` — a layer of mist over the
       * ground, thicker far away (only where `drawsMist`); `lawn` — the season's colour over grass and soil
       * (hex, multiplies their own; white: none). */
      set(c: {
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
      readonly detail: number
      /** Is `setCover`'s mist drawn at this quality? If not, draw your own. */
      readonly drawsMist: boolean
      /** How hard plants sway (1 = a light breeze). */
      wind(strength: number): void
      /** The gust passing over world (x, z) now: × the wind's strength (1 on average, less in a lull). What plants, water and fur sway by. */
      gust(x: number, z: number): number
    }
    /** The island water's surface. */
    water: {
      /**
       * What kind of water stands where on the island: a map from `waterCharacter()` (a pond is still, a river runs
       * to the sea, the sea rolls in). Without one all water looks like the sea; `null` removes it.
       */
      setCharacter(map: WaterCharacter | null): void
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
    }
  }

  textures: {
    /** Add a procedural texture pattern usable from `textures.json5` (`pattern: 'name'`). */
    pattern(name: string, fn: PatternFn): void
  }
}

const coverColor = new THREE.Color()

export function createRenderApi(ctx: ApiContext): RenderApi {
  const { game, track } = ctx
  return {
    render: {
      three: THREE,
      scene: game.renderer.scene,
      camera: game.renderer.iso,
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
      get vegetationDensity() {
        return game.engineConfig.render.vegetation.density
      },
      follow: (entity) => {
        game.camera.follow = entity
        if (entity) game.camera.placed = true
        track(() => {
          if (game.camera.follow === entity) game.camera.follow = null
        })
      },
      blockSurface: (blockId, rects, y, opts) => {
        const block = game.blocks.get(blockId)
        const mesh = game.renderer.createBlockSurface(blockId, rects, y, opts?.transparent ?? !!block?.transparent, opts?.cull, opts?.depth, opts?.edge)
        game.renderer.scene.add(mesh)
        track(() => {
          mesh.removeFromParent()
          mesh.geometry.dispose()
        })
        return mesh
      },
      material: (id, size = 256) => game.materialTextures.get(id, size),
      add: (obj) => {
        game.renderer.scene.add(obj)
        track(() => {
          obj.removeFromParent()
          ;(obj.userData.dispose as (() => void) | undefined)?.()
          obj.traverse((o) => {
            const g = (o as THREE.Mesh).geometry
            if (g && !g.userData.shared) g.dispose()
          })
        })
        return obj
      },
      models: {
        voxel: (id, opts) => game.modelLibrary.createVoxel(id, opts),
        skinned: (view) => (view.userData.skinned as SkinnedAnim | undefined) ?? null,
        instanced: (id, places, opts) => game.modelLibrary.createInstanced(id, places, opts),
        still: (things) => game.modelLibrary.createStill(things),
        rig: (id, opts) =>
          opts?.skin && game.modelLibrary.skinned.has(opts.skin) ? game.modelLibrary.skinned.create(opts.skin) : game.modelLibrary.createRig(id, opts),
        info: async (id) => {
          const m = await game.modelLibrary.getModel(id)
          if (!m) return null
          const [sx, , sz] = m.model.size
          return { size: m.model.size, pivot: m.def.pivot ?? [sx / 2, 0, sz / 2], scale: m.def.scale }
        },
        preload: (ids) => game.modelLibrary.preload(ids),
        meshParts: (id, light) => game.modelLibrary.meshParts(id, light),
        eachFace: (fn) => game.modelLibrary.eachFace(fn),
      },
      views: {
        refresh: (e) => game.renderer.entityRenderer.refresh(e),
        tilt: (e, part, x, z) => game.renderer.entityRenderer.tilt(e, part, x, z),
        offset: (e, x, y, z, roll) => game.renderer.entityRenderer.offset(e, x, y, z, roll),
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
        lift: (x, z) => game.renderer.groundLift(x, z),
        addTreads: (boards) => game.renderer.entityRenderer.footSurfaces.add(boards),
        flatten: (cells) => void (game.renderer.flat = cells),
        snowBuries: (x, z) => game.renderer.cover.snowBuries(x, z),
        get snowVersion() {
          return game.renderer.cover.snowVersion
        },
        snowDepth: (x, z) => game.renderer.snowDepthAt(x, z),
        puddleAt: (x, z) => game.renderer.puddleAt(x, z),
        mask: (kind, map, look) => {
          const cover = game.renderer.cover
          if (kind === 'wear') cover.setWear(map, look && { block: look.block, color: look.color, on: game.blocks.resolve(look.on).map((b) => b.id) })
          else if (kind === 'shelter') cover.setShelter(map)
          else cover.setSnowGone(map)
        },
        maskChanged: (kind) => {
          const cover = game.renderer.cover
          if (kind === 'wear') cover.wearChanged()
          else if (kind === 'shelter') cover.shelterChanged()
          else cover.snowGoneChanged()
        },
      },
      weather: {
        set: (c) => {
          const u = terrainUniforms
          if (c.snow !== undefined) u.uSnow.value = Math.max(0, Math.min(1, c.snow))
          if (c.ice !== undefined) u.uIce.value = Math.max(0, Math.min(1, c.ice))
          if (c.litter !== undefined) u.uLitter.value = Math.max(0, Math.min(1, c.litter))
          if (c.stars !== undefined) u.uStars.value = Math.max(0, Math.min(1, c.stars))
          if (c.wet !== undefined) u.uWetness.value = Math.max(0, Math.min(1, c.wet))
          if (c.wetOpen !== undefined) u.uWetOpen.value = Math.max(0, Math.min(1, c.wetOpen))
          if (c.wetShade !== undefined) u.uWetShade.value = Math.max(0, Math.min(1, c.wetShade))
          if (c.rain !== undefined) u.uRain.value = Math.max(0, c.rain)
          if (c.frost !== undefined) styleUniforms.uFrost.value = Math.max(0, Math.min(1, c.frost))
          if (c.cloudCover !== undefined) game.renderer.cloudCover = Math.max(0, Math.min(1, c.cloudCover))
          if (c.clouds !== undefined) game.renderer.clouds = Math.max(0, Math.min(1, c.clouds))
          if (c.overcast !== undefined) game.renderer.overcast = Math.max(0, Math.min(1, c.overcast))
          if (c.mist !== undefined) game.renderer.mist = Math.max(0, Math.min(1, c.mist))
          if (c.lawn !== undefined) coverColor.set(c.lawn).toArray(u.uLawnTint.value)
          if (c.litterColors) {
            const [a, b] = c.litterColors.map((h) => new THREE.Color(h))
            u.uLitterA.value = [a!.r, a!.g, a!.b]
            u.uLitterB.value = [b!.r, b!.g, b!.b]
          }
        },
        get detail() {
          return weatherUniforms.uWeatherDetail.value
        },
        get drawsMist() {
          return game.renderer.drawsMist
        },
        wind: (strength) => void (styleUniforms.uWind.value = strength),
        gust: (x, z) => gustGain(gustAt(x, z, styleUniforms.uTime.value, styleUniforms.uGust.value), styleUniforms.uGust.value[3]),
      },
      water: {
        setCharacter: (map) => game.renderer.water.setCharacter(map),
        setContact: (contact) => game.renderer.water.setContact(contact),
        impulse: (x, z, radius, strength, heading) => {
          if (game.renderer.chunks === game.renderer.island) game.renderer.water.impulse(x, z, radius, strength, heading)
        },
      },
      lights: {
        add: (x, y, z, c, intensity, reach) => game.renderer.lamps.add(x, y, z, c.r, c.g, c.b, intensity, reach),
        get max() {
          return game.engineConfig.render.lamps.lights
        },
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
