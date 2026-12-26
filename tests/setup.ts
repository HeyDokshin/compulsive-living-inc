/**
 * What every unit test file starts with. The files share workers (`isolate: false`), so what one test
 * leaves behind the next one meets: the language goes back to Russian after each test, whether it passed
 * or not (spies and stubbed globals are put back by `restoreMocks` and `unstubGlobals` in vite.config.ts).
 */
import { afterEach, vi } from 'vitest'
import { setLocale } from '../src/engine/i18n/i18n'

afterEach(() => setLocale('ru'))
// (`unstubGlobals` puts them back before a test, so what the last test of a file stubbed would meet the next file's `beforeAll`)
vi.unstubAllGlobals()
