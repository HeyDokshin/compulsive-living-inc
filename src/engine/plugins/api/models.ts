import type * as THREE from 'three'
import type { Game } from '../../Game'
import type { Cloth } from '../../items/finish'
import type { BuildLimits, FaceAllows } from '../../models/build'
import { tellOldPerson } from '../../models/oldPerson'
import { breadthOf, type Breadth } from '../../models/breadth'
import type { EyeSlot } from '../../models/skinnedTypes'
import { lookOf, type SkinnedAnim } from '../../models/SkinnedLibrary'
import type { StillThing } from '../../models/still'
import type { TogetherThing } from '../../models/together'
import { solidOf, type Solid } from '../../models/thingFaces'
import { dissolver } from '../../render/dissolve'
import { shared } from '../../render/release'
import type { Entity } from '../../types'

/** Models by id, as objects for the scene (`render.models`). */
export interface ModelsApi {
  /** A model from the `models` registry as a three.js object (appears when loaded). Not added to the scene.
   * `weather`: snow lies on it, rain wets it and lamps light it, as they do an entity standing outdoors. `far`: the light copy of a `made` one or a fish, for where it is seen from far away. */
  voxel(
    id: string,
    opts?: { finish?: Cloth; scale?: number; palette?: Record<string, string>; shadow?: boolean; weather?: boolean; far?: boolean },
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
   * before it is turned; `paint` shows a thing in one colour, as the shape of one that is not here. `material`: all of
   * them in one draw with this material of yours, by shape and colour alone, each corner with the number of its thing
   * (attribute `thing`): to move them in the shader. `light`: drawn by their light copies (fewer triangles), where they
   * have such: for a crowd of them. Not added to the scene; call `obj.userData.dispose()` when you throw it away. */
  still(things: readonly StillThing[], opts?: { material?: THREE.Material; light?: boolean }): THREE.Object3D
  /** Many rigs or models (`rig`, `voxel`) that are moved by themselves, drawn together: a draw per material, however many
   * there are. Go on moving them and their parts as before (they must be in the scene): they are only no longer drawn one
   * by one. `paint`: one of them in this one colour. Add the returned object to the scene as it is, unmoved; call
   * `obj.userData.dispose()` when you throw it away. */
  together(things: readonly TogetherThing[]): THREE.Object3D
  /** The animations of a skinned glTF character's view (`character`, or an entity's with a `skinned` model), or null for other views
   * (or while the file loads: then the clips it is asked for start once it is there). */
  skinned(view: THREE.Object3D): SkinnedAnim | null
  /** A rig from the `rigs` registry as a three.js object; its parts are child groups named after them
   * (`obj.getObjectByName('wingL')`) — rotate those to animate. Not added to the scene. */
  rig(
    id: string,
    opts?: {
      scale?: number
      palette?: Record<string, string>
      parts?: Record<string, string>
    },
  ): THREE.Object3D
  /** A character from the `models` registry (an entry with `skinned`) as a three.js object, empty until its file is there;
   * `skinned(obj)` animates it. One that stands in a room: `views.place`; else call its `update(dt)` every frame and
   * `dispose()` when you throw it away. `palette` and `clothing` dye it, by the channels its model has; `head`: another's
   * head on it (one of `headsFor`); `build`, `marks` and `face`: as in an entity's `model`. */
  character(id: string, opts?: Partial<Pick<NonNullable<Entity['model']>, 'head' | 'palette' | 'clothing' | 'build' | 'marks' | 'face'>>): THREE.Object3D
  /** Draw so much of a thing that stands in the scene (1: all, 0: none), the rest gone in fine holes: a wall that goes from
   * before the player. Ask when the share changes, not every frame; its materials stay shared with others. */
  dissolve(thing: THREE.Object3D, share: number): void
  /** Before a thing goes for the first time: its look with holes is made in the background, and this resolves when `dissolve`
   * can begin without a stutter. For what goes while the player looks (someone furry takes a third of a second to make). */
  readyToDissolve(thing: THREE.Object3D): Promise<void>
  /** Where smoke leaves a model (`smoke` in its def: chimney tops), in blocks from where it stands, before it is
   * turned; none for other models, and none until the model has loaded. The same array every call. */
  chimneys(id: string): ReadonlyArray<{ readonly x: number; readonly y: number; readonly z: number }>
  /** Size (voxels), origin (from its least corner) and scale of a model — to hold, lay down or attach it precisely. */
  info(id: string): Promise<{ size: [number, number, number]; pivot: [number, number, number]; scale: number } | null>
  /** How much room a character takes as it stands (half, blocks): `side` to its sides with its arms, `front` before and
   * behind it; more for one of a larger `scale`. Null for what is no skinned character. */
  breadth(model: Pick<NonNullable<Entity['model']>, 'shape' | 'ref' | 'scale'>): Breadth | null
  /** Skinned characters whose heads the body of this one takes (`model.head`) with no seam to be seen, its own not among them. */
  headsFor(id: string): string[]
  /** What of the face on this skinned character's head can be another than its model's: the size of its `eyes`, its `lashes` and
   * `brows` (`model.face`), what is drawn on its cheeks (`marks`), and `pale`, a mark of the colour `skin` that takes its blush
   * away. What it does not allow is not drawn. Null for what is no skinned character. */
  faceAllows(id: string): FaceAllows | null
  /** How far an entity's own `build` and `face` go from what this skinned character's model has; what is further is held at the end. Null for what is none. */
  buildLimits(id: string): BuildLimits | null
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
  /** The eyes and mouth of every skinned character in the scene — to blink, look and talk with (`slot.pose`). */
  eachEyes(fn: (slot: EyeSlot) => void): void
}

export const createModelsApi = (game: Game, track: (undo: () => void) => () => void): ModelsApi => ({
  voxel: (id, opts) => game.modelLibrary.createVoxel(id, opts),
  skinned: (view) => (view.userData.skinned as SkinnedAnim | undefined) ?? null,
  instanced: (id, places, opts) => game.modelLibrary.createInstanced(id, places, opts),
  still: (things, opts) => game.modelLibrary.createStill(things, opts),
  together: (things) => game.modelLibrary.createTogether(things),
  rig: (id, opts) => {
    tellOldPerson({ ref: id, ...opts })
    return game.modelLibrary.createRig(id, opts)
  },
  character: (id, opts) => game.modelLibrary.skinned.create(id, lookOf(opts)),
  ...dissolver(track, (thing) => game.renderer.warmUp(game.engineConfig.title.maxWait, thing)),
  info: (id) => game.modelLibrary.info(id),
  breadth: (model) => {
    const wide = model.shape === 'skinned' && model.ref ? game.modelLibrary.skinned.wide(model.ref) : null
    return wide && breadthOf(wide, model.scale ?? 1)
  },
  headsFor: (id) => game.modelLibrary.skinned.headsFor(id),
  faceAllows: (id) => game.modelLibrary.skinned.faceAllows(id),
  buildLimits: (id) => game.modelLibrary.skinned.buildLimits(id),
  preload: (ids) => game.modelLibrary.preload(ids),
  chimneys: (id) => game.modelLibrary.chimneysOf(id),
  meshParts: (id, light) => game.modelLibrary.meshParts(id, light).then((parts) => (parts?.map && shared(parts.map), parts)),
  solid: (model) => solidOf(game.modelLibrary, model),
  eachEyes: (fn) => game.modelLibrary.skinned.eachEyes(fn),
})
