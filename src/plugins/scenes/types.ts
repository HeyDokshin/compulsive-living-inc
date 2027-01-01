/** What the scenes plugin offers others: playing a script, casting it, the player's tasks in it. */
import type { Entity, PluginApi, RegistryEntry, Signal } from '@sdk'
import type { Place } from '@shared/place'
import type { Cast, Script } from './script'
import type { Links } from './weave'

export type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
/** Someone in a scene: an entity, or a character a room put there itself (the shopkeeper). */
export type Target = Entity | Obj

export interface TaskContext {
  api: PluginApi
  player: Entity
  /** The cast member the step names (`who`), if any. */
  who: Target | null
  /** Notes a task keeps between checks (reset for each task step). */
  mem: Record<string, number>
  /** Seconds since the last check. */
  dt: number
}

/** Something the player does by themselves during a scene. */
export interface SceneTask {
  /** Called once when the task starts (note where things are). */
  start?(ctx: TaskContext): void
  /** Done yet? Checked every frame. */
  check(ctx: TaskContext): boolean
}

export interface SceneTaskEntry extends RegistryEntry, SceneTask {}

export interface PlayOptions {
  /** Who plays whom (cast keys of the script); `player` is always the player. */
  actors?: Record<string, Target>
  /** Named cells for walks and looks. */
  spots?: Record<string, { x: number; z: number }>
  /**
   * What the script's `run` steps do; a promise makes the scene wait for it. A skipped scene waits no longer, but what
   * was begun goes on: whoever plays the scene puts things right when it ends.
   */
  actions?: Record<string, () => void | Promise<void>>
  /** Tasks of this scene only (besides the `scenes:tasks` registry). */
  tasks?: Record<string, SceneTask>
  /** Of a part played by whoever is there (a neighbour): what is theirs, over what the script says of it (their voice). */
  cast?: Record<string, Partial<Cast>>
  /** Names for lines: `{player}` and `{island}` are always there. */
  vars?: Record<string, string>
  /** The player may skip the scene (default true). */
  skippable?: boolean
  /** The scene playing now is skipped for this one. */
  interrupt?: boolean
}

/** Something to tell the player when they are free: what, and by whom. */
export interface News {
  /** What kind of news it is (`topics` of the config say which kind comes first), and its place among its own. */
  topic: string
  order?: number
  /** Who tells it: all that one teller has to say is told at once. Their links are `<pack>:<teller>` of `scenes:links`. */
  teller: string
  /** The cast key the teller has in the script (default: `teller`). */
  as?: string
  script: string
  /** The same news told again before its turn takes the place of the first (default: the script's id). */
  key?: string
  /** What it is about, in the player's language, for the words that join it with others. */
  facts?: {
    /** A name in small letters («береговая тропа»). Without one it isn't counted among the news. */
    what?: string
    /** It is about something finished. */
    done?: boolean
    /** The camera goes there while it is told. */
    place?: Place
  }
  /** Names for the lines; a function is asked when its turn comes, and told how many other pieces are told with it. */
  vars?: Record<string, string> | ((others: number) => Record<string, string>)
  /** Who plays whom, what the steps do: asked when its turn comes. null: there is nothing to tell any more. */
  stage?: () => Omit<PlayOptions, 'vars' | 'interrupt'> | null
}

/** How a scene ended. */
export interface SceneEnd {
  /** Not all of it was seen. */
  skipped: boolean
  /** To its last step; skipped by the player; cut short by another scene; or it could not be played (no script, nothing to tell, an error). */
  how: 'played' | 'skipped' | 'interrupted' | 'failed'
}

export interface Scenes {
  /**
   * Play a script; resolves when it ends. It begins
   * when the scene playing now is over; several asked for at once play one by one. For what the player asks for
   * themselves: `interrupt` skips the scene playing now (a task it gave, which they left).
   * If the plugins are unloaded meanwhile (another island is loaded), it never resolves.
   */
  play(id: string, opts?: PlayOptions): Promise<SceneEnd>
  /**
   * Tell the player some news outdoors, once they have been free for a little. All that one teller has to say by then is
   * one performance: they come once, open with how much there is to tell, go from one piece to the next and say goodbye
   * once. Resolves like `play` when it has been told (or there was nothing to tell any more). Not saved: whoever tells
   * keeps what was not told yet, and gives rewards before, not after.
   */
  tell(news: News): Promise<SceneEnd>
  /** Id of the scene playing now (null: none); `scenes:told` for several pieces of news in one. */
  readonly current: Signal<string | null>
  skip(): void
}

/** Someone who comes when a scene has a part for them and nobody plays it. */
export interface SceneActorEntry extends RegistryEntry {
  /** The cast key they answer to. */
  role: string
  come(): Promise<Target | null>
}

declare module '@sdk' {
  interface Registries {
    'scenes:actors': SceneActorEntry
    'scenes:links': Links
    'scenes:scripts': Script
    'scenes:tasks': SceneTaskEntry
  }
  interface Services {
    'scenes:play': Scenes
  }
  interface GameEvents {
    /** A scene started / ended (`skipped` when the player skipped it). Of news told as one (`scenes:told`), `scripts` names each piece. */
    'scenes:started': { id: string; scripts?: string[] }
    'scenes:ended': { id: string; skipped: boolean }
    /** The player did what a scene asked (a task id). */
    'scenes:taskDone': { scene: string; task: string }
  }
}
