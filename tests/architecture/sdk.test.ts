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

/** Game helpers that got into the SDK before src/shared was there; kept so that old mods load. The list only shrinks (with SDK_VERSION). */
const LEGACY = ['findLanding', 'pierCells', 'pierPoint', 'fishGait', 'fishStroke', 'scaleSheen', 'catchSpray']

describe('public SDK', () => {
  it('exports exactly the documented names', () => {
    expect(Object.keys(sdk).sort()).toEqual([...PUBLIC].sort())
  })
  it('holds nothing of the game itself: src/sdk is one file, and only the names old mods use come from src/shared', () => {
    expect(readdirSync(resolve(SRC, 'sdk'))).toEqual(['index.ts'])
    const source = readFileSync(resolve(SRC, 'sdk/index.ts'), 'utf8')
    const fromShared = [...source.matchAll(/export \{([^}]*)\} from '\.\.\/shared\/\w+'/g)].flatMap((m) =>
      m[1]!
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name && !name.startsWith('type ')),
    )
    expect(fromShared.sort()).toEqual([...LEGACY].sort())
  })
  it('offers the UI components mods use', () => {
    expect(Object.keys(sdk.ui)).toEqual(expect.arrayContaining(['AsyncIcon', 'Button', 'Choices', 'Dialogue', 'Grid', 'ItemSlot', 'Key', 'Pill']))
  })
})
