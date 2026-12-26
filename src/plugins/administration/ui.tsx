/** The island office's window: residents and tourists, buildings, the catalogue, and the office's own next level. */
import { type PluginApi, t, ui, useState } from '@sdk'
import { Buildings } from './buildings'
import { Growth } from './growth'
import type { Desk } from './index'
import { Orders } from './orders'
import { People } from './people'

export type Tab = 'people' | 'buildings' | 'catalog' | 'growth'

const PAGES = { people: People, buildings: Buildings, catalog: Orders, growth: Growth }
const TABS = Object.keys(PAGES) as Tab[]

const CSS = `
.cl-ad-top { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cl-ad-top > .cl-tabs { min-width: 0; }
.cl-ad-top > .cl-badge { flex: none; }
.cl-ad .cl-cells:not([data-tall]) { height: 72px; }
.cl-ad .cl-cells:not([data-tall]) > .cl-cells-icon { width: 72px; }
.cl-ad .cl-cells:not([data-tall]) .cl-cells-icon img { width: 62px; height: 62px; }
.cl-ad .cl-look-thing { grid-template-rows: minmax(0, 1fr); }
.cl-ad .cl-look-thing img { width: auto; height: 100%; max-height: 210px; }
.cl-ad .cl-cells[aria-current] > * { border-radius: 36px; }
.cl-ad .cl-field { min-height: 72px; margin: 0; }
.cl-ad-none { margin: 0; padding: 14px 18px; border-radius: 18px; background: var(--sh-well); font-size: 15px; font-weight: 700; color: var(--sh-soft); }
.cl-ad-note { flex: none; margin: 0; padding: 12px 20px; border-radius: 20px; background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); font-size: 16px; animation: cl-pop .3s var(--ui-spring); }
.cl-ad-price { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; font-size: 14px; font-weight: 800; color: var(--sh-ink); }
.cl-ad-price > span { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.cl-ad-sides { flex: none; display: flex; gap: 6px; }
.cl-ad-sides button { display: grid; place-items: center; width: 46px; height: 46px; border: 0; border-radius: 50%; background: var(--sh-lit); color: var(--sh-ink); cursor: pointer; transition: transform var(--sh-morph); }
.cl-ad-sides button:hover { transform: scale(1.1); }
.cl-ad-coming { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; padding: 8px 18px; border-radius: 22px; background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); font-size: 16px; }
.cl-ad-coming > span { display: grid; }
.cl-ad-steps { flex: none; position: relative; display: flex; justify-content: space-between; padding: 16px 20px 6px; }
.cl-ad-steps::before { content: ''; position: absolute; left: 44px; right: 44px; top: 41px; height: 4px; border-radius: 4px; background: var(--sh-line); }
.cl-ad-steps button { position: relative; display: grid; place-items: center; width: 54px; height: 54px; border: 0; border-radius: 50%; background: #d9d2ce; color: var(--sh-soft); font: 900 21px var(--ui-font); cursor: pointer; transition: transform var(--sh-morph), background .15s; }
.cl-ad-steps button[data-done] { background: #cfe8b8; color: #2d5a1b; }
.cl-ad-steps button[aria-pressed='true'] { background: var(--sh-lit); color: var(--sh-ink); transform: scale(1.16); box-shadow: var(--sh-lit-shadow); }
.cl-ad-opens { flex: none; padding: 14px 24px 8px; animation: cl-rise .25s ease-out; }
.cl-ad-opens h2 { margin: 0 0 4px; font: 900 24px/1.15 var(--ui-font); }
.cl-ad-opens p { margin: 0; font-size: 17px; font-weight: 700; line-height: 1.4; text-wrap: pretty; }
.cl-ad .cl-look p { font-size: 16px; }
@media (max-aspect-ratio: 11/10) {
  [data-align='right'] > .cl-sheet:has(.cl-ad) { max-height: 63%; }
}
@media (max-height: 540px) {
  .cl-column:has(> .cl-ad) { gap: 6px; }
  .cl-sheet .cl-column:has(> .cl-ad) .cl-dialogue { min-height: 0; padding: 2px 14px 4px; font-size: 15px; line-height: 1.3; }
  .cl-column:has(> .cl-ad) .cl-dialogue-speaker, .cl-ad-top > .cl-badge { display: none; }
  .cl-column:has(> .cl-ad .cl-look) .cl-dialogue-wrap { display: none; }
  .cl-ad { gap: 6px; }
  .cl-ad .cl-tabs > .cl-btn { padding: 6px 14px; }
  .cl-ad .cl-cells:not([data-tall]) { height: 56px; }
  .cl-ad .cl-cells:not([data-tall]) > .cl-cells-icon { width: 56px; }
  .cl-ad .cl-cells:not([data-tall]) .cl-cells-icon img { width: 48px; height: 48px; }
  .cl-ad .cl-frame-in:has(> .cl-ad-steps) { overflow: auto; scrollbar-width: none; }
  .cl-ad .cl-ad-opens + .cl-list { flex: none; overflow: visible; }
  .cl-ad .cl-look.cl-look { display: flex; flex-direction: column; align-items: center; justify-content: safe center; overflow: auto; padding: 8px 14px; text-align: center; }
  .cl-ad .cl-look h2, .cl-ad .cl-look-thing { display: none; }
  .cl-ad .cl-foot { padding-top: 4px; }
}
@media (max-width: 560px) {
  .cl-ad-top > .cl-badge { display: none; }
  .cl-ad .cl-tabs > .cl-btn { padding: 9px; font-size: 14.5px; }
  .cl-ad-steps button { width: 44px; height: 44px; font-size: 18px; }
  .cl-ad-steps::before { top: 36px; }
  .cl-ad-steps { padding: 14px 14px 4px; }
  .cl-ad-opens p { font-size: 15px; }
  .cl-ad .cl-cells:not([data-tall]) { height: 62px; }
  .cl-ad .cl-cells:not([data-tall]) > .cl-cells-icon { width: 62px; }
  .cl-ad .cl-cells:not([data-tall]) .cl-cells-icon img { width: 54px; height: 54px; }
  .cl-ad .cl-hearts .cl-ic { width: 15px; height: 15px; }
  /* one scroll for the whole page, and a question stays under its tabs */
  .cl-ad .cl-frame-in:has(> .cl-ad-steps) { overflow: auto; scrollbar-width: none; }
  .cl-ad .cl-ad-opens + .cl-list { flex: none; overflow: visible; }
  .cl-sheet .cl-ad > .cl-frame { order: 0; flex: 1 1 0; }
  .cl-sheet .cl-ad > .cl-frame.cl-frame:has(.cl-look) { order: 0; flex: 1 1 0 !important; max-height: none; }
  .cl-ad .cl-look.cl-look { display: flex; align-items: center; justify-content: safe center; text-align: center; overflow: auto; padding: 10px 14px; }
  .cl-ad .cl-look > .cl-look-thing { flex: none; align-self: center; height: 76px; }
  .cl-ad .cl-look h2 { display: none; }
  .cl-ad .cl-foot { justify-content: center; padding-top: 10px; }
}
`

