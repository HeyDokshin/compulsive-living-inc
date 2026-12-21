import { describe, expect, it } from 'vitest'
import * as sdk from '../../src/sdk'

/**
 * What mods may import from '@sdk'. Adding is fine (add it here); taking something away or renaming
 * it breaks mods: then SDK_VERSION goes up and docs/06-modding.md says what changed.
 */
const PUBLIC = [
  'Dye',
  'FinishMaterials',
  'FinishSchema',
  'UI_PATTERNS',
  'dyePalette',
  'qualities',
  'sameFinish',
  'finishBackground',
  'Fragment',
  'JSON5',
  'PAD_BACK',
  'PAD_CONFIRM',
  'PLACE_KINDS',
  'PlaceFinder',
  'SDK_VERSION',
  'batch',
  'computed',
  'deepMerge',
  'definePlugin',
  'downloadFile',
  'effect',
  'findPath',
  'findLanding',
  'pierCells',
  'pierPoint',
  'h',
  'hash01',
  'have',
  'islandMap',
  'jitter',
  'lineWalkable',
  'locale',
  'matches',
  'nearDrop',
  'pickDaily',
  'plan',
  'registerStrings',
  'regrow',
  'ringSearch',
  'signal',
  't',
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
  'sampleWaterFlow',
  'fishGait',
  'fishStroke',
  'scaleSheen',
  'catchSpray',
  'z',
]

describe('public SDK', () => {
  it('exports exactly the documented names', () => {
    expect(Object.keys(sdk).sort()).toEqual([...PUBLIC].sort())
  })
  it('offers the UI components mods use', () => {
    expect(Object.keys(sdk.ui)).toEqual(expect.arrayContaining(['AsyncIcon', 'Button', 'Choices', 'Dialogue', 'Grid', 'ItemSlot', 'Key', 'Pill']))
  })
})
