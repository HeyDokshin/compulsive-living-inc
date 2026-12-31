/** What a skinned character is loaded into, and what its view plays. */
import type { AnimationClip, InstancedBufferGeometry, Material, Object3D, Quaternion, Vector3 } from 'three'
import type { ModelDef } from './defs'
import type { GaitOwn } from './gaitLayer'
import type { Neck } from './neckCut'
import type { Halves } from './otherHead'
import type { Headroom } from './headroom'
import type { Overlay } from './moves'
import type { PictureSet } from './pictures'
import type { Fist } from './fist'
import type { Spread } from './hands'
import type { FootGround, FootLanding, FootSpot, Sole } from './footPlacement'
import type { Steps } from './skinnedTemplate'
import type { Hanging } from './softParts'
import type { FurLayers } from './skinFur'
import type { EyePose, SkinFace } from '../render/skinFace'

/** Where a hand takes hold in the world, and which way the handle runs there, to the side of the thumb (a unit). Read every frame: change it in place. */
export interface HandSpot {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
}

/** Played on a skinned character's view (`view.userData.skinned`). Names are roles of the model's `clips` or clips' own names. */
export interface SkinnedAnim {
  /** Roles and clip names this character can play. */
  readonly names: readonly string[]
  has(name: string): boolean
  /** How long a clip or move lasts (seconds); null if there is none. */
  seconds(name: string): number | null
  /** When a move takes effect (the axe lands, the fingers close), seconds from its start; 0 if it has no such moment. */
  hit(name: string): number
  /** Loop a clip (blending over from what plays now); `rate` speeds it up or slows it down. */
  loop(name: string, rate?: number): boolean
  /** Play a clip or a move once over the loop, then go back to the loop. False: it has none, or its file is still on its way (then it is made if that comes soon). */
  once(name: string, rate?: number): boolean
  /**
   * The time of this one-shot is up: if it still plays, it leaves. A character out of the picture stands still, and
   * would make it when next seen.
   */
  rest(name: string): void
  /**
   * Idle, walk and run blended for a biped moving at `speed` (1 = walking pace). `ground`: how fast it
   * really goes (blocks/s), which the steps keep to; without it, as fast as the clip was made for. `back`: backwards.
   */
  gait(speed: number, ground?: number, back?: boolean): void
  /** From now on goes, sits, holds on and looks as `other` was last told to (its own file is still on its way). */
  mimic(other: SkinnedAnim): void
  /** Something to glance toward while idle, in world space. Null resumes idle glances. */
  gaze(target: Readonly<{ x: number; y: number; z: number }> | null): void
  /**
   * The head turned so many degrees to its own left and up, instead of glancing about by itself (someone it talks to);
   * null: by itself again. Whoever sets it moves it smoothly.
   */
  head(turn: number | null, up?: number): void
  /** Both hands on something in front, over whatever else plays. `back`: it walks backwards. */
  grab(on: boolean, back?: boolean): void
  /**
   * The hands on something in the world, whatever else plays: they come to it, stay on it and leave it (null) smoothly.
   * A hand on its spot follows it at once, and goes over to another given in its place in one frame: to put it
   * elsewhere, pass null and wait out the blend (`Blending.blend`) first.
   * A move that needs the hands takes them off for as long as it lasts; a nod or a look about does not.
   */
  hands(left: HandSpot | null, right: HandSpot | null): void
  /** How far each palm is from its spot now (blocks); Infinity without one. */
  readonly handGap: readonly [left: number, right: number]
  /** What the hands hit gives back: the move stands still for `hold` seconds and the arms shake about `degrees`, calming down. */
  jar(degrees: number, hold: number): void
  /** The soles slide along with the body instead of standing where they stepped (a skid, ice). */
  slide(on: boolean): void
  /** How high its hips are over its feet as it sits (blocks; the same however tall its own `build` makes it): so far under a seat it is put. 0 while its file loads. */
  readonly seat: number
  /** How tired one is (0…1): the back bent, the head down, over whatever else plays. */
  tire(share: number): void
  /** Something gladdens it (0…1): whoever has a tail wags it. Wears off by itself in 2.5 s. */
  glad(share: number): void
  /** Whether something is in the right hand. */
  readonly holding: boolean
  /** Told of every step its feet take on the ground given to `update`. */
  landed: FootLanding | null
  /** Where its feet are on that ground, left and right (the same objects every frame); null: nowhere (far off, in the air, in a seat). */
  readonly soles: readonly [FootSpot, FootSpot] | null
  /** Advance the animation (called by the renderer for the characters of entities and for those `views.place` was told of; for a view of your own, by you). `far`: too small to see every frame of it. */
  update(dt: number, ground?: FootGround, far?: boolean): void
  /** Throw it away with its view (whoever calls `update` does so). */
  dispose(): void
}

/** The eyes and mouth of a skinned character in the scene. */
export interface EyeSlot {
  /** Its view (an entity's, or a model a plugin placed itself), facing +z. */
  readonly root: Object3D
  /** How high above its feet the eyes are (blocks). */
  readonly height: number
  /** What its head glances toward (world), if anything. */
  readonly gaze: Parameters<SkinnedAnim['gaze']>[0]
  /** What the face does: write here, it is drawn so from the next frame. */
  readonly pose: EyePose
}