export function OfficeWindow(props: {
  api: PluginApi
  desk: Desk
  /** The page it opens at. */
  first?: Tab
  onTab?: (tab: Tab) => void
  /** Someone at the desk says how it went (else it is written over the page). */
  onSay?: (text: string) => void
}) {
  const { api, desk, first = 'people', onTab, onSay } = props
  const [tab, setTab] = useState<Tab>(first)
  const [note, setNote] = useState('')
  const [, redraw] = useState(0)
  api.services.find('economy:wallet')?.bells.value
  const say = (text: string) => {
    if (onSay && text) onSay(text)
    else setNote(text)
    redraw((n) => n + 1)
  }
  const Page = PAGES[tab]
  return (
    <div class="cl-ad cl-column">
      <style>{CSS}</style>
      <div class="cl-ad-top">
        <ui.Tabs label={t('ad.title')}>
          {TABS.map((id) => (
            <ui.Button
              key={id}
              tab
              secondary={tab !== id}
              onClick={() => {
                if (id !== tab) onTab?.(id)
                setTab(id)
                setNote('')
              }}
            >
              {t(`ad.tab.${id}`)}
            </ui.Button>
          ))}
        </ui.Tabs>
        <ui.Badge>{t('ad.level.short', { level: desk.state.value.level })}</ui.Badge>
      </div>
      {note && <p class="cl-ad-note">{note}</p>}
      <Page key={tab} api={api} desk={desk} say={say} />
    </div>
  )
}
