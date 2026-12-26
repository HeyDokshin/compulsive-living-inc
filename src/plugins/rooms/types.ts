/** What a room's owner asks the rooms kit for, and what the kit keeps of a room it draws. */
import type { Finish, PluginApi } from '@sdk'
import type { RoomBox, Side } from './shell'
import type { StairLine, Cell } from './stairs'
import type { SunNow } from './windowSun'
import type { Config, Lanterns } from './config'
import type { LitTop, Pool } from './pools'
import type { Maker } from './make'

/** A surface: a procedural material (`materials` registry) tinted with a color. */
export interface Surface {
  finish?: Finish
  material: string
  color: string
}

export interface ShellLook {
  wall: Surface
  /** Panelling on the lower part of the walls (null: wallpaper down to the baseboard). */
  wainscot: (Surface & { height: number }) | null
  floor: Surface
  /** Baseboards, cornices, frames, sills, wall tops. */
  trim: Surface
  door: Surface
  curtain: Surface | null
  mat: Surface
}

export interface ShellSpec {
  box: RoomBox
  /** Y of the floor surface the room stands on. */
  floorY: number
  /** Wall height above the floor. */
  height: number
  /** The windows' sill above the floor, where the room's own furniture sets it (default: the kit's `sill`). */
  sill?: number
  doors: ReadonlyArray<{ x: number; z: number }>
  windows: ReadonlyArray<{ x: number; z: number }>
  look: ShellLook
  /** A floor surface per cell (e.g. carpets of a museum hall), default `look.floor`. */
  floorAt?: (x: number, z: number) => Surface | null
  /** Built-in furniture standing on cells: plinths and pedestals, counters — a body with a moulded
   * base and a top that overhangs a little (neighbouring cells join into one piece). */
  builtIns?: ReadonlyArray<BuiltIn>
  /** Stairs up along a wall, and openings in the floor with stairs going down. */
  flights?: ReadonlyArray<Flight>
  wells?: ReadonlyArray<Well>
  /** What the floor lies on, seen from the side: a thin slab, or footings this deep. */
  foundation?: { surface: Surface; depth: number }
  /** Wall lamps besides those by the windows (cells of the wall ring). */
  lamps?: ReadonlyArray<Cell>
  /** Slats of the blinds over the windows (none by default): they stripe the sun's patch. */
  blinds?: number
  /** Below the ground: the hour outside makes no difference, the lamps are always lit. */
  underground?: boolean
  /** Its own light after dark, for a room its lamps don't reach across (default: the kit's `nightAmbient` and `nightWarm`):
   * how bright the ambient light is (1 = as it comes) and how far its color turns to the lamps' (0…1). */
  night?: { ambient: number; warm: number }
  /** Its own air at any hour (a dim blue aquarium, a warm glasshouse): the light everywhere turns to `color` by `tint` (0…1);
   * how bright it is and how much of the sun is left (1 = as they come). */
  mood?: { color: string; tint: number; ambient?: number; sun?: number }
  /** A tent over the same cells instead of walls: `look`, `windows` and `lamps` are not drawn; the first of `doors` is the way in. */
  tent?: TentForm
  /** What dresses it: a set of the registry `rooms:dressing`. */
  dressing?: RoomDressing
}

/** What makes a tent this one's; the rest (poles, ropes, the grass round it) is the kit's `tent`. */
export interface TentForm {
  /** Its stripes: their colour, and the one between them that its ends are of too. */
  cloth: readonly [string, string]
  /** The sheet on the ground. */
  ground?: Surface
}

export interface RoomDressing {
  /** One set, or several together. */
  set: string | readonly string[]
  /** Everything of the set up to this level (default 1); `Shell.dress` changes it. */
  level?: number
  /** Its own light for its lanterns. */
  light?: Partial<Lanterns>
  /** Lamplight after dark besides that under the lanterns, from the room's corner. */
  pools?: readonly Pool[]
  /** What it falls on besides the floor: counters, tables. */
  tops?: readonly LitTop[]
}

export interface StairLook {
  body: Surface
  tread: Surface
  rail: Surface
}

export interface Flight extends StairLine {
  /** Where it ends: a cell more, after the last of `cells`, is its landing. */
  height: number
  /** The side panelled to the floor, or open under the steps. */
  closed: boolean
  look: StairLook
}

export interface Well extends StairLine {
  /** Blocks down per cell. */
  slope: number
  look: StairLook
}

export interface BuiltIn {
  cells: ReadonlyArray<{ x: number; z: number }>
  body: Surface
  top: Surface
  /** Top height above the floor. */
  height: number
}

export interface Shell {
  /** Room lights on (lamps glow, the room is warm at night) or off. */
  setLights(on: boolean): void
  /** Curtains drawn across the windows (they glide; the light on the floor fades) or open. */
  setCurtains(closed: boolean): void
  /** Dress it as at this level of its set (a shop that grew). */
  dress(level: number): void
  /** Is this wall cut low towards the camera now: what the room's owner has standing against it, tall, goes with it. */
  low(side: Side): boolean
  dispose(): void
}

export interface RoomsKit {
  /** Draw a room's shell (until `dispose`). */
  build(spec: ShellSpec): Shell
  /** Such a room, and what stands in it, will be gone into some time: made ready to be drawn while the player is outside. */
  rehearse(spec: ShellSpec, furniture: ReadonlyArray<{ ref: string; palette?: Record<string, string> }>): void
  /** In a room that is a tent: how high the cloth hangs over what reaches from x0 to x1 (world), at its lowest. */
  underCloth(box: RoomBox, x0: number, x1: number): number
}

export type Three = PluginApi['render']['three']
export type Obj = InstanceType<Three['Object3D']>
export type Material = InstanceType<Three['Material']>
export type Color = InstanceType<Three['Color']>

/** Small pictures painted once, shared by every room. */
export interface Textures {
  round: InstanceType<Three['CanvasTexture']>
  sky: InstanceType<Three['CanvasTexture']>
  stars: InstanceType<Three['CanvasTexture']>
  rain: InstanceType<Three['CanvasTexture']>
  pool: InstanceType<Three['CanvasTexture']>
  beam: InstanceType<Three['CanvasTexture']>
  glow: InstanceType<Three['CanvasTexture']>
  mote: InstanceType<Three['CanvasTexture']>
}

/** The hour as every room sees it. */
export interface Now {
  /** Seconds the rooms are drawn for, and the yaw the camera turns towards (degrees). */
  time: number
  yaw: number
  /** The sky outside, the light that comes in (its strength with it), how grey the day is (1: not), night and rain (0…1). */
  sky: Color
  light: Color
  grey: number
  night: number
  rain: number
  /** How strongly the wind blows (0 none, 1 a breeze). */
  wind: number
  sun: SunNow
}

/** A room as it is being drawn. */
export interface DrawnRoom {
  api: PluginApi
  cfg: Config
  T: Three
  tex: Textures
  spec: ShellSpec
  root: Obj
  make: Maker
  /** Put its own things into the picture and take them out (a rehearsed room is never in it). */
  add<X extends Obj>(obj: X): X
  remove(obj: Obj): void
}

/** A drawn room, from frame to frame. */
export interface Drawn {
  setCurtains(closed: boolean): void
  /** `on`: the room's lights are. */
  update(now: Now, dt: number, on: boolean): void
}
