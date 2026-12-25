import type { SaverDef } from '../../save/SaveService'
import { moonFull, type GameDate, type Season } from '../../time/calendar'
import type { ApiContext } from './context'

/** The island being played: its clock, its names, its saves. */
export interface SessionApi {
  /** The game clock. Listen to `time:hour`, `time:day` (also replayed for missed days), `time:season`. */
  time: {
    now(): GameDate
    readonly hour: number
    /**
     * The hour of light: what the clock would read if the sun rose at 6 and set at 18. Ask it, not `hour`, for what
     * follows the sun (stars, fireflies, the colours of dusk): sunrise and sunset move with the weather and the season.
     */
    readonly sunHour: number
    readonly dayIndex: number
    readonly season: Season
    /**
     * The season a day was or will be in, by its `dayIndex`: `season` is today's, and `time:day` tells of days gone by
     * too (yesterday's growth, the days one was away).
     */
    seasonOn(dayIndex: number): Season
    /** How full the moon is on the island's date (0 new … 1 full). */
    readonly moon: number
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

  /** The island being played. */
  session: {
    /** The island's name. */
    readonly name: string
    /** The player's name ('' = not given). */
    readonly player: string
    rename(names: { name?: string; player?: string }): void
  }

  /** Put this plugin's own state into saves (entities and voxels are saved by the engine). */
  save: {
    /**
     * `save()` returns plain data; `load(data)` gets it back before `start()` runs.
     * Raise `version` when the data shape changes and add the step from the version before to `migrations`
     * (`{ 1: (old) => new }`): old data goes through every step in turn. `schema` checks what is loaded. Data
     * that fails to load is not lost: it stays in the save as it was, and the player is told.
     */
    register<T>(def: SaverDef<T>, name?: string): void
    /** True when this session was restored from a save (skip first-time setup in `start`). */
    readonly loaded: boolean
    /**
     * True when the loaded save had data for this plugin. False on a new island — and on an older
     * save made before the plugin existed: that's the moment to set the island up for it. False too when the
     * data was there but could not be read: look whether your entities already stand before placing them.
     */
    readonly hasData: boolean
    saveNow(): Promise<void>
  }
}

export function createSessionApi(ctx: ApiContext): SessionApi {
  const { game, owner, track } = ctx
  return {
    time: {
      now: () => game.time.now(),
      get hour() {
        return game.time.now().hour
      },
      get sunHour() {
        return game.engineConfig.light.time
      },
      get dayIndex() {
        return game.time.now().dayIndex
      },
      get season() {
        return game.time.now().season
      },
      seasonOn: (dayIndex) => game.time.seasonOn(dayIndex),
      get moon() {
        return moonFull(game.time.now().ms)
      },
      shift: (ms) => game.time.shift(ms),
      setDate: (y, m, d) => game.time.setDate(y, m, d),
      claim: (key) => game.time.claim(ctx.mine('Claim', key)),
      claimed: (key) => game.time.claimed(key),
    },
    session: {
      get name() {
        return game.sessions.session.name
      },
      get player() {
        return game.sessions.session.player
      },
      rename: (names) => void Object.assign(game.sessions.session, names),
    },
    save: {
      register: (d: SaverDef, name?: string) => void track(game.sessions.saves.register(name ? `${owner}:${name}` : owner, d, owner)),
      get loaded() {
        return game.sessions.session.loaded
      },
      get hasData() {
        return game.sessions.saves.hasLoaded(owner)
      },
      saveNow: () => game.sessions.save().then(() => undefined),
    },
  }
}
