/**
 * Public modding / plugin SDK. Plugins import ONLY from '@sdk'.
 *
 *   import { definePlugin, z } from '@sdk'
 *   export default definePlugin({ id: 'my_mod', setup(api) { ... } })
 *
 * Extend the shared type maps with module augmentation:
 *
 *   declare module '@sdk' {
 *     interface Components { spin: { speed: number } }
 *     interface GameEvents { 'my_mod:thing': { id: string } }
 *   }
 */
import type { PluginApi } from '../engine/plugins/PluginApi'
import type { PluginDefinition } from '../engine/plugins/PluginManager'

export { z } from 'zod'
export type { PluginApi } from '../engine/plugins/PluginApi'
export type { PluginMeta } from '../engine/plugins/PluginManager'
export type { RegistryEntry, RegistryView, RegistryChange } from '../engine/registry/Registry'
export type { PluginSystemDef as SystemDef } from '../engine/loop/Scheduler'
export type { Dispose } from '../engine/util/disposables'
export type { Hold, HoldOptions } from '../engine/control/Holds'
export type { CameraView } from '../engine/plugins/api/camera'
export type { RoomBounds } from '../engine/render/roomFrame'
export type { BackdropKey } from '../engine/render/RoomBackdrop'
export type { CameraShot } from '../engine/render/IsoCamera'
export { VIEW_MODES, nextView } from '../engine/render/viewModes'
export type { ViewMode } from '../engine/render/viewModes'
export type { EntityQuery, EntityOf } from '../engine/plugins/api/entityQuery'
export type { Solid } from '../engine/models/thingFaces'
export type { EyeSlot, HandSpot } from '../engine/models/skinnedTypes'
export { WAITS_FOR_BODY } from '../engine/models/dealing'
export { GLANCE_REACH } from '../engine/models/motion'
export { restingEyes } from '../engine/render/skinFace'
export type { EyePose } from '../engine/render/skinFace'
export type {
  Components,
  Entity,
  Transform,
  ModelSpec,
  BlockDef,
  PrefabDef,
  CommandDef,
  CommandContext,
  Registries,
  GameEvents,
  GameHooks,
  Phase,
  TickPhase,
  TickContext,
  Services,
} from '../engine/types'
export type { ItemDef } from '../engine/items/defs'
export { have, matches, plan, tally, type HasTag, type Ingredient } from '../engine/items/recipes'
export { hash01, pickDaily } from '../engine/util/daily'
export { seededRandom, daySeed } from '../engine/util/random'
export type { IslandRandom } from '../engine/util/RandomStreams'
export type { Deed, DeedReport } from '../engine/deeds/Deeds'
export { regrow, regrowPlot } from '../engine/world/plot'
export type { InteractionButton, InteractionDef, InteractionContext } from '../engine/interact/Interactions'
export type { HudLayout, UiSlot, WindowDef } from '../engine/ui/UiHost'
export type { Notice } from '../engine/ui/notices'
export { PAD_BACK, PAD_CONFIRM } from '../engine/ui/padNav'
export type { UiPattern, OwnPattern, Pattern } from '../engine/ui/patterns'
export type { ModelDef, RigDef } from '../engine/models/defs'
export { PATCHES, WEAR, type Patch, type WearSlot } from '../engine/models/defs'
export { MOST_LASHES, type BuildLimits, type FaceAllows } from '../engine/models/build'
export { MOST_MARKS } from '../engine/models/marks'
export type { MarkDef } from '../engine/models/markDefs'
export { colorGap } from '../engine/models/skinDye'
export type { SkinnedAnim } from '../engine/models/SkinnedLibrary'
export type { ModInfo } from '../engine/mods/ModManager'
export type { OptionDef } from '../engine/session/options'
export type { SaverDef } from '../engine/save/SaveService'
export type { SoundDef, SynthLayer } from '../engine/audio/defs'
export type { LoopHandle, NoteOptions } from '../engine/audio/Audio'
export type { ParticleDef } from '../engine/fx/defs'
export type { Fits, Site, SiteMark, SiteSpec } from '../engine/world/Placement'
export type { VoxelHit } from '../engine/world/pick'
export { formatLongDate, formatTime } from '../engine/time/calendar'
export type { GameDate, Season } from '../engine/time/calendar'
export type { LightState } from '../engine/render/dayCycle'

