/** The phone's screens: home (apps), notifications (the bell), milestones. */
import { formatNumber, type PluginApi, type RegistryView, t, ui, useEffect, useState } from '@sdk'
import type { PhoneApp } from './index'

export type Screen = 'home' | 'notices' | 'milestones'

const CSS = `
.cl-phone { position: relative; isolation: isolate; width: min(310px, 86vw); height: min(500px, 70vh); margin: 0 0 110px 28px; display: flex; flex-direction: column;
  border-radius: 44px; padding: 14px; color: var(--sh-ink); font-family: var(--ui-font); background: var(--lg-pane-film); backdrop-filter: blur(var(--lg-pane-frost)) saturate(1.3); box-shadow: 0 20px 50px rgba(24, 28, 44, .22); }
.cl-ui[data-lglass] .cl-phone[data-glass] { background: none; backdrop-filter: none; }
.cl-phone::after { content: ''; position: absolute; inset: -8px; border: 1.5px solid var(--sh-line); border-radius: 52px; opacity: .75; pointer-events: none; }
.cl-phone-screen { animation: cl-phone-in .28s cubic-bezier(.3, 1.2, .5, 1); }
@keyframes cl-phone-in { from { transform: translateX(18px); opacity: 0 } to { transform: none; opacity: 1 } }
.cl-phone-bar { display: flex; justify-content: space-between; align-items: center; padding: 6px 12px 10px; font-size: 13px; font-weight: 800; }
.cl-phone-chips { display: flex; gap: 6px; }
.cl-phone-chip { padding: 3px 9px; border-radius: 999px; display: inline-flex; align-items: center; gap: 4px; background: var(--sh-well); font-size: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
.cl-phone-body { flex: 1; overflow-y: auto; padding: 6px 4px 4px; border-radius: 30px; background: var(--ui-bg-2); }
.cl-phone-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 8px; padding: 14px 6px; }
.cl-phone-app { display: flex; flex-direction: column; align-items: center; gap: 6px; background: none; border: none; cursor: pointer;
  font: inherit; color: inherit; padding: 4px; border-radius: 18px; }
.cl-phone-app:hover .cl-phone-tile, .cl-phone-app:focus-visible .cl-phone-tile { transform: scale(1.06); }
.cl-phone-tile { position: relative; width: 62px; height: 62px; display: grid; place-items: center; font-size: 30px;
  border-radius: 34%; transition: transform 0.15s ease; box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.07); }
.cl-phone-label { font-size: 12px; font-weight: 700; text-align: center; line-height: 1.15; }
.cl-phone-head { display: flex; align-items: center; gap: 8px; padding: 8px 10px 4px; font-weight: 800; font-size: 16px; }
.cl-phone-back { border: none; background: var(--sh-well); width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; cursor: pointer; color: inherit; }
.cl-ms { margin: 8px 6px; padding: 10px 12px; border-radius: 22px; background: var(--sh-well); }
.cl-ms-top { display: flex; gap: 10px; align-items: center; }
.cl-ms-icon { font-size: 24px; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 34%; background: rgba(255, 255, 255, .5); }
.cl-ms-name { font-weight: 800; font-size: 14px; }
.cl-ms-text { font-size: 12px; color: var(--ui-text-soft); }
.cl-ms-track { position: relative; height: 22px; margin: 10px 8px 2px; }
.cl-ms-line { position: absolute; left: 0; right: 0; top: 9px; height: 4px; border-radius: 2px; background: rgba(255, 255, 255, .75); }
.cl-ms-fill { position: absolute; left: 0; top: 9px; height: 4px; border-radius: 2px; background: var(--sh-accent); transition: width 0.4s ease; }
.cl-ms-dot { position: absolute; top: 3px; width: 16px; height: 16px; margin-left: -8px; border-radius: 50%; background: #d9d2cf;
  border: 3px solid #fff; box-sizing: border-box; }
.cl-ms-dot.done { background: #f2b84b; }
.cl-ms-foot { display: flex; justify-content: space-between; font-size: 11px; color: var(--ui-text-soft); font-weight: 700; }
/* the HUD's button: the phone in a glass frame, leaning in the top left corner */
.cl-phone-button { pointer-events: auto; border: 0; background: none; padding: 6px; cursor: pointer; }
.cl-phonebtn-body { display: block; padding: 6px 4px 6px 3px; border-radius: 16px; transform: rotate(5deg); transition: transform .25s cubic-bezier(.3, 1.4, .5, 1); }
.cl-phone-button:hover .cl-phonebtn-body { transform: rotate(2deg) translateY(-3px) scale(1.04); }
.cl-phonebtn-shot { position: relative; display: block; width: 60px; height: 91px; overflow: hidden; }
.cl-phonebtn-shot img { position: absolute; left: -44.23%; top: -13.92%; width: 192.31%; height: 126.58%; max-width: none; pointer-events: none; }

.cl-phone-button { position: relative; }
.cl-phonebtn-badge { position: absolute; top: 0; right: -4px; min-width: 22px; height: 22px; padding: 0 6px; box-sizing: border-box; border-radius: 11px;
  display: grid; place-items: center; background: #ef5a4c; color: #fff; font: 800 12px/1 var(--ui-font); box-shadow: 0 0 0 2px rgba(255, 255, 255, .85), 0 3px 8px rgba(0, 0, 0, .25);
  animation: cl-badge-in .35s cubic-bezier(.3, 1.6, .5, 1); }
@keyframes cl-badge-in { from { transform: scale(0) } to { transform: none } }
/* the bell: to the notifications */
.cl-phone-right { display: flex; align-items: center; gap: 8px; }
.cl-phone-bell { position: relative; width: 34px; height: 34px; border: 0; border-radius: 50%; display: grid; place-items: center; background: var(--sh-well); font-size: 17px; line-height: 1; cursor: pointer; color: inherit; }
.cl-phone-bell[aria-pressed='true'] { background: var(--sh-lit); }
.cl-phone-bell:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }
.cl-phone-bell .cl-phonebtn-badge { top: -5px; right: -6px; min-width: 18px; height: 18px; padding: 0 4px; font-size: 11px; }
.cl-ui[data-touch] .cl-phone-bell { width: 44px; height: 44px; }
.cl-notes-empty { padding: 48px 20px; text-align: center; color: var(--ui-text-soft); font-size: 13px; font-weight: 700; }
.cl-notes-empty .cl-ic { margin: 0 auto 8px; opacity: .6; }
/* the notifications */
.cl-notes { margin: 10px 6px 4px; display: flex; flex-direction: column; gap: 6px; }
.cl-note { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 18px; background: var(--sh-well); font-size: 12px; line-height: 1.3; }
.cl-note.new { background: var(--sh-lit); }
.cl-note-icon { flex: none; width: 32px; height: 32px; display: grid; place-items: center; border-radius: 34%; background: rgba(255, 255, 255, .5); }
.cl-note-time { margin-left: auto; flex: none; font-size: 10px; color: var(--ui-text-soft); font-weight: 700; }
.cl-phone-button:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 4px; }
`

