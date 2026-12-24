/**
 * What every unit test file starts with. The files share workers (`isolate: false`), so what one test
 * leaves behind the next one meets: the language goes back to Russian after each test, whether it passed
 * or not (spies and stubbed globals are put back by `restoreMocks` and `unstubGlobals` in vite.config.ts).
 */
import { afterEach } from 'vitest'
import { setLocale } from '../src/engine/i18n/i18n'

afterEach(() => setLocale('ru'))
