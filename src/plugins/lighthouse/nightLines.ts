/** What is said on the night of the lighthouse that depends on the island: who is there, what the player chose, the weather. */
import { t, type PluginApi } from '@sdk'
import type { Saved } from './defs'

/** Efim's answers: to what he was first told, and to those who give him something (his own things have words of their own). */
const REPLY: Record<string, string> = { welcome: 'lh.s.f3_night.re_welcome', late: 'lh.s.f3_night.re_late' }
const GREETING: Record<string, string> = { welcome: 'lh.s.f3_night.welcome', late: 'lh.s.f3_night.late' }
const THANKS = ['lh.s.f3_night.thanks.1', 'lh.s.f3_night.thanks.2', 'lh.s.f3_night.thanks.3']

/** Names for the script's lines (an empty one passes its line over), and whose voice the speakers have. */
export function linesFor(api: PluginApi, saved: Saved, speakers: readonly string[], here: number, boat: boolean) {
  const bond = api.services.find('villagers:bond')
  const guests = api.findRegistry('lighthouse:guests')?.all() ?? []
  const names = { player: api.session.player || t('друг'), island: api.session.name }
  const weather = api.services.find('weather:forecast')?.current()
  const greeting = saved.story.choices.greeting ?? ''
  const vars: Record<string, string> = {
    open: t(here ? 'lh.s.f3_night.open' : 'lh.s.f3_night.few', names),
    weather: weather && weather.precipitation !== 'none' ? t('lh.s.f3_night.weather') : '',
    greeting: t(GREETING[greeting] ?? 'lh.s.f3_night.home', names),
    reply: t(REPLY[greeting] ?? 'lh.s.f3_night.re_home', names),
    boat: t(boat ? 'lh.s.f3_night.boat' : 'lh.s.f3_night.nobody'),
    him: boat ? t('lh.s.f3_night.him') : '',
    asked: here ? t('lh.s.f3_night.asked') : '',
    rest: here > speakers.length ? t('lh.s.f3_night.rest') : '',
    afar: Object.values(saved.guests).includes('writes') ? t('lh.s.f3_night.afar') : '',
  }
  const cast: Record<string, { name?: string; voice?: number; speed?: number }> = {}
  for (const i of [1, 2, 3]) {
    const id = speakers[i - 1]
    const guest = guests.find((g) => g.villager === id)
    vars[`g${i}`] = id ? t(guest?.gives ?? 'lh.n.any', names) : ''
    vars[`e${i}`] = id ? t(guest?.thanks ?? THANKS[i - 1]!, names) : ''
    const name = id && bond?.def(id)?.name
    if (id && name) cast[`g${i}`] = { name, ...bond.voice(id) }
  }
  return { vars, cast }
}