/** The page the sheet was put into: once a page. */
let styledIn: Document | null = null
/** The phone's look (once per page). */
export function useStyle(): void {
  if (typeof document === 'undefined' || styledIn === document) return
  styledIn = document
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.appendChild(s)
}

export function Phone({ api, apps, screen }: { api: PluginApi; apps: RegistryView<PhoneApp>; screen: { value: Screen } }) {
  useStyle()
  const [, tick] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [])
  const now = api.time.now()
  const time = `${String(Math.floor(now.hour)).padStart(2, '0')}:${String(now.minute).padStart(2, '0')}`
  const bells = api.services.find('economy:wallet')?.bells.value ?? null
  const leaves = api.services.find('quests:progress')?.points.value ?? null
  return (
    <div class="cl-phone" ref={ui.useGlass(true)}>
      <div class="cl-phone-bar">
        <span>{time}</span>
        <span class="cl-phone-right">
          <span class="cl-phone-chips">
            {bells !== null && (
              <span class="cl-phone-chip">
                <ui.Icon name="coin" size={16} /> {formatNumber(bells)}
              </span>
            )}
            {leaves !== null && (
              <span class="cl-phone-chip">
                <ui.Icon name="leaf" size={16} /> {formatNumber(leaves)}
              </span>
            )}
          </span>
          <Bell
            unread={api.ui.notices.value.filter((n) => !n.read).length}
            on={screen.value === 'notices'}
            onClick={() => (screen.value = screen.value === 'notices' ? 'home' : 'notices')}
          />
        </span>
      </div>
      <div class="cl-phone-body">
        <div class="cl-phone-screen" key={screen.value}>
          {screen.value === 'home' && <Home api={api} apps={apps} screen={screen} />}
          {screen.value === 'notices' && <Notices api={api} back={() => (screen.value = 'home')} />}
          {screen.value === 'milestones' && <Milestones api={api} back={() => (screen.value = 'home')} />}
        </div>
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

function Bell({ unread, on, onClick }: { unread: number; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      class="cl-phone-bell"
      data-pad-last
      title={t('Уведомления')}
      aria-label={unread ? `${t('Уведомления')}, ${t('новых')}: ${unread}` : t('Уведомления')}
      aria-pressed={on}
      onClick={onClick}
    >
      <ui.Icon name="bell" size={20} />
      {unread > 0 && <span class="cl-phonebtn-badge">{unread > 99 ? '99+' : unread}</span>}
    </button>
  )
}

/** All the news there is. What was new as the screen opened stays marked until it is left — then it's read. */
function Notices({ api, back }: { api: PluginApi; back: () => void }) {
  const list = api.ui.notices.value
  const unread = list.filter((n) => !n.read).length
  useEffect(() => () => api.ui.readNotices(), [])
  const now = Date.now()
  return (
    <div>
      <div class="cl-phone-head">
        <button type="button" class="cl-phone-back" data-pad-last aria-label={t('Назад')} onClick={back}>
          <ui.Icon name="left" size={18} />
        </button>
        <span>{t('Уведомления')}</span>
        {unread > 0 && (
          <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--ui-text-soft)' }}>
            {t('новых')}: {unread}
          </span>
        )}
      </div>
      {!list.length && (
        <div class="cl-notes-empty">
          <ui.Icon name="bellOff" size={40} />
          {t('Пока тихо. Письма, задания и достижения будут приходить сюда.')}
        </div>
      )}
      <div class="cl-notes">
        {list.map((n) => (
          <div key={n.key} class={`cl-note${n.read ? '' : ' new'}`}>
            <span class="cl-note-icon">{n.icon && <ui.AnyIcon value={n.icon} size={26} />}</span>
            <span>{n.text}</span>
            <span class="cl-note-time">{ago(n.at, now)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Home({ api, apps, screen }: { api: PluginApi; apps: RegistryView<PhoneApp>; screen: { value: Screen } }) {
  const list = apps
    .all()
    .filter((a) => (a.open || a.screen || (a.window && api.ui.hasWindow(a.window))) && (!a.waiting || a.waiting() > 0))
    .sort((a, b) => a.order - b.order)
  return (
    <>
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
              } else if (a.screen) screen.value = a.screen
              else if (a.window) api.ui.open(a.window)
            }}
          >
            <span class="cl-phone-tile" style={{ background: a.color }}>
              <ui.AnyIcon value={a.icon} size={34} />
              {a.waiting && <span class="cl-phonebtn-badge">{Math.min(99, a.waiting())}</span>}
            </span>
            <span class="cl-phone-label">{t(a.name)}</span>
          </button>
        ))}
      </div>
    </>
  )
}

