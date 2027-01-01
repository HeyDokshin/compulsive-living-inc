/** Game build version written into saves. */
export const GAME_VERSION = '0.100.0'

/** Version of the modding SDK. Goes up when a change breaks existing mods. */
export const SDK_VERSION = 5
/**
 * The oldest SDK a mod with code may be made for: below it most of what a mod calls is no longer there. One for SDK 4
 * without people of its own works as it did; one with people written for the old rig loads too, and is told of them (`models/oldPerson.ts`).
 */
export const MIN_SDK_VERSION = 4
