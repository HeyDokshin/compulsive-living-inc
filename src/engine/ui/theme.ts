import { CONTROLS_CSS } from './controlsCss'
import { READING_CSS } from './readingCss'
import { PARTS_CSS } from './partsCss'
import { SHEET_CSS } from './sheetCss'
import { TITLE_CSS } from './titleCss'
import { PICKS_CSS } from './picksCss'
import { TALK_CSS } from './talkCss'

/**
 * Shared look of all game UI: one material, glass, with dark words on it. Thin and clear for what floats over the island
 * (the HUD, toasts: here), thick and milky for windows and talk (sheetCss.ts); what one presses and fills in — controlsCss.ts.
 */
export const UI_CSS = /* css */ `
:root {
  /* (what plugins' own markup in a window is coloured with: its ink, a sunk cell, a line, what is missing or wrong, the one accent) */
  --ui-text: #2b231c;
  --ui-text-soft: #5a4d43;
  --ui-bad: #a3361b;
  --ui-accent: #7a50dd;
  --ui-spring: cubic-bezier(.3, 1.4, .5, 1);
  --ui-zoom: 1;
  /* a hundredth of the window in the interface's own pixels (plain vw and vh are zoomed with it) */
  --ui-vw: calc(1vw / var(--ui-zoom));
  --ui-vh: calc(1vh / var(--ui-zoom));
  /* …and what cqw and cqh are to be multiplied by: Safari enlarges them twice (scale.ts) */
  --ui-cq: 1;
  --ui-font: "Nunito", ui-rounded, "SF Pro Rounded", "Varela Round", system-ui, sans-serif;
  /* what is written and drawn on the glass (it is never too dark for them: \`fx.glass.floor\`), and the thin line round every drop of it */
  --lg-ink: #2b221b;
  --lg-ink-soft: #4c3e33;
  --lg-line: rgba(255, 255, 255, .62);
  /* a well sunk in the glass, and one filled with light: what is in hand, what is chosen */
  --lg-well: rgba(38, 44, 66, .1);
  --lg-lit: #fff;
  --lg-lit-shadow: 0 3px 12px rgba(28, 44, 74, .24);
  /* a small shadow under a thing's picture: a white one is seen on snow-lit glass */
  --lg-lift: drop-shadow(0 2px 2px rgba(28, 44, 74, .32));
  /* HUD tokens: how far it stands off the edge, its drops (a small one, a large one), the height of the tool bar */
  --cl-hud-edge: 26px;
  --cl-drop: 46px;
  --cl-drop-big: 58px;
  --cl-dock-h: 74px;
  /* the map (its window; the rim adds 14 px) stands over the row of the clock, which is level with the tools */
  --cl-map-size: clamp(120px, 29 * var(--ui-vh), 230px);
  --cl-time-bottom: calc(var(--cl-hud-edge) + (var(--cl-dock-h) - var(--cl-drop)) / 2);
  --cl-map-bottom: calc(var(--cl-time-bottom) + var(--cl-drop) + 20px);
  --cl-corner-w: max(var(--cl-map-size) + 14px, 290px);
}
.cl-ui { position: fixed; inset: 0; zoom: var(--ui-zoom); pointer-events: none; z-index: 10; font-family: var(--ui-font); color: var(--ui-text); }
/* an installed iPhone app (session/install.ts): the whole screen, whatever iOS lays fixed layers out in */
:root[data-full-height] .cl-ui { bottom: auto; height: calc(var(--cl-app-h) / var(--ui-zoom, 1)); }
.cl-ui * { box-sizing: border-box; }
.cl-slot { position: absolute; display: flex; gap: 16px; pointer-events: none; }
.cl-slot > * { pointer-events: auto; }
.cl-slot-screen { inset: 0; }
/* hidden HUD must not catch clicks: visibility (not just opacity) — it flips at the end of the fade out, at once on the way back */
.cl-slot { transition: opacity 0.4s ease, visibility 0.4s; }
.cl-bare { pointer-events: auto; animation: cl-pop 0.22s ease-out; }
.cl-quiet { display: grid; grid-template-rows: 1fr; justify-items: end; transition: opacity .35s ease, transform .35s ease, grid-template-rows .35s ease, margin .35s ease; }
.cl-quiet > * { min-height: 0; align-self: start; }
/* asleep it takes no room, so what is awake moves up to the edge */
.cl-quiet:not([data-awake]) { opacity: 0; transform: translateY(-8px); grid-template-rows: 0fr; margin-bottom: -16px; pointer-events: none; }
.cl-ui[data-peek] .cl-quiet { opacity: 1; transform: none; grid-template-rows: 1fr; margin-bottom: 0; pointer-events: auto; }
.cl-ui[data-cinema] .cl-slot:not(.cl-slot-screen) { opacity: 0; visibility: hidden; pointer-events: none; }
.cl-ui[data-cinema] .cl-slot:not(.cl-slot-screen) > * { pointer-events: none; }
.cl-slot-screen > * { pointer-events: none; }
.cl-slot-hud\\.topLeft { top: 22px; left: var(--cl-hud-edge); flex-direction: column; align-items: flex-start; }
.cl-slot-hud\\.topRight { top: var(--cl-hud-edge); right: var(--cl-hud-edge); flex-direction: column; align-items: flex-end; }
.cl-slot-hud\\.top { top: var(--cl-hud-edge); left: 0; right: 0; margin: 0 auto; width: max-content; flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottomLeft { bottom: var(--cl-map-bottom); left: var(--cl-hud-edge); align-items: flex-end; }
/* the clock between the camera's turn buttons, under the map */
.cl-slot-hud\\.time { bottom: var(--cl-time-bottom); left: var(--cl-hud-edge); align-items: center; gap: 14px; }
.cl-slot-hud\\.time:not(:has(.cl-clock-corner)) { display: none; }
/* what is in hand and what can be done with it: one over the other, clear of the tool bar */
.cl-slot-hud\\.bottomRight { bottom: var(--cl-hud-edge); right: var(--cl-hud-edge); flex-direction: column; align-items: flex-end; gap: 16px; }
.cl-slot-hud\\.bottom { bottom: calc(var(--cl-hud-edge) + var(--cl-dock-h) + 18px); left: 50%; transform: translateX(-50%); flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottom > * { pointer-events: none; }
/* the tool bar: glass drops side by side along the bottom — the camera, the pill of tools, the pockets */
.cl-slot-hud\\.dock { bottom: var(--cl-hud-edge); --cl-dock-side: calc(var(--cl-hud-edge) + var(--cl-corner-w) + 14px);
  left: var(--cl-dock-side); right: var(--cl-dock-side); margin: 0 auto; width: max-content; max-width: calc(100% - var(--cl-dock-side) * 2); align-items: center; gap: 20px; }
.cl-slot-hud\\.dock:empty { display: none; }

/* liquid glass: the lens itself — the milk, the bend, the bright rim — is the renderer's (\`ui.useGlass\`); CSS adds the soft
   shadow under it and dark words on it. Without the renderer's glass (the lowest quality), a milky film over a blurred backdrop. */
.cl-lg { position: relative; isolation: isolate; color: var(--lg-ink); background: var(--lg-film, rgba(251, 252, 255, .73));
  -webkit-backdrop-filter: blur(var(--lg-frost, 12px)) saturate(1.4); backdrop-filter: blur(var(--lg-frost, 12px)) saturate(1.4);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .6), 0 0 0 .5px rgba(28, 44, 74, .16), 0 1px 3px var(--lg-shadow, transparent), 0 8px 22px var(--lg-shadow, transparent);
  outline: 1.5px solid var(--lg-line); outline-offset: 4px;
  font-family: var(--ui-font); font-weight: 800; --ui-text: var(--lg-ink); --ui-text-soft: var(--lg-ink-soft); }
.cl-ui[data-lglass] .cl-lg[data-glass] { background: none; -webkit-backdrop-filter: none; backdrop-filter: none;
  box-shadow: 0 0 0 .5px rgba(28, 44, 74, .16), 0 1px 3px var(--lg-shadow, transparent), 0 8px 22px var(--lg-shadow, transparent); }
/* over a window (which covers the picture, lens and all) a toast is the film; a pill inside one is a cell of it */
.cl-ui .cl-sheet .cl-lg.cl-lg { --lglass: 0; background: var(--cl-track, var(--sh-well)); -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; outline: none; }
.cl-ui[data-lglass]:has(.cl-backdrop) .cl-toast.cl-lg { --lglass: 0; background: var(--lg-film);
  -webkit-backdrop-filter: blur(var(--lg-frost)); backdrop-filter: blur(var(--lg-frost)); }
.cl-lg .cl-key { background: #fff; color: var(--lg-ink); }

.cl-dock-btn { flex: none; display: grid; place-items: center; border: 0; border-radius: 999px; color: var(--lg-ink); cursor: pointer; pointer-events: auto; transition: transform var(--sh-morph), background-color .15s; }
.cl-dock-btn:hover { transform: scale(1.07); }
.cl-dock-btn:active { transform: scale(.92); }
/* a drop with a picture: large in the tool bar, small by the clock */
.cl-dock-btn.small { width: var(--cl-drop-big); height: var(--cl-drop-big); padding: 0; }
.cl-dock-btn.small > .cl-ic { width: 52%; height: 52%; }
.cl-slot-hud\\.time .cl-dock-btn.small { width: var(--cl-drop); height: var(--cl-drop); }
/* the tools: a long drop of round wells, the one in hand filled with light and a little larger; on a narrow screen they shrink to fit */
.cl-tools { display: flex; align-items: center; gap: 8px; padding: 8px; border-radius: 999px; min-width: 0; }
/* (their width is said as well: Safari measures the pill by the pictures' own size otherwise, twice as long as its tools) */
.cl-dock-btn.tool { flex: 0 1 auto; width: var(--cl-drop-big); min-width: 0; aspect-ratio: 1; padding: 0; background: var(--lg-well); }
.cl-dock-btn.tool[aria-pressed='true'] { background: var(--lg-lit); box-shadow: var(--lg-lit-shadow); transform: scale(1.12); }
.cl-dock-btn.tool img { display: block; width: 88%; height: auto; aspect-ratio: 1; pointer-events: none; filter: saturate(1.2) contrast(1.05) var(--lg-lift); transition: transform var(--sh-morph); }
.cl-dock-btn.tool[aria-pressed='true'] img { transform: rotate(-6deg); }
.cl-dock-btn.tool:empty { cursor: default; opacity: .55; }
.cl-dock-btn.tool:empty:hover, .cl-dock-btn.tool:empty:active { transform: none; }
.cl-gpill { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border-radius: 999px; font-size: 16px; line-height: 20px; white-space: nowrap; font-variant-numeric: tabular-nums; }
/* dragging a thing between cells (ui.useSlotDrag): its picture under the pointer, the cell it left, the cell it would land on */
[data-cl-full] { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
[data-dragging] img { opacity: .22; }
[data-drop-over] { transform: scale(1.1); }
.cl-dock-btn[data-drop-over] { background: rgba(255, 255, 255, .7); box-shadow: 0 0 0 3px var(--sh-accent); }
:is(.cl-slotbox, .cl-cell)[data-drop-over] { background: #fff; box-shadow: 0 0 0 3px var(--sh-accent); }
.cl-drag-ghost { position: fixed; left: 0; top: 0; z-index: 1000; pointer-events: none; will-change: transform; filter: drop-shadow(0 8px 10px rgba(0, 0, 0, .35)); }
.cl-drag-ghost img { display: block; width: 100%; height: 100%; }
:root[data-cl-drag], :root[data-cl-drag] * { cursor: grabbing !important; }
.cl-modes { display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 999px; pointer-events: auto; }
.cl-modes button { border: 0; border-radius: 999px; padding: 9px 14px; background: transparent; color: inherit; font: inherit; font-size: 14px; cursor: pointer; white-space: nowrap; }
.cl-modes button[aria-pressed='true'] { background: var(--lg-lit); box-shadow: var(--lg-lit-shadow); }
.cl-modes .cl-key { margin: 0 8px 0 4px; }
.cl-ui[data-touch] .cl-modes .cl-key { display: none; }
.cl-modes button:focus-visible, .cl-dock-btn:focus-visible, .cl-clock:focus-visible, .cl-minimap:focus-visible { outline: none; box-shadow: var(--sh-ring); }

/* the clock: a glass pill — under the map (big screens), at the top right (phones); a tap shows the calendar */
.cl-clock { border: 0; cursor: pointer; border-radius: 999px; height: var(--cl-drop); padding: 0 20px; font: 900 24px/1 var(--ui-font); letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
.cl-clock-top { display: none; }
/* the calendar: the date, the sign and the moon, the week */
.cl-date-card { width: 420px; max-width: calc(100vw - 32px); padding: 26px 32px; border-radius: 34px; display: flex; flex-direction: column; align-items: center; gap: 12px;
  text-align: center; transition: opacity .5s ease, transform .5s ease; }
.cl-date-title { font-size: 34px; font-weight: 900; line-height: 1.1; letter-spacing: -.01em; white-space: nowrap; }
.cl-date-sub { font-size: 20px; color: var(--lg-ink-soft); white-space: nowrap; }
.cl-date-week { display: flex; gap: 8px; }
.cl-date-week span { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 999px; font-size: 13px; color: var(--lg-ink-soft); background: var(--lg-well); }
.cl-date-week span.on { color: var(--lg-ink); background: var(--lg-lit); box-shadow: var(--lg-lit-shadow); transform: scale(1.1); }
.cl-date-time { display: none; font-size: 20px; line-height: 1; font-variant-numeric: tabular-nums; }
/* out only when the clock is tapped: it takes no room among the pills, which step aside for it */
.cl-date-wrap { position: absolute; top: 0; right: 0; z-index: 2; transition: opacity .35s ease, transform .35s ease, visibility .35s; }
.cl-date-wrap:not([data-open]) { opacity: 0; transform: translateY(-6px); visibility: hidden; pointer-events: none; }
.cl-date-card { cursor: pointer; }
.cl-slot-hud\\.topRight:has(.cl-date-wrap[data-open]) > :not(.cl-date-wrap) { opacity: 0; visibility: hidden; }

/* the map: a round window in a glass rim, light falling on it from above */
.cl-minimap { display: block; padding: 7px; border: 0; border-radius: 50%; cursor: pointer; transition: transform var(--sh-morph); }
.cl-minimap:hover { transform: scale(1.03); }
.cl-minimap:active { transform: scale(.97); }
.cl-minimap canvas { border-radius: 50%; }
.cl-minimap::after { content: ''; position: absolute; inset: 7px; border-radius: 50%; pointer-events: none;
  background: radial-gradient(120% 60% at 30% 0%, rgba(255, 255, 255, .26), rgba(255, 255, 255, 0) 55%); box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, .6), inset 0 -10px 22px rgba(10, 40, 70, .2); }

/* the full map: the sheet and its legend beside it (under it on a narrow screen) */
.cl-map-chip { width: 46px; height: 46px; display: grid; place-items: center; border-radius: 50%; border: 3px solid; background: #fff; font-size: 18px; }
.cl-map-chip.me { border-color: #ff8f2e; }
.cl-map-canvas { display: block; flex: 1; min-height: 0; width: 100%; height: 100%; }
/* no tools yet: no tool bar at all */
.cl-slot-hud\\.dock:not(:has(.cl-tools)) > * { display: none; }
/* the minimal layout: standing, all of it; while walking, nothing at all (toasts and windows stay) */
.cl-ui[data-layout='minimal'][data-hush] .cl-slot:not(.cl-slot-screen):not(.cl-slot-hud\\.bottom) { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .6s ease, visibility .6s; }
.cl-ui[data-layout='minimal'][data-hush] .cl-slot:not(.cl-slot-screen):not(.cl-slot-hud\\.bottom) > * { pointer-events: none; }
/* …but for the phone when news waits in it */
.cl-ui[data-layout='minimal'][data-hush] .cl-slot.cl-slot-hud\\.topLeft:has(.cl-phone-button[data-unread]) { opacity: 1; visibility: visible; }
.cl-ui[data-layout='minimal'][data-hush] .cl-slot.cl-slot-hud\\.topLeft:has(.cl-phone-button[data-unread]) > * { pointer-events: auto; }
/* the comfortable layout on the move: only the calendar steps aside */
.cl-slot-hud\\.center { top: 50%; left: 50%; transform: translate(-50%, -50%); flex-direction: column; align-items: center; }

.cl-pill { border-radius: 999px; min-height: 42px; padding: 0 18px; font-weight: 800; font-size: 17px; display: inline-flex; align-items: center; gap: 9px; white-space: nowrap; font-variant-numeric: tabular-nums; }
/* (a picture at its start stands closer to the edge) */
.cl-pill:has(> :is(.cl-ic, img):first-child) { padding-left: 12px; }

.cl-backdrop { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: auto; animation: cl-fade .18s ease-out; }
/* a window that draws all of itself (\`bare\`) stands where it asks to */
.cl-backdrop.left { justify-content: flex-start; padding-left: 4vw; }
.cl-backdrop.right { justify-content: flex-end; padding-right: 4vw; }
.cl-backdrop.bottom { align-items: flex-end; padding-bottom: 5vh; }


.cl-toasts { position: absolute; top: var(--cl-toast-top, max(24px, env(safe-area-inset-top))); left: 50%; transform: translateX(-50%); display: flex; flex-direction: column;
  gap: 16px; align-items: center; width: max-content; max-width: min(460px, calc(100% - 32px)); pointer-events: none; }
/* over a window that takes the whole width: beside what can be done, off its tabs and rows */
@media (min-width: 1200px) and (min-height: 541px) {
  .cl-ui:has(.cl-sheet-stand:not([data-align])) .cl-toasts { top: auto; bottom: 14px; left: auto; right: 28px; transform: none; flex-direction: column-reverse; align-items: flex-end; max-width: 340px; }
}
/* a toast is of the HUD: a drop of the same glass, its picture on a drop of light */
.cl-toast { border-radius: 27px; min-height: 48px; padding: 8px 22px; font-size: 17px; line-height: 1.25; max-width: 100%; display: flex; gap: 12px; align-items: center; animation: cl-toast-in .34s var(--ui-spring); }
.cl-toast:has(.cl-toast-icon) { padding: 6px 22px 6px 6px; }
.cl-toast-icon { flex: none; display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: var(--lg-lit); animation: cl-pop .34s .05s var(--ui-spring) both; }
.cl-toast-icon img { width: 34px; height: 34px; object-fit: contain; }
.cl-toast.leaving { animation: cl-pop-out .22s ease-in forwards; }
@keyframes cl-toast-in { from { transform: translateY(-14px) scale(.9); opacity: 0 } }
@keyframes cl-pop { from { transform: scale(.85); opacity: 0 } to { transform: scale(1); opacity: 1 } }
@keyframes cl-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes cl-fade-out { to { opacity: 0 } }
@keyframes cl-pop-out { to { transform: scale(.9); opacity: 0 } }
@keyframes cl-rise { from { transform: translateY(8px); opacity: 0 } to { transform: none; opacity: 1 } }
.cl-backdrop.leaving { animation: cl-fade-out .22s ease-in forwards; pointer-events: none; background: transparent; backdrop-filter: none; }
.cl-backdrop.leaving > * { animation: cl-pop-out .22s ease-in forwards; }
/* whatever joins the HUD slides in softly */
.cl-slot > * { animation: cl-rise .35s cubic-bezier(.3, 1.2, .5, 1); }
.cl-bells-float { position: absolute; right: 0; top: calc(100% + 8px); display: flex; align-items: center; gap: 4px; padding: 3px 11px; border-radius: 999px; background: #fff; font-weight: 900; font-size: 16px; white-space: nowrap; pointer-events: none;
  animation: cl-float 1.4s ease-out forwards; }
@keyframes cl-float { 0% { transform: translateY(6px); opacity: 0 } 15% { transform: translateY(0); opacity: 1 } 100% { transform: translateY(-34px); opacity: 0 } }
/* (a gamepad: the mouse's arrow is away) */
:root[data-device='gamepad'], :root[data-device='gamepad'] * { cursor: none !important; }
.cl-padhints.cl-lg { position: absolute; z-index: 45; right: max(20px, env(safe-area-inset-right)); bottom: max(14px, env(safe-area-inset-bottom)); display: flex; align-items: center; gap: 8px;
  padding: 8px 16px; border-radius: 999px; font-size: 14px; pointer-events: none; white-space: nowrap; }
.cl-padhints b { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 6px; border-radius: 999px; background: rgba(255, 255, 255, .7); font-size: 12px; }
.cl-padhints b:first-child { background: #f03a3e; color: #fff; }
.cl-padhints b.back { background: #2fb457; color: #fff; }
.cl-padhints b:not(:first-child) { margin-left: 8px; }
/* (a sheet beside it says the same under itself) */
.cl-ui:has(.cl-sheet-stand) .cl-padhints:not([data-typing]) { display: none; }
.cl-padhints b + b.more { margin-left: 0; }
/* letters are being typed: only their buttons, right under them */
.cl-padhints[data-typing] { left: 0; right: 0; width: max-content; margin: 0 auto; }
.cl-ui:has(.cl-padkeys) .cl-acts { visibility: hidden; }
@keyframes cl-bob { 50% { transform: translateY(-6px) } }
/* a phone, either way up: what is in hand shows by its picture alone (the name sits on its tooltip) */
@media (max-width: 560px), (max-height: 540px) { .cl-ui[data-touch] .cl-held-name { display: none; } }
@media (max-width: 560px) {
  .cl-slot-hud\\.topLeft { max-width: 52vw; }
  .cl-slot-hud\\.topRight { gap: 6px; }
  .cl-slot-hud\\.topRight .cl-pill { min-height: 34px; padding: 0 13px; font-size: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-toast, .cl-toast-icon, .cl-slot > *, .cl-bare { animation: none !important; }
  .cl-toast.leaving, .cl-backdrop.leaving > * { animation: cl-fade-out .22s ease-in forwards !important; }
  .cl-quiet { transition: opacity .35s ease; }
  .cl-dock-btn, .cl-dock-btn img, .cl-minimap { transition-duration: .01ms; }
}
/* fingers: every target at least ~44 px, no text selection or long-press menus, room for the notch */
.cl-ui[data-touch] { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft, .cl-ui[data-touch] .cl-slot-hud\\.bottomRight { bottom: max(18px, env(safe-area-inset-bottom)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft { left: max(18px, env(safe-area-inset-left)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomRight { right: max(18px, env(safe-area-inset-right)); }
/* a narrower screen (\`ui/scale.ts\` says so; phones have their own places below): the tool bar takes the whole of the bottom, the corners stand over it */
@media (min-width: 561px) and (min-height: 541px) {
  :root[data-ui-narrow] .cl-ui { --cl-over-bar: calc(var(--cl-hud-edge) + var(--cl-dock-h) + 20px); --cl-map-size: clamp(120px, 24 * var(--ui-vh), 200px);
    --cl-time-bottom: var(--cl-over-bar); --cl-map-bottom: calc(var(--cl-time-bottom) + var(--cl-drop) + 20px); }
  :root[data-ui-narrow] .cl-slot-hud\\.dock { --cl-dock-side: 16px; }
  :root[data-ui-narrow] .cl-slot-hud\\.bottomLeft { bottom: var(--cl-map-bottom); }
  :root[data-ui-narrow] .cl-slot-hud\\.bottomRight { bottom: var(--cl-over-bar); }
}
@media (max-width: 1020px) {
  .cl-slot-hud\\.dock { gap: 14px; }
  .cl-date-card { width: 340px; padding: 18px 22px; gap: 10px; }
  .cl-date-title { font-size: 26px; }
  .cl-date-sub { font-size: 19px; }
  .cl-date-week { gap: 5px; }
  .cl-date-week span { width: 38px; height: 38px; }
}
/*
 * Phones, either way up (the phone designs): the clock and the camera button stand in the top right
 * corner, no turn buttons (two fingers turn the camera); the calendar comes down over the top only
 * when asked, the time on it, the rest of the top steps aside meanwhile. Walking, the map steps aside
 * too. (Last, and as specific as the touch and layout rules above: it wins over them.)
 */
@media (max-width: 560px), (max-height: 540px) {
  .cl-ui { --cl-top: max(12px, env(safe-area-inset-top)); --cl-right: max(12px, env(safe-area-inset-right)); --cl-bot: max(16px, env(safe-area-inset-bottom));
    --cl-clock-w: 80px; --cl-toast-top: calc(var(--cl-top) + 56px); --cl-hud-edge: 14px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.top { top: var(--cl-top); left: auto; right: var(--cl-right); margin: 0; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-clock-top { display: block; width: var(--cl-clock-w); height: 40px; padding: 0; font-size: 17px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-clock-corner, :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.time { display: none; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-photo { position: fixed; top: var(--cl-top); right: calc(var(--cl-right) + var(--cl-clock-w) + 14px); width: 40px; height: 40px; }
  /* the camera button stays with the clock even before there are tools */
  .cl-slot-hud\\.dock:not(:has(.cl-tools)) > .cl-dock-photo { display: grid; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topLeft { top: max(20px, env(safe-area-inset-top)); left: max(24px, env(safe-area-inset-left)); }
  /* the calendar: only when asked, over the top of the screen */
  .cl-date-wrap { position: fixed; top: var(--cl-top); left: max(12px, env(safe-area-inset-left)); right: var(--cl-right); z-index: 2; }
  .cl-date-card { width: auto; max-width: none; padding: 24px 12px; gap: 12px; }
  .cl-date-title { font-size: 32px; }
  .cl-date-sub { font-size: 24px; }
  .cl-date-week { gap: 6px; }
  .cl-date-week span { width: 40px; height: 40px; }
  .cl-date-time { display: block; }
  .cl-ui:has(.cl-date-wrap[data-open]) :is(.cl-slot-hud\\.top, .cl-slot-hud\\.topLeft, .cl-slot-hud\\.bottomLeft, .cl-dock-photo) { opacity: 0; visibility: hidden; }
  .cl-ui[data-hush] .cl-slot-hud\\.bottomLeft { opacity: 0; visibility: hidden; pointer-events: none; }
}
/*
 * A phone held upright: the map under the clock in the top right corner; at the bottom the pockets
 * button over the pill of tools; the phone in the top left. The minimal layout stands a little bigger.
 */
@media (max-width: 560px) and (max-aspect-ratio: 11/10) {
  /* (--cl-dock-top: clear of the pockets button and the tools under it; --cl-over-dock: of a card standing there too, which raises it) */
  .cl-ui { --cl-map-size: 122px; --cl-dock-top: calc(var(--cl-bot) + 180px); --cl-over-dock: var(--cl-dock-top); }
  .cl-ui[data-layout='minimal'] { --cl-top: max(24px, env(safe-area-inset-top)); --cl-right: max(24px, env(safe-area-inset-right)); --cl-clock-w: 100px; --cl-map-size: 159px; }
  .cl-ui[data-layout='minimal'] .cl-clock-top { font-size: 20px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomLeft { bottom: auto; left: auto; top: calc(var(--cl-top) + 56px); right: var(--cl-right); }
  .cl-ui[data-layout='minimal'] .cl-slot-hud\\.bottomLeft { top: calc(var(--cl-top) + 58px); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock { bottom: var(--cl-bot); left: 0; right: 0; max-width: calc(100% - 18px); flex-direction: column; gap: 16px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-tools { max-width: 100%; padding: 8px; gap: 7px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets { order: -1; width: 62px; height: 62px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topRight { top: calc(var(--cl-top) + 56px + var(--cl-map-size) + 30px); right: var(--cl-right); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomRight { bottom: var(--cl-over-dock); right: var(--cl-right); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottom { bottom: var(--cl-over-dock); }
  .cl-toasts { top: auto; bottom: var(--cl-over-dock); flex-direction: column-reverse; }
}
/*
 * A phone on its side: the map in the bottom left corner, the pill of small tools and the pockets
 * along the bottom, the phone (smaller) in the top left; the title's logo beside its menu.
 */
@media (max-height: 540px) and (min-aspect-ratio: 11/10) {
  .cl-ui { --cl-map-size: 104px; --cl-toast-top: var(--cl-top); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomLeft { bottom: max(12px, env(safe-area-inset-bottom)); left: max(12px, env(safe-area-inset-left)); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock { bottom: max(12px, env(safe-area-inset-bottom)); --cl-dock-side: calc(max(12px, env(safe-area-inset-left)) * 2 + var(--cl-map-size) + 16px); gap: 12px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-tools { padding: 8px; gap: 8px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-btn.tool { width: 48px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets { width: 52px; height: 52px; }
  /* the answers of a talk reach up to the top: the clock, the camera and the weather step aside */
  .cl-ui:has(.cl-choices) :is(.cl-slot-hud\\.top, .cl-slot-hud\\.topRight, .cl-dock-photo) { opacity: 0; visibility: hidden; }
  .cl-date-wrap { left: 50%; right: auto; transform: translateX(-50%); }
  .cl-date-wrap:not([data-open]) { transform: translate(-50%, -6px); }
  .cl-date-card { width: 420px; padding: 16px 28px; gap: 8px; }
  .cl-date-title { font-size: 26px; }
  .cl-date-sub { font-size: 19px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topRight { top: calc(var(--cl-top) + 58px); right: var(--cl-right); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomRight { bottom: calc(max(12px, env(safe-area-inset-bottom)) + 76px); right: var(--cl-right); }
}
${SHEET_CSS}${CONTROLS_CSS}${TITLE_CSS}${TALK_CSS}${READING_CSS}${PARTS_CSS}
${PICKS_CSS}`