/** Each achievement as a track of milestones: a dot per tier, filled as far as the stat goes. */
function Milestones({ api, back }: { api: PluginApi; back: () => void }) {
  const progress = api.services.find('quests:progress') ?? null
  progress?.points.value // re-render as points come in
  const list = progress?.milestones() ?? []
  const reached = list.reduce((n, m) => n + m.tier, 0)
  const total = list.reduce((n, m) => n + m.tiers.length, 0)
  return (
    <div>
      <div class="cl-phone-head">
        <button type="button" class="cl-phone-back" data-pad-last aria-label={t('Назад')} onClick={back}>
          <ui.Icon name="left" size={18} />
        </button>
        <span>{t('Вехи')}</span>
        <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--ui-text-soft)' }}>{t('{n} из {total}', { n: reached, total })}</span>
      </div>
      {!list.length && <div class="cl-ms">{t('Пока здесь пусто.')}</div>}
      {list.map((m) => {
        const top = m.tiers[m.tiers.length - 1] ?? 1
        const next = m.tiers[m.tier]
        // dots along the track at their thresholds; the fill follows the stat
        return (
          <div class="cl-ms" key={m.id}>
            <div class="cl-ms-top">
              <span class="cl-ms-icon">{m.icon}</span>
              <div>
                <div class="cl-ms-name">{t(m.name)}</div>
                <div class="cl-ms-text">{t(m.text, { value: formatNumber(m.value) })}</div>
              </div>
            </div>
            <div class="cl-ms-track">
              <div class="cl-ms-line" />
              <div class="cl-ms-fill" style={{ width: `${Math.min(100, (m.value / top) * 100)}%` }} />
              {m.tiers.map((at, i) => (
                <span
                  key={at}
                  class={`cl-ms-dot${i < m.tier ? ' done' : ''}`}
                  style={{ left: `${(at / top) * 100}%` }}
                  title={`${at}: +${m.points[i] ?? 0} 💠`}
                />
              ))}
            </div>
            <div class="cl-ms-foot">
              <span>{formatNumber(m.value)}</span>
              <span>{next !== undefined ? t('до следующей: {n}', { n: formatNumber(next - m.value) }) : t('все вехи пройдены ✨')}</span>
            </div>
          </div>
        )
      })}
      <div style={{ padding: '8px', textAlign: 'center' }}>
        <ui.Button secondary onClick={back}>
          {t('Назад')}
        </ui.Button>
      </div>
    </div>
  )
}
