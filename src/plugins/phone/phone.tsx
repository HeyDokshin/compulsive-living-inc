/** The phone's screens: home (its apps), and the news behind the bell. */
import { formatLongDate, formatNumber, formatTime, type PluginApi, type RegistryView, type Signal, t, ui, useEffect, useState } from '@sdk'
import { pageStyle } from '@shared/pageStyle'
import type { PhoneApp } from './index'
import { PHONE_CSS } from './phoneCss'

export type Screen = 'home' | 'notices'

/** The phone's look (once per page). */
export const useStyle = pageStyle(PHONE_CSS)

/** Another look at the clock every second. */
function useTick(): void {
  const [, tick] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [])
}

export function Phone({ api, apps, screen }: { api: PluginApi; apps: RegistryView<PhoneApp>; screen: Signal<Screen> }) {
  useStyle()
  useTick()
  const now = api.time.now()
  const bells = api.services.find('economy:wallet')?.bells.value ?? null
  const leaves = api.services.find('quests:progress')?.points.value ?? null
  const at = screen.value
  return (
    <div class="cl-phone">
      <div class="cl-phone-bar">
        <div class="cl-phone-clock">{formatTime(now)}</div>
        <div class="cl-phone-date">{formatLongDate(now).join(' ')}</div>
        <div class="cl-phone-chips">
          {bells !== null && <ui.Coins value={bells} size={22} />}
          {leaves !== null && (
            <span>
              {formatNumber(leaves)}
              <ui.Icon name="leaf" size={22} />
            </span>
          )}
        </div>
        <Bell
          unread={api.ui.notices.value.filter((n) => !n.read).length}
          on={at === 'notices'}
          onClick={() => (screen.value = at === 'notices' ? 'home' : 'notices')}
        />
      </div>
      <div class="cl-phone-screen cl-fades" key={at}>
        {at === 'home' ? <Home api={api} apps={apps} /> : <Notices api={api} back={() => (screen.value = 'home')} />}
      </div>
    </div>
  )
}

/** How long ago, short. */
function ago(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000)
  if (min < 1) return t('сейчас')
  if (min < 60) return `${min} ${t('мин')}`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h} ${t('ч')}` : `${Math.floor(h / 24)} ${t('д')}`
}

const Count = ({ n }: { n: number }) => <span class="cl-phone-badge">{n > 99 ? '99+' : n}</span>

function Bell({ unread, on, onClick }: { unread: number; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      class="cl-phone-bell"
      data-pad-last
      data-news={unread > 0 || undefined}
      title={t('Уведомления')}
      aria-label={unread ? `${t('Уведомления')}, ${t('новых')}: ${unread}` : t('Уведомления')}
      aria-pressed={on}
      onClick={onClick}
    >
      <ui.Icon name="bell" size={28} />
      {unread > 0 && <Count n={unread} />}
    </button>
  )
}

/** All the news there is. What was new as the screen opened stays marked until it is left — then it's read. */
function Notices({ api, back }: { api: PluginApi; back: () => void }) {
  ui.useActions([{ button: 'back', label: t('Назад') }])
  const list = api.ui.notices.value
  useEffect(() => () => api.ui.readNotices(), [])
  ui.useActions([{ button: 'back', label: t('Назад') }])
  const now = Date.now()
  return (
    <>
      <div class="cl-phone-head">
        <button type="button" class="cl-phone-back" data-pad-last aria-label={t('Назад')} onClick={back}>
          <ui.Icon name="left" size={24} />
        </button>
        {t('Уведомления')}
      </div>
      {!list.length && <ui.Empty icon="bellOff">{t('Пока тихо. Письма, задания и достижения будут приходить сюда.')}</ui.Empty>}
      <div class="cl-notes">
        {list.map((n) => (
          <div key={n.key} class="cl-note" data-new={!n.read || undefined}>
            <span class="cl-note-icon">
              <ui.AnyIcon value={n.icon ?? 'bell'} size={32} />
            </span>
            <span class="cl-note-words">
              <span>
                <ui.Words>{n.text}</ui.Words>
              </span>
              <small>{ago(n.at, now)}</small>
            </span>
          </div>
        ))}
      </div>
    </>
  )
}

function Home({ api, apps }: { api: PluginApi; apps: RegistryView<PhoneApp> }) {
  ui.useActions([{ button: 'go', any: true, label: t('Открыть'), run: () => (document.activeElement as HTMLElement | null)?.click() }])
  const list = apps
    .all()
    .filter((a) => (a.open || (a.window && api.ui.hasWindow(a.window))) && (!a.waiting || a.waiting() > 0))
    .sort((a, b) => a.order - b.order)
  return (
    <div class="cl-phone-grid">
      {list.map((a) => (
        <button
          type="button"
          key={a.id}
          class="cl-phone-app"
          onClick={() => {
            if (a.open) {
              api.ui.close()
              a.open()
            } else if (a.window) api.ui.open(a.window)
          }}
        >
          <span class="cl-phone-tile" style={{ '--cl-app': a.color }}>
            <ui.AnyIcon value={a.icon} size={40} />
            {a.waiting && <Count n={a.waiting()} />}
          </span>
          <span>{t(a.name)}</span>
        </button>
      ))}
    </div>
  )
}

/** The dabs of colour on the small phone. */
const DABS = ['#ffd59e', '#b9e3c6', '#ffd0c2', '#c9e7ff', '#e3d4ff', '#ffe08a']

/** The way to the phone: itself, small, in the corner of the HUD, with how much news waits in it. */
export function PhoneButton({ api, title, onClick }: { api: PluginApi; title: string; onClick: () => void }) {
  useStyle()
  useTick()
  const glass = ui.useGlass()
  const unread = api.ui.notices.value.filter((n) => !n.read).length
  const label = unread ? `${title}: ${t('новых уведомлений')} — ${unread}` : title
  return (
    <button type="button" class="cl-phone-button" title={label} aria-label={label} data-unread={unread || undefined} onClick={onClick}>
      <span class="cl-phonebtn-body cl-lg" ref={glass}>
        <b>{formatTime(api.time.now())}</b>
        <span class="cl-phonebtn-apps">
          {DABS.map((c) => (
            <i key={c} style={{ '--cl-app': c }} />
          ))}
        </span>
      </span>
      {unread > 0 && <Count n={unread} />}
    </button>
  )
}