/**
 * Turns laid over whatever else plays, each ten degrees or so of one thing: `hold` the arm of someone with a thing in the
 * hand, `grab` both on something in front, `breath` a breath in, `lean` into a turn to the left, `pitch` forward (speeding
 * up), `glance` a look to the left, `lift` the face turned up, `sway` the weight on the left leg, `jar` a blow felt in the
 * arms, `tired` the back bent and the head hanging, `waddle` all of the body over to the left with a step.
 */
export const LAYS = ['hold', 'grab', 'breath', 'lean', 'pitch', 'glance', 'lift', 'sway', 'jar', 'tired', 'waddle'] as const
export type Lay = (typeof LAYS)[number]

/**
 * How a body is covered. Each character gets materials of its own: three sends a material's uniforms only when it goes
 * over to another material, so of two characters sharing one the second would be drawn with the first one's face and
 * hair. (The program is one for all: `customProgramCacheKey`.)
 */
export interface Coat {
  /** The skin with this face on it; with `fur`, one layer of the fur over it. */
  make(face: SkinFace, fur?: FurLayers): Material
  /** Where fur grows on it; null: nowhere. */
  fur: InstancedBufferGeometry | null
}

export interface Template {
  /** The pictures it is drawn with. */
  pictures: PictureSet
  scene: Object3D
  /** What its bodies are covered with, by the material they have in `scene` (which is never drawn: see `Coat`). */
  coats?: Map<Material | Material[], Coat>
  /** A face for one character of this kind; `as`: with the colours of this one (dyed). */
  face?: (as?: NonNullable<ModelDef['skinned']>) => SkinFace
  clips: Map<string, AnimationClip>
  /** Scale bringing the file's model to `height` world units. */
  scale: number
  /** Of one with a `build.height`: so many times as tall as others of that model and `scale` (`sized` in `build.ts`). */
  height?: number
  /** Height of the lowest bind-pose geometry in model units, and of the eyes. */
  sole: number
  eyeLevel: number
  /** The bone the head turns on, and where it is in the bind pose (model units); none: a file with other names. */
  neck?: { bone: string; at: Vector3 }
  /** Where its head comes off, and the two sides once somebody has asked for one (null: it cannot be cut). */
  collar?: Neck
  halves?: Halves | null
  /**
   * What its moves with a hand in them are fitted to, how one is made for another's head (`room`), and what was made so, by whose
   * head it is; null: hands or a head that could not be measured.
   */
  fitted?: {
    room: Headroom
    moves: readonly string[]
    make(name: string, room: Headroom): AnimationClip
    under: Map<string, Map<string, AnimationClip>>
  } | null
  roles: Record<string, string>
  walkPace: number
  runPace: number
  /** The soles of the feet, left and right. */
  soles: readonly Sole[] | undefined
  /** How far up the body goes for the soles to stand on the ground when idle (the file's units; see `Steps.rise`). */
  idleRise: number
  /** The walk and the run over the ground (their strides in blocks). */
  walkSteps: Steps
  runSteps: Steps
  /** How its kind goes, over the clip of its walk. */
  gait?: GaitOwn
  /** Moves' moments of effect (seconds). */
  hits: Record<string, number>
  /** Moves (their clips' names) the upper body makes by itself while the legs walk. */
  uppers?: ReadonlySet<string>
  /** What is laid over the clips. */
  lays: Record<Lay, Overlay[]>
  /** The right arm standing: a loaded one swings about that, not all the way. */
  still?: Overlay[]
  /** The arms kept off a wide body while they hang. */
  arms?: Spread[]
  /** Ears, tail, bag, hem: bones that trail behind the body. */
  soft: Hanging[]
  /** Turns the hand so that what it holds stands upright, facing forward (standing, thing in hand). */
  grip: Quaternion
  /** The hands that close (a file whose hands could be measured); the palm turned up under a small thing; the arm let down with one that hangs. */
  fists?: { right?: Fist; left?: Fist }
  tray?: { turn: Overlay[]; grip: Quaternion }
  hang?: { turn: Overlay[]; grip: Quaternion }
}

/** How animations blend (`render.characters` in the engine config), seconds. */
export interface Blending {
  /** One animation into another. */
  blend: number
  /** The gait catching up with a change of speed. */
  gait: number
  /** How fast the idle clip plays, how deep one breathes (degrees of the chest) and seconds a breath takes. */
  idleRate: number
  breath: number
  breathEvery: number
  /** Degrees: leaning into a turn and with a change of pace, looking about and shifting one's weight when standing. */
  lean: number
  glance: number
  sway: number
  /** How much of its kind's own gait (`Template.gait`) there is (1: as made, 0: none). */
  manner: number
  /** How far ears, tails, bags and hems trail behind (1: as made, 0: not at all). */
  soft: number
  /** How much ears and tails do by themselves: twitch, wag (1: as made, 0: nothing; none without `soft`). */
  lively: number
  /** The wind on them now: where to and how hard (1: a light breeze; 0 in a room), and its gusts (seconds and wave: `gustAt`). */
  windX: number
  windZ: number
  windTime: number
  windWave: readonly number[]
}
