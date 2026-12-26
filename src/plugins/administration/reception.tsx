/** The office's window as one opens it at the desk: Капа says a word or two over it, or, while she is out, the papers alone. */
import { type PluginApi, t, ui, useState, voiceBlip } from '@sdk'
import type { Desk } from './index'
import { OfficeWindow, type Tab } from './ui'

type Hours = 'morning' | 'day' | 'evening' | 'night'
/** How many ways she has to say hello, by the time of day. */
const HELLOS: Record<Hours, number> = { morning: 2, day: 3, evening: 2, night: 2 }

export const partOfDay = (hour: number): Hours => (hour < 5 || hour >= 22 ? 'night' : hour < 11 ? 'morning' : hour < 18 ? 'day' : 'evening')

/** What she says to the visitor who comes in at this hour; `n`: how many times she has been asked today and before. */
export function hello(hour: number, n: number): string {
  const part = partOfDay(hour)
  return `ad.kapa.${part}.${(n % HELLOS[part]) + 1}`
}

/** What she says as one turns to a page: of what is on it, or of its being closed yet, or all done. */
export function pageLine(tab: Tab, desk: Pick<Desk, 'state' | 'next' | 'catalog' | 'buildingsLevel'>): string {
  const other =
    tab === 'buildings' ? desk.state.value.level < desk.buildingsLevel : tab === 'catalog' ? !desk.catalog().length : tab === 'growth' && !desk.next()
  return `ad.kapa.tab.${tab}${other ? '.other' : ''}`
}

export function Reception(props: {
  api: PluginApi
  desk: Desk
  first: Tab
  /** Капа is at the desk and is asked. */
  talk: boolean
  /** Whether the desk stands empty (else one only looks something up). */
  out: boolean
  /** Which hello it is. */
  turn: number
  voicePitch: number
  typeSpeed: number
}) {
  const { api, desk, first } = props
  const [talk] = useState(props.talk)
  const say = (key: string) => t(key, { player: api.session.player || t('ad.friend') })
  const [line, setLine] = ui.useLine(() => say(hello(api.time.hour, props.turn)))
  if (!talk)
    return (
      <>
        <ui.Heading>{t('ad.title')}</ui.Heading>
        {props.out && <p class="cl-ad-none">{t('ad.away')}</p>}
        <OfficeWindow api={api} desk={desk} first={first} />
      </>
    )
  const scene = api.services.find('cutscene:talk')
  return (
    <div class="cl-column">
      <ui.Dialogue
        speaker={t('ad.kapa.who')}
        {...line}
        typeSpeed={props.typeSpeed}
        onBlip={(i, s) => (voiceBlip(api, props.voicePitch, i, s), scene?.letter(i, s))}
        onTyping={(on) => scene?.typing(on)}
        onLine={(s) => scene?.line(s)}
      />
      <OfficeWindow api={api} desk={desk} first={first} onTab={(tab) => setLine(say(pageLine(tab, desk)))} onSay={setLine} />
    </div>
  )
}
