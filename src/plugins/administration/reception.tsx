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
        {props.out && <div style={{ fontSize: '13px', marginBottom: '8px' }}>{t('ad.away')}</div>}
        <OfficeWindow api={api} desk={desk} first={first} />
      </>
    )
  const scene = api.services.find('cutscene:talk')
  return (
    <>
      <div style={{ marginBottom: '12px' }}>
        <ui.Dialogue
          speaker={t('ad.kapa.who')}
          {...line}
          typeSpeed={props.typeSpeed}
          onBlip={(i, s) => voiceBlip(api, props.voicePitch, i, s)}
          onTyping={(on) => scene?.typing(on)}
          onLine={(s) => scene?.line(s)}
        />
      </div>
      <OfficeWindow api={api} desk={desk} first={first} tall={TALL} onTab={(tab) => setLine(say(`ad.kapa.tab.${tab}`))} />
    </>
  )
}

/** In a talk her words take some of the window's height (what the papers have: shares of the screen's, %). */
const TALL = 50