// UI toolkit for plugins: Preact + signals + the game's components.
export { h, Fragment, type ComponentChildren, type ComponentType } from 'preact'
export { useState, useEffect, useMemo, useRef, useCallback } from 'preact/hooks'
export { signal, computed, effect, batch, useSignal, useComputed, type Signal, type ReadonlySignal } from '@preact/signals'
export * as ui from '../engine/ui/components'
export type { EngineConfig, WorldConfig } from '../engine/engineConfig'
export type { WorldGenStep, WorldGenContext } from '../engine/world/WorldGen'
export type { TextureDef, PatternFn, PatternContext } from '../engine/render/textures'
export type { StyleOptions } from '../engine/render/style'
export type { NodeKit } from '../engine/render/nodes/kit'
export type { SurfaceRect } from '../engine/render/Renderer'

export type Plugin = PluginDefinition<PluginApi>

/** Identity helper that gives full typing to a plugin definition. */
export function definePlugin(def: Plugin): Plugin {
  return def
}

/**
 * A character's voice at a letter of their line (call it from `ui.Dialogue`'s `onBlip`): the syllable
 * it starts, a plain note or nothing, as the player has it in the settings (the `voices` plugin).
 * Without a line — one short sound.
 */
export function voiceBlip(api: PluginApi, pitch: number, at = 1, text = ''): void {
  const say = api.services.find('voices:say')
  if (say) return say.letter(pitch, at, text)
  if (at % 2 === 0) return
  api.audio.note({ wave: 'triangle', freq: pitch * (0.85 + Math.random() * 0.35), duration: 0.045, gain: 0.05, attack: 0.004, bus: 'ui' })
}

/** For text shown all at once (a letter or a greeting). The caller owns the stop function. */
export function voiceLine(api: PluginApi, pitch: number, speed: number, line: string, done?: () => void): () => void {
  const text = line.replace(/\[[a-z]+\]\s*/g, '').trim()
  let i = 0
  const timer = setInterval(() => {
    if (/\p{L}/u.test(text[i] ?? '')) voiceBlip(api, pitch, i, text)
    if (++i >= text.length) {
      clearInterval(timer)
      done?.()
    }
  }, speed * 1000)
  return () => clearInterval(timer)
}

// Pure helpers plugins share.
export { downloadFile } from '../engine/ui/files'
export { deepMerge } from '../engine/util/objects'
export { default as JSON5 } from 'json5'
export { SDK_VERSION } from '../engine/version'
export { leafSheet, stalk, type SheetSpec } from '../engine/models/sheet'
export { nearDrop, ringSearch } from '../engine/world/siteRules'
export { waterCharacter, waterCharacterSteps, sampleWaterFlow, type WaterCharacter, type WaterFlow, type WaterObstacle } from '../engine/render/waterCharacter'
export type { WaterContact } from '../engine/render/waterField'
export { islandMap, jitter, PLACE_KINDS, PlaceFinder, type IslandMap, type Place, type PlaceKind, type WaterKind } from '../engine/world/places'
export { findPath, lineWalkable, type Cell, type PathOptions } from '../engine/world/path'
export { sayDay, sayDays } from '../engine/i18n/days'
export { formatNumber, locale, localeTag, phrase, registerStrings, t, tn, type Locale } from '../engine/i18n/i18n'
export type { PathSpec } from '../engine/world/WalkService'
export { bankLean, bankOut, bankRun, clearOfLand, type BankLean, type BankRun, type LandCells } from '../engine/world/land/bank'
export type { People, WalkRules, Walking } from '../engine/world/land/walk'
export { ClothSchema, Dye, FinishSchema, qualities, sameFinish, finishBackground, type Cloth, type Finish } from '../engine/items/finish'
export { UI_PATTERNS, PATTERN_GRID, encodePattern, decodePattern, isOwnPattern, patternUrl } from '../engine/ui/patterns'
export { FinishMaterials } from '../engine/models/finishMaterial'
export { dyePalette } from '../engine/items/finish'
/** A stack dragged from one cell onto another (pockets, a chest): it moves, tops the stack up, or the two swap. */
export { moveCell, type Cell as StackCell } from '../engine/items/cells'
