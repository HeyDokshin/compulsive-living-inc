import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as sdk from '../../src/sdk'
import { SRC } from './sources'

/**
 * What mods may import from '@sdk'. Adding is fine (add it here); taking something away or renaming
 * it breaks mods: then SDK_VERSION goes up and docs/06-modding.md says what changed.
 */
const PUBLIC = [
  'Dye',
  'FinishMaterials',
  'ClothSchema',
  'FinishSchema',
  'GLANCE_REACH',
  'WAITS_FOR_BODY',
  'UI_PATTERNS',
  'PATCHES',
  'MOST_LASHES',
  'MOST_MARKS',
  'colorGap',
  'WEAR',
  'VIEW_MODES',
  'nextView',
  'PATTERN_GRID',
  'encodePattern',
  'decodePattern',
  'isOwnPattern',
  'patternUrl',
  'dyePalette',
  'qualities',
  'restingEyes',
  'sameFinish',
  'finishBackground',
  'Fragment',
  'JSON5',
  'PAD_BACK',
  'PAD_CONFIRM',
  'PLACE_KINDS',
  'PlaceFinder',
  'SDK_VERSION',
  'bankLean',
  'bankOut',
  'bankRun',
  'batch',
  'clearOfLand',
  'computed',
  'daySeed',
  'deepMerge',
  'definePlugin',
  'downloadFile',
  'effect',
  'findPath',
  'h',
  'hash01',
  'have',
  'islandMap',
  'jitter',
  'leafSheet',
  'lineWalkable',
  'locale',
  'localeTag',
  'formatLongDate',
  'formatNumber',
  'formatTime',
  'sayDay',
  'sayDays',
  'matches',
  'moveCell',
  'nearDrop',
  'phrase',
  'pickDaily',
  'plan',
  'registerStrings',
  'regrow',
  'regrowPlot',
  'ringSearch',
  'stalk',
  'seededRandom',
  'signal',
  't',
  'tn',
  'tally',
  'ui',
  'useCallback',
  'useComputed',
  'useEffect',
  'useMemo',
  'useRef',
  'useSignal',
  'useState',
  'voiceBlip',
  'voiceLine',
  'waterCharacter',
  'waterCharacterSteps',
  'sampleWaterFlow',
  'z',
]

describe('public SDK', () => {
  it('exports exactly the documented names', () => {
    expect(Object.keys(sdk).sort()).toEqual([...PUBLIC].sort())
  })
  it.each(['docs/en/modding-reference.md', 'docs/06-modding.md'])('%s names every one of them', (guide) => {
    // (what is exported, not what a sentence elsewhere happens to say: names stand in backticks, `name` or `name(…)`)
    const text = readFileSync(resolve(SRC, '..', guide), 'utf8')
    expect(PUBLIC.filter((name) => !new RegExp(`\`${name}(\\(.*?\\))?\``).test(text))).toEqual([])
  })
  it('holds nothing of the game itself: src/sdk is one file and takes nothing from src/shared', () => {
    expect(readdirSync(resolve(SRC, 'sdk'))).toEqual(['index.ts'])
    expect(readFileSync(resolve(SRC, 'sdk/index.ts'), 'utf8')).not.toMatch(/shared\//)
  })
  it('offers the UI components mods use', () => {
    expect(Object.keys(sdk.ui)).toEqual(expect.arrayContaining(['AsyncIcon', 'Button', 'Choices', 'Dialogue', 'Grid', 'ItemSlot', 'Key', 'Pill']))
  })
})
