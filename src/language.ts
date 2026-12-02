/**
 * The player's language, set before the plugins load: tables they build when their modules load
 * (tab names, button labels) are already in it. The game sets it again on boot, with the mods' texts.
 */
import { defaultLocale, setLocale } from './engine/i18n'
import { loadUserSettings } from './engine/session/settings'
import { contentFiles } from './dataFiles'

setLocale(loadUserSettings().language || defaultLocale(), contentFiles)
