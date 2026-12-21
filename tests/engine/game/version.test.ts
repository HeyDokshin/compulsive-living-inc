import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GAME_VERSION } from '../../../src/engine/version'

describe('version', () => {
  it('the game (title screen, saves) says the same version as the package', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string }
    expect(GAME_VERSION).toBe(pkg.version)
  })
})
