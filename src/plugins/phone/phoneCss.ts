/** The phone: a sheet of glass the shape of one, its apps, its news; and its small self in the corner of the HUD. */
export const PHONE_CSS = `
.cl-sheet-stand:has(.cl-phone) { gap: 20px; animation: cl-phone-out .5s cubic-bezier(.2, 1.35, .35, 1); transform-origin: 0 100%; }
.cl-backdrop.leaving > .cl-sheet-stand:has(.cl-phone) { animation: cl-phone-away .22s ease-in forwards; }
@keyframes cl-phone-out { from { transform: translate(-60px, 46%) scale(.72); opacity: 0; } }
@keyframes cl-phone-away { to { transform: translate(-30px, 30%) scale(.8); opacity: 0; } }
.cl-sheet-stand > .cl-sheet:has(.cl-phone) { flex: 0 1 730px; max-width: 396px; max-height: none; margin: auto 0; padding: 14px; border-radius: 58px; }
.cl-sheet-stand > .cl-sheet:has(.cl-phone)::after { border-radius: 67px; }
.cl-sheet-stand:has(.cl-phone) > .cl-acts { width: 396px; max-width: 100%; justify-content: center; }
.cl-phone { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.cl-phone-bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 12px 10px 4px 16px; }
.cl-phone-clock { flex: 1; min-width: 0; font: 900 46px/1 var(--ui-font); letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
.cl-phone-date { order: 1; flex: 1 0 100%; margin-top: -8px; font-size: 14px; font-weight: 800; color: var(--sh-soft); }
.cl-phone-chips { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; }
.cl-phone-chips > span { display: inline-flex; align-items: center; gap: 5px; }
.cl-phone-bell { position: relative; flex: none; width: 50px; height: 50px; border: 0; border-radius: 19px; display: grid; place-items: center; background: var(--sh-well); cursor: pointer; color: inherit; transition: transform var(--sh-morph), border-radius var(--sh-morph), background-color .15s; }
.cl-phone-bell:hover { transform: scale(1.06); }
.cl-phone-bell[aria-pressed='true'] { background: var(--sh-lit); border-radius: 25px; }
.cl-phone-bell[data-news] .cl-ic { transform-origin: 50% 10%; animation: cl-ring 2.6s ease-in-out infinite; }
@keyframes cl-ring { 0%, 70%, 100% { transform: none } 76%, 88% { transform: rotate(13deg) } 82%, 94% { transform: rotate(-11deg) } }
.cl-phone-badge { position: absolute; z-index: 1; top: -5px; right: -6px; min-width: 24px; height: 24px; padding: 0 6px; border-radius: 12px; display: grid; place-items: center; background: #f03a3e; color: #fff; font: 900 13px/1 var(--ui-font);
  box-shadow: 0 0 0 2.5px #fff; animation: cl-pop .35s var(--ui-spring); }
.cl-phone-screen { flex: 1; min-height: 0; overflow: auto; border-radius: 44px; background: var(--sh-well); padding: 10px; animation: cl-phone-in .3s cubic-bezier(.2, 1.2, .4, 1); }
@keyframes cl-phone-in { from { transform: translateX(22px); opacity: 0 } }
/* an app: its picture on a tile of its colour; the chosen one stands on light */
.cl-phone-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
.cl-phone-app { min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 12px 2px 10px; border: 0; border-radius: 34px; background: none; color: inherit; font: 800 13.5px/1.15 var(--ui-font); cursor: pointer; transition: background-color .15s, transform var(--sh-morph); }
.cl-phone-tile { position: relative; width: 68px; height: 68px; display: grid; place-items: center; border-radius: 24px; color: #2c211a; background: linear-gradient(165deg, color-mix(in srgb, var(--cl-app) 52%, #fff), var(--cl-app));
  box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, .55), 0 5px 12px rgba(40, 32, 44, .16); transition: transform var(--sh-morph), border-radius var(--sh-morph); }
.cl-phone-app:is(:hover, :focus-visible, [data-chosen]) { background: var(--sh-lit); }
.cl-phone-app:is(:hover, :focus-visible, [data-chosen]) .cl-phone-tile { transform: scale(1.09) rotate(-4deg); border-radius: 30px; }
.cl-phone-app:active { transform: scale(.94); }
.cl-phone-app > span:last-child { max-width: 100%; overflow-wrap: anywhere; text-align: center; }
/* the news */
.cl-phone-head { display: flex; align-items: center; gap: 12px; padding: 4px 4px 12px; font: 900 22px/1.15 var(--ui-font); letter-spacing: -.01em; }
.cl-phone-back { flex: none; width: 46px; height: 46px; border: 0; border-radius: 18px; display: grid; place-items: center; background: var(--sh-lit); color: inherit; cursor: pointer; }
.cl-notes { display: flex; flex-direction: column; gap: 8px; }
.cl-note { display: flex; gap: 8px; font-size: 15px; font-weight: 800; line-height: 1.3; }
.cl-note > * { border-radius: 20px; background: var(--sh-well); }
.cl-note[data-new] > * { background: var(--sh-lit); }
.cl-note-icon { flex: none; width: 52px; min-height: 52px; display: grid; place-items: center; }
.cl-note-words { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; padding: 8px 16px; overflow-wrap: anywhere; }
.cl-note-words small { font-size: 13px; font-weight: 700; color: var(--sh-soft); }

/* the milestones: how many of all by the title, a star for every step over its picture */
.cl-heading-note { margin-left: 8px; font-size: 18px; font-weight: 800; letter-spacing: 0; color: var(--sh-soft); }
.cl-stars { display: flex; gap: 1px; }
.cl-tile:has(.cl-stars) { padding-top: 36px; }
.cl-tile-mark:has(.cl-stars) { left: 0; right: 0; display: grid; justify-items: center; }

/* the HUD's own: the same phone, small, leaning in the corner; its apps are dabs of colour */
.cl-phone-button { position: relative; pointer-events: auto; border: 0; background: none; padding: 4px 6px; cursor: pointer; outline: none; }
.cl-phonebtn-body { display: flex; flex-direction: column; gap: 5px; width: 54px; height: 88px; padding: 9px 8px; border-radius: 18px; transform: rotate(-5deg); transition: transform .3s cubic-bezier(.3, 1.6, .5, 1); }
.cl-phonebtn-body b { font: 900 13px/14px var(--ui-font); letter-spacing: -.03em; text-align: center; font-variant-numeric: tabular-nums; }
.cl-phonebtn-apps { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
.cl-phonebtn-apps i { border-radius: 6px; background: var(--cl-app); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .5); }
.cl-phone-button:hover .cl-phonebtn-body { transform: rotate(-1deg) translateY(-3px) scale(1.07); }
.cl-phone-button:active .cl-phonebtn-body { transform: rotate(-5deg) scale(.93); }
.cl-phone-button:focus-visible .cl-phonebtn-body { box-shadow: var(--sh-ring); }
.cl-phone-button .cl-phone-badge { top: -3px; right: -3px; }

@media (max-width: 760px) and (max-aspect-ratio: 11/10) {
  .cl-sheet-stand:has(.cl-phone) { align-items: center; }
  .cl-phone-app { font-size: 12.5px; letter-spacing: -.01em; }
}
@media (max-height: 540px) {
  .cl-sheet-stand:has(.cl-phone) { gap: 10px; }
  .cl-sheet-stand > .cl-sheet:has(.cl-phone), .cl-sheet-stand:has(.cl-phone) > .cl-acts { max-width: 600px; width: 100%; }
  .cl-sheet-stand > .cl-sheet:has(.cl-phone) { padding: 10px; border-radius: 40px; }
  .cl-sheet-stand > .cl-sheet:has(.cl-phone)::after { border-radius: 49px; }
  .cl-phone-bar { padding: 2px 6px 0 12px; }
  .cl-phone-clock { flex: none; font-size: 30px; }
  .cl-phone-date { order: 0; flex: 1; margin: 0; }
  .cl-phone-chips { flex-direction: row; gap: 14px; }
  .cl-phone-screen { border-radius: 30px; }
  .cl-phone-grid { grid-template-columns: repeat(5, 1fr); }
  .cl-phonebtn-body { width: 44px; height: 68px; padding: 7px 6px; border-radius: 14px; gap: 3px; }
  .cl-phonebtn-body b { font-size: 11px; line-height: 11px; }
  .cl-phonebtn-apps { gap: 4px; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-sheet-stand:has(.cl-phone), .cl-phone-screen, .cl-phone-bell .cl-ic, .cl-phone-badge { animation: none !important; }
  .cl-phone-app, .cl-phone-tile, .cl-phonebtn-body { transition-duration: .01ms; }
}
`
