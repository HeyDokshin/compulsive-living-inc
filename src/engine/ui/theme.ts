import { CONTROLS_CSS } from './controlsCss'
import { READING_CSS } from './readingCss'
import { SHEET_CSS } from './sheetCss'

/**
 * Shared look of all game UI: one material, glass, with dark words on it. Thin and clear for what floats over the island
 * (the HUD, toasts: here), thick and milky for windows and talk (sheetCss.ts); what one presses and fills in — controlsCss.ts.
 */
export const UI_CSS = /* css */ `
:root {
  /* (what plugins' own markup in a window is coloured with: its ink, a sunk cell, a line, what is missing or wrong, the one accent) */
  --ui-bg-2: rgba(52, 44, 46, .1);
  --ui-line: rgba(52, 44, 46, .18);
  --ui-text: #2b231c;
  --ui-text-soft: #5a4d43;
  --ui-bad: #a3361b;
  --ui-accent: #5ec9a7;
  --ui-gold: #f5c358;
  --ui-shadow: 0 6px 18px rgba(40, 32, 44, .16), 0 1px 3px rgba(40, 32, 44, .08);
  --ui-spring: cubic-bezier(.3, 1.4, .5, 1);
  --ui-zoom: 1;
  /* a hundredth of the window in the interface's own pixels (plain vw and vh are zoomed with it) */
  --ui-vw: calc(1vw / var(--ui-zoom));
  --ui-vh: calc(1vh / var(--ui-zoom));
  --ui-font: "Nunito", ui-rounded, "SF Pro Rounded", "Varela Round", system-ui, sans-serif;
  /* what is written and drawn on the glass (it is never too dark for them: \`fx.glass.floor\`), and the ring of what is chosen on it */
  --lg-ink: #35291f;
  --lg-ink-soft: #4c3e33;
  --lg-accent: #259873;
  /* a well sunk in the glass, and one filled with light: what is in hand, what is chosen */
  --lg-well: linear-gradient(180deg, rgba(38, 56, 84, .14), rgba(38, 56, 84, .05));
  --lg-well-edge: inset 0 1.5px 3px rgba(30, 44, 70, .2), inset 0 0 0 1px rgba(40, 58, 90, .06), 0 1px 0 rgba(255, 255, 255, .55);
  /* a small shadow under a thing's picture: a white one is seen on snow-lit glass */
  --lg-lift: drop-shadow(0 1px 1.5px rgba(28, 44, 74, .45));
  --lg-lit: radial-gradient(circle at 50% 28%, #fff, rgba(255, 255, 255, .86));
  --lg-lit-edge: 0 0 0 3px var(--lg-accent), 0 0 16px 3px rgba(255, 255, 255, .75);
  /* HUD tokens: edge inset, tool bar height, the map (its window; the rim adds 16 px) clear of the tool bar */
  --cl-hud-edge: 24px;
  --cl-dock-h: 84px;
  --cl-map-size: clamp(120px, 32 * var(--ui-vh), 244px);
  /* the row of the clock along the bottom, the map over it, and how wide this corner is */
  --cl-time-bottom: 42px;
  --cl-map-bottom: calc(var(--cl-time-bottom) + 60px);
  --cl-corner-w: max(var(--cl-map-size) + 16px, 268px);
}
.cl-ui { position: fixed; inset: 0; zoom: var(--ui-zoom); pointer-events: none; z-index: 10; font-family: var(--ui-font); color: var(--ui-text); }
/* an installed iPhone app (session/install.ts): the whole screen, whatever iOS lays fixed layers out in */
:root[data-full-height] .cl-ui { bottom: auto; height: calc(var(--cl-app-h) / var(--ui-zoom, 1)); }
.cl-ui * { box-sizing: border-box; }
.cl-slot { position: absolute; display: flex; gap: 10px; pointer-events: none; }
.cl-slot > * { pointer-events: auto; }
.cl-slot-screen { inset: 0; }
/* hidden HUD must not catch clicks: visibility (not just opacity) — it flips at the end of the fade out, at once on the way back */
.cl-slot { transition: opacity 0.4s ease, visibility 0.4s; }
.cl-bare { pointer-events: auto; animation: cl-pop 0.22s ease-out; }
.cl-quiet { transition: opacity 0.5s ease, transform 0.5s ease; }
.cl-quiet:not([data-awake]) { opacity: 0; transform: translateY(-6px); pointer-events: none; }
.cl-ui[data-peek] .cl-quiet { opacity: 1; transform: none; pointer-events: auto; }
.cl-ui:has([data-size]:not([data-align='bottom'])) .cl-bars > * { height: 0 !important; }
.cl-ui[data-cinema] .cl-slot:not(.cl-slot-screen) { opacity: 0; visibility: hidden; pointer-events: none; }
.cl-ui[data-cinema] .cl-slot:not(.cl-slot-screen) > * { pointer-events: none; }
.cl-slot-screen > * { pointer-events: none; }
.cl-slot-hud\\.topLeft { top: 20px; left: var(--cl-hud-edge); flex-direction: column; align-items: flex-start; }
.cl-slot-hud\\.topRight { top: var(--cl-hud-edge); right: var(--cl-hud-edge); flex-direction: column; align-items: flex-end; }
.cl-slot-hud\\.top { top: var(--cl-hud-edge); left: 0; right: 0; margin: 0 auto; width: max-content; flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottomLeft { bottom: var(--cl-map-bottom); left: var(--cl-hud-edge); align-items: flex-end; }
/* the clock between the camera's turn buttons, under the map */
.cl-slot-hud\\.time { bottom: var(--cl-time-bottom); left: var(--cl-hud-edge); align-items: center; gap: 8px; }
.cl-slot-hud\\.time:not(:has(.cl-clock-corner)) { display: none; }
/* what is in hand and what can be done with it: one over the other, clear of the tool bar */
.cl-slot-hud\\.bottomRight { bottom: var(--cl-hud-edge); right: var(--cl-hud-edge); flex-direction: column; align-items: flex-end; gap: 8px; }
.cl-slot-hud\\.bottom { bottom: calc(var(--cl-hud-edge) + var(--cl-dock-h) + 12px); left: 50%; transform: translateX(-50%); flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottom > * { pointer-events: none; }
/* the tool bar: glass drops side by side along the bottom — the camera, the pill of tools, the pockets */
.cl-slot-hud\\.dock { bottom: var(--cl-hud-edge); --cl-dock-side: calc(var(--cl-hud-edge) + var(--cl-corner-w) + 14px);
  left: var(--cl-dock-side); right: var(--cl-dock-side); margin: 0 auto; width: max-content; max-width: calc(100% - var(--cl-dock-side) * 2); align-items: center; gap: 24px; }
.cl-slot-hud\\.dock:empty { display: none; }

/* liquid glass: the lens itself — the milk, the bend, the bright rim — is the renderer's (\`ui.useGlass\`); CSS adds the soft
   shadow under it and dark words on it. Without the renderer's glass (the lowest quality), a milky film over a blurred backdrop. */
.cl-lg { position: relative; isolation: isolate; color: var(--lg-ink); background: var(--lg-film, rgba(251, 252, 255, .73));
  -webkit-backdrop-filter: blur(var(--lg-frost, 12px)) saturate(1.4); backdrop-filter: blur(var(--lg-frost, 12px)) saturate(1.4);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .6), 0 0 0 .5px rgba(28, 44, 74, .16), 0 1px 3px var(--lg-shadow, transparent), 0 8px 22px var(--lg-shadow, transparent);
  font-family: var(--ui-font); font-weight: 800; --ui-text: var(--lg-ink); --ui-text-soft: var(--lg-ink-soft); }
.cl-ui[data-lglass] .cl-lg[data-glass] { background: none; -webkit-backdrop-filter: none; backdrop-filter: none;
  box-shadow: 0 0 0 .5px rgba(28, 44, 74, .16), 0 1px 3px var(--lg-shadow, transparent), 0 8px 22px var(--lg-shadow, transparent); }
/* over a window (which covers the picture, lens and all) a toast is the film; a pill inside one is a cell of it */
.cl-ui .cl-sheet .cl-lg.cl-lg { --lglass: 0; background: var(--cl-track, var(--sh-well)); -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; }
.cl-ui[data-lglass]:has(.cl-backdrop) .cl-toast.cl-lg { --lglass: 0; background: var(--lg-film);
  -webkit-backdrop-filter: blur(var(--lg-frost)); backdrop-filter: blur(var(--lg-frost)); }
.cl-lg .cl-key { background: rgba(255, 255, 255, .6); border-color: rgba(53, 41, 31, .2); color: var(--lg-ink); }

.cl-dock-btn { flex: none; display: grid; place-items: center; border: 0; border-radius: 999px; color: var(--lg-ink); cursor: pointer; pointer-events: auto;
  transition: transform .16s cubic-bezier(.3, 1.4, .5, 1); }
.cl-dock-btn:hover { transform: scale(1.04); }
.cl-dock-btn:active { transform: scale(.94); }
.cl-icon { display: block; flex: none; }
.cl-flip { transform: scaleX(-1); }
/* a round glass button: 80 px in the tool bar, 48 px by the clock */
.cl-dock-btn.small { padding: 24px; }
.cl-slot-hud\\.time .cl-dock-btn.small { padding: 12px; }
/* the tools: a glass pill of round wells, the one in hand filled with light and ringed; on a narrow screen they shrink to fit */
.cl-tools { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 999px; min-width: 0; }
.cl-dock-btn.tool { flex: 0 1 60px; min-width: 0; aspect-ratio: 1; padding: 0; background: var(--lg-well); box-shadow: var(--lg-well-edge); transition: transform .16s cubic-bezier(.3, 1.4, .5, 1), box-shadow .16s; }
.cl-dock-btn.tool[aria-pressed='true'] { background: var(--lg-lit); box-shadow: var(--lg-lit-edge); }
.cl-dock-btn.tool img { display: block; width: 90%; height: auto; aspect-ratio: 1; pointer-events: none; filter: saturate(1.25) contrast(1.06) var(--lg-lift); }
.cl-dock-btn.tool:empty { cursor: default; opacity: .6; }
.cl-dock-btn.tool:empty:hover, .cl-dock-btn.tool:empty:active { transform: none; }
/* the pockets: one glass panel of round cells — the pockets, a line, the quick bar — and glass pills under it */
.cl-pockets-wrap { display: flex; flex-direction: column; align-items: center; gap: 12px; max-width: calc(96 * var(--ui-vw)); }
.cl-pockets { --cl-gap: 8px; --cl-pad: 18px; --cl-cell: min(48px, (96vw / var(--ui-zoom) - 2 * var(--cl-pad) - (var(--cl-columns) - 1) * var(--cl-gap)) / var(--cl-columns));
  display: flex; flex-direction: column; align-items: center; gap: var(--cl-pad); padding: var(--cl-pad); border-radius: 32px; }
.cl-pockets-grid { display: grid; grid-template-columns: repeat(var(--cl-columns), var(--cl-cell)); gap: var(--cl-gap); }
.cl-pockets-line { align-self: stretch; height: 1px; margin: 0; border: 0; background: rgba(53, 41, 31, .14); }
.cl-pockets-bar, .cl-pockets-extras { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--cl-gap, 6px); }
.cl-cell { position: relative; flex: none; display: grid; place-items: center; width: var(--cl-cell, 48px); height: var(--cl-cell, 48px); padding: 0; border-radius: 50%; color: var(--lg-ink); cursor: pointer;
  border: 0; background: var(--lg-well); box-shadow: var(--lg-well-edge); font: inherit;
  transition: transform .15s cubic-bezier(.3, 1.4, .5, 1), box-shadow .15s; }
.cl-cell:empty { cursor: default; }
.cl-cell:not(:empty):not([aria-pressed='true']):hover { background: rgba(255, 255, 255, .5); }
.cl-cell img { display: block; width: 84%; height: 84%; pointer-events: none; filter: var(--lg-lift); }
.cl-cell[aria-pressed='true'] { background: var(--lg-lit); box-shadow: var(--lg-lit-edge); }
.cl-cell[data-carried] { box-shadow: 0 0 0 3px var(--ui-gold); }
.cl-cell:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }
.cl-cell-count { position: absolute; right: -3px; bottom: -3px; min-width: 18px; padding: 0 5px; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgba(28, 44, 74, .3); font-size: 12px; font-weight: 800; line-height: 18px; }
.cl-gpill { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border-radius: 999px; font-size: 16px; line-height: 20px; white-space: nowrap; font-variant-numeric: tabular-nums; }
/* dragging a thing between cells (ui.useSlotDrag): its picture under the pointer, the cell it left, the cell it would land on */
[data-cl-full] { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
[data-dragging] img { opacity: .22; }
[data-drop-over] { transform: scale(1.1); }
.cl-cell[data-drop-over], .cl-dock-btn[data-drop-over] { background: rgba(255, 255, 255, .7); box-shadow: 0 0 0 2.5px var(--ui-accent); }
.cl-slotbox[data-drop-over] { background: #fff; box-shadow: 0 0 0 3px var(--sh-accent); }
.cl-drag-ghost { position: fixed; left: 0; top: 0; z-index: 1000; pointer-events: none; will-change: transform; filter: drop-shadow(0 8px 10px rgba(0, 0, 0, .35)); }
.cl-drag-ghost img { display: block; width: 100%; height: 100%; }
:root[data-cl-drag], :root[data-cl-drag] * { cursor: grabbing !important; }
.cl-modes { display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 999px; pointer-events: auto; }
.cl-modes button { border: 0; border-radius: 999px; padding: 9px 14px; background: transparent; color: inherit; font: inherit; font-size: 14px; cursor: pointer; white-space: nowrap; }
.cl-modes button[aria-pressed='true'] { background: var(--lg-lit); box-shadow: 0 0 0 2px var(--lg-accent); }
.cl-modes .cl-key { margin: 0 8px 0 4px; }
.cl-ui[data-touch] .cl-modes .cl-key { display: none; }
.cl-modes button:focus-visible, .cl-dock-btn:focus-visible, .cl-clock:focus-visible, .cl-minimap:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }

/* the clock: a glass pill — under the map (big screens), at the top right (phones); a tap shows the calendar */
.cl-clock { border: 0; cursor: pointer; border-radius: 999px; padding: 12px 18px; font: 800 24px/1 var(--ui-font); font-variant-numeric: tabular-nums; }
.cl-clock-top { display: none; }
/* two sizes of an icon: the big one here, the small one on phones */
.cl-icon-sm { display: none; }
/* the calendar: the date, the sign and the moon, the week */
.cl-date-card { width: 420px; max-width: calc(100vw - 32px); padding: 24px 32px; border-radius: 32px; display: flex; flex-direction: column; align-items: center; gap: 12px;
  text-align: center; transition: opacity .5s ease, transform .5s ease; }
.cl-date-title { font-size: 32px; line-height: 1.1; white-space: nowrap; }
.cl-date-sub { font-size: 24px; color: var(--lg-ink-soft); white-space: nowrap; }
.cl-date-week { display: flex; gap: 8px; }
.cl-date-week span { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 999px; font-size: 13px; color: var(--lg-ink-soft); background: var(--lg-well); box-shadow: var(--lg-well-edge); }
.cl-date-week span.on { color: var(--lg-ink); background: var(--lg-lit); box-shadow: var(--lg-lit-edge); }
.cl-date-time { display: none; font-size: 20px; line-height: 1; font-variant-numeric: tabular-nums; }
/* on a big screen the calendar stays up (a phone shows it when asked) */
/* the calendar: out only when the clock is tapped */
.cl-date-wrap { transition: opacity .35s ease, transform .35s ease, visibility .35s; }
.cl-date-wrap:not([data-open]) { opacity: 0; transform: translateY(-6px); visibility: hidden; pointer-events: none; }
.cl-date-card { cursor: pointer; }

/* the map: a round window in a glass rim */
.cl-minimap { display: block; padding: 8px; border: 0; border-radius: 50%; cursor: pointer;
  transition: transform .2s cubic-bezier(.3, 1.4, .5, 1); }
.cl-minimap:hover { transform: scale(1.02); }
.cl-minimap canvas { border-radius: 50%; }
.cl-minimap::after { content: ''; position: absolute; inset: 8px; border-radius: 50%; pointer-events: none;
  background: radial-gradient(120% 60% at 30% 0%, rgba(255, 255, 255, .3), rgba(255, 255, 255, 0) 55%);
  box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, .6), inset 0 10px 18px rgba(255, 255, 255, .2), inset 0 -10px 22px rgba(10, 40, 70, .24); }

/* the full map: the sheet and its legend beside it (under it on a narrow screen) */
.cl-map-chip { width: 46px; height: 46px; display: grid; place-items: center; border-radius: 50%; border: 3px solid; background: #fffaf0; font-size: 18px; }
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

.cl-pill { position: relative; isolation: isolate; border-radius: 999px; padding: 7px 16px; font-weight: 700; font-size: 14px;
  display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.cl-pill:not(.cl-lg)::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: rgba(255, 252, 245, .96); box-shadow: var(--ui-shadow); }

.cl-backdrop { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: auto; animation: cl-fade .18s ease-out; }
/* a window that draws all of itself (\`bare\`) stands where it asks to */
.cl-backdrop.left { justify-content: flex-start; padding-left: 4vw; }
.cl-backdrop.right { justify-content: flex-end; padding-right: 4vw; }
.cl-backdrop.bottom { align-items: flex-end; padding-bottom: 5vh; }


.cl-toasts { position: absolute; top: var(--cl-toast-top, max(18px, env(safe-area-inset-top))); left: 50%; transform: translateX(-50%); display: flex; flex-direction: column;
  gap: 8px; align-items: center; width: max-content; max-width: calc(100vw - 32px); }
/* a toast is of the HUD: a drop of the same glass */
.cl-toast { border-radius: 999px; padding: 9px 20px; font-size: 15px; text-align: center; max-width: 100%;
  animation: cl-pop .28s var(--ui-spring); display: flex; gap: 8px; align-items: center; transition: transform .25s ease; }
.cl-toast.leaving { animation: cl-pop-out .22s ease-in forwards; }
.cl-toast img { width: 28px; height: 28px; }
@keyframes cl-pop { from { transform: scale(.85); opacity: 0 } to { transform: scale(1); opacity: 1 } }
@keyframes cl-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes cl-fade-out { to { opacity: 0 } }
.cl-loading { position: absolute; inset: 0; z-index: 50; pointer-events: auto; display: grid; place-items: center;
  background: radial-gradient(circle at 50% 45%, #fffaf0, #f4e6cf);
  animation: cl-iris-in var(--cl-veil-ms) cubic-bezier(.5, 0, .3, 1) both; }
.cl-loading.leaving { animation: cl-iris-out var(--cl-veil-ms) cubic-bezier(.6, 0, .4, 1) both; pointer-events: none; }
.cl-loading-card { display: flex; flex-direction: column; align-items: center; gap: 10px; color: var(--ui-text);
  animation: cl-rise .4s .1s ease-out both; }
.cl-loading.leaving .cl-loading-card { animation: cl-fade-out calc(var(--cl-veil-ms) * .5) ease-in forwards; }
.cl-loading-icon { animation: cl-bob 1.6s ease-in-out infinite; filter: drop-shadow(0 6px 8px rgba(110, 80, 70, .18)); }
.cl-loading-title { font-size: 22px; font-weight: 800; letter-spacing: .01em; }
.cl-loading-dots { display: flex; gap: 7px; }
.cl-loading-dots i { width: 8px; height: 8px; border-radius: 50%; background: var(--ui-accent); animation: cl-dot 1s ease-in-out infinite; }
.cl-loading-dots i:nth-child(2) { animation-delay: .15s; }
.cl-loading-dots i:nth-child(3) { animation-delay: .3s; }
@keyframes cl-dot { 0%, 100% { transform: translateY(0); opacity: .5 } 40% { transform: translateY(-6px); opacity: 1 } }
@keyframes cl-iris-in { from { clip-path: circle(0% at 50% 50%) } to { clip-path: circle(75% at 50% 50%) } }
@keyframes cl-iris-out { from { clip-path: circle(75% at 50% 50%) } to { clip-path: circle(0% at 50% 50%) } }
@media (prefers-reduced-motion: reduce) { .cl-loading, .cl-loading.leaving { animation-name: cl-fade; } .cl-loading.leaving { animation-name: cl-fade-out; } }
@keyframes cl-pop-out { to { transform: scale(.9); opacity: 0 } }
@keyframes cl-rise { from { transform: translateY(8px); opacity: 0 } to { transform: none; opacity: 1 } }
.cl-backdrop.leaving { animation: cl-fade-out .22s ease-in forwards; pointer-events: none; background: transparent; backdrop-filter: none; }
.cl-backdrop.leaving > * { animation: cl-pop-out .22s ease-in forwards; }
/* whatever joins the HUD slides in softly */
.cl-slot > * { animation: cl-rise .35s cubic-bezier(.3, 1.2, .5, 1); }
.cl-bells-float { position: absolute; right: 12px; top: 100%; font-weight: 800; font-size: 14px; white-space: nowrap; pointer-events: none;
  text-shadow: 0 1px 0 #fff, 0 0 6px #fff; animation: cl-float 1.4s ease-out forwards; }
@keyframes cl-float { 0% { transform: translateY(6px); opacity: 0 } 15% { transform: translateY(0); opacity: 1 } 100% { transform: translateY(-34px); opacity: 0 } }
.cl-title { position: absolute; inset: 0; pointer-events: auto; display: flex; align-items: center; gap: 24px;
  padding: max(4vh, calc(env(safe-area-inset-top) + 18px)) max(5vw, env(safe-area-inset-right)) max(4vh, calc(env(safe-area-inset-bottom) + 18px)) max(5vw, env(safe-area-inset-left));
  overflow: auto; container-type: inline-size;
  background: linear-gradient(90deg, rgba(255, 250, 240, .73), rgba(255, 250, 240, .38) 30%, transparent 62%); animation: cl-fade .5s ease-out; }
.cl-title-side { display: flex; flex-direction: column; align-items: flex-start; gap: 26px; flex: none; }
.cl-title-logo { margin: 0; line-height: 0; filter: drop-shadow(0 6px 0 rgba(110, 80, 70, .28)); animation: cl-bob 5s ease-in-out infinite; }
.cl-title-logo img { display: block; width: clamp(280px, 36vw, 460px); height: auto; }
.cl-title-menu { display: flex; flex-direction: column; gap: 10px; width: 270px; }
.cl-title-btn { display: block; border: 0; border-radius: 24px; padding: 14px 24px; text-align: left; cursor: pointer; color: var(--sh-ink); font: 800 19px var(--ui-font);
  background: color-mix(in srgb, #fff 66%, transparent); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .7), var(--ui-shadow);
  transition: transform var(--sh-morph), border-radius var(--sh-morph), background-color .16s; }
.cl-title-btn small { display: block; font-size: 13px; font-weight: 700; color: var(--sh-soft); margin-top: 2px; }
.cl-title-btn:hover, .cl-title-btn.on, .cl-title-btn.main { background: #fff; }
.cl-title-btn:hover, .cl-title-btn.on { transform: translateX(6px); border-radius: 32px; }
.cl-title-btn:active { transform: scale(.97); }
.cl-title .cl-sheet-stand { position: relative; inset: auto; margin: auto; flex: 0 1 auto; min-width: 0; max-height: calc(94dvh / var(--ui-zoom)); gap: 18px; }
@container (max-width: 1000px) {
  .cl-title:has(.cl-sheet-stand) .cl-title-side, .cl-title:has(.cl-sheet-stand) .cl-title-version { display: none; }
}
/* (a gamepad: the mouse's arrow is away) */
:root[data-device='gamepad'], :root[data-device='gamepad'] * { cursor: none !important; }
.cl-padhints.cl-lg { position: absolute; z-index: 45; right: max(20px, env(safe-area-inset-right)); bottom: max(14px, env(safe-area-inset-bottom)); display: flex; align-items: center; gap: 8px;
  padding: 8px 16px; border-radius: 999px; font-size: 14px; pointer-events: none; white-space: nowrap; }
.cl-padhints b { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 6px; border-radius: 999px; background: rgba(255, 255, 255, .7); font-size: 12px; }
.cl-padhints b:not(:first-child) { margin-left: 8px; }
.cl-padhints b + b.more { margin-left: 0; }
.cl-title-busy { display: flex; align-items: center; gap: 12px; font-weight: 800; font-size: 18px; background: color-mix(in srgb, #fff 80%, transparent);
  border-radius: 999px; padding: 12px 24px; box-shadow: var(--ui-shadow); }
.cl-title-dots { display: inline-flex; gap: 5px; }
.cl-title-dots i { width: 9px; height: 9px; border-radius: 50%; background: var(--ui-accent); }
.cl-title .cl-pill { white-space: normal; max-width: min(420px, 88vw); }
.cl-title-version { position: fixed; left: max(16px, env(safe-area-inset-left)); bottom: max(12px, env(safe-area-inset-bottom)); font-size: 12px; font-weight: 700; color: #fff; text-shadow: 0 1px 3px rgba(90, 70, 60, .6); pointer-events: none; }
@keyframes cl-bob { 50% { transform: translateY(-6px) } }
@media (max-width: 760px) {
  .cl-title { flex-direction: column; justify-content: flex-start; }
  .cl-title-side { align-items: center; text-align: center; gap: 16px; }
  .cl-title:has(.cl-sheet-stand) .cl-title-side, .cl-title:has(.cl-sheet-stand) .cl-title-version { display: none; }
  .cl-title .cl-sheet-stand { width: 100%; }
}
}
/* a phone, either way up: what is in hand shows by its picture alone (the name sits on its tooltip) */
@media (max-width: 560px), (max-height: 540px) { .cl-ui[data-touch] .cl-held-name { display: none; } }
@media (max-width: 560px) {
  .cl-slot-hud\\.topLeft { max-width: 52vw; }
  .cl-slot-hud\\.topRight { gap: 6px; }
  .cl-slot-hud\\.topRight .cl-pill { padding: 5px 11px; font-size: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-title-logo, .cl-toast { animation: none !important; }
}
/* fingers: every target at least ~44 px, no text selection or long-press menus, room for the notch */
.cl-ui[data-touch] { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
.cl-ui[data-touch] .cl-title-btn { padding: 15px 24px; }
.cl-ui[data-touch] .cl-phone-tile { width: 70px; height: 70px; font-size: 34px; }
.cl-ui[data-touch] .cl-phone-back { width: 44px; height: 44px; }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft, .cl-ui[data-touch] .cl-slot-hud\\.bottomRight { bottom: max(18px, env(safe-area-inset-bottom)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft { left: max(18px, env(safe-area-inset-left)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomRight { right: max(18px, env(safe-area-inset-right)); }
/* a narrower screen (\`ui/scale.ts\` says so; phones have their own places below): the tool bar takes the whole of the bottom, the corners stand over it */
@media (min-width: 561px) and (min-height: 541px) {
  :root[data-ui-narrow] .cl-ui { --cl-over-bar: calc(var(--cl-hud-edge) + var(--cl-dock-h) + 14px); --cl-map-size: clamp(120px, 24 * var(--ui-vh), 200px);
    --cl-time-bottom: var(--cl-over-bar); --cl-map-bottom: calc(var(--cl-time-bottom) + 60px); }
  :root[data-ui-narrow] .cl-slot-hud\\.dock { --cl-dock-side: 16px; }
  :root[data-ui-narrow] .cl-slot-hud\\.bottomLeft { bottom: var(--cl-map-bottom); }
  :root[data-ui-narrow] .cl-slot-hud\\.bottomRight { bottom: var(--cl-over-bar); }
}
@media (max-width: 1020px) {
  .cl-slot-hud\\.dock { gap: 12px; }
  .cl-dock-btn.small { padding: 18px; }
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
    --cl-clock-w: 76px; --cl-toast-top: calc(var(--cl-top) + 48px); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.top { top: var(--cl-top); left: auto; right: var(--cl-right); margin: 0; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-clock-top { display: block; padding: 12px 16px; font-size: 16px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-clock-corner, :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.time { display: none; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-photo { position: fixed; top: var(--cl-top); right: calc(var(--cl-right) + var(--cl-clock-w) + 10px); padding: 8px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-photo .cl-icon-lg { display: none; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-photo .cl-icon-sm { display: block; }
  /* the camera button stays with the clock even before there are tools */
  .cl-slot-hud\\.dock:not(:has(.cl-tools)) > .cl-dock-photo { display: grid; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topLeft { top: max(20px, env(safe-area-inset-top)); left: max(24px, env(safe-area-inset-left)); }
  /* the calendar: only when asked, over the top of the screen */
  .cl-date-wrap { position: fixed; top: var(--cl-top); left: max(12px, env(safe-area-inset-left)); right: var(--cl-right); z-index: 2; }
  .cl-date-card { width: auto; max-width: none; padding: 24px 32px; gap: 12px; }
  .cl-date-title { font-size: 32px; }
  .cl-date-sub { font-size: 24px; }
  .cl-date-week { gap: 8px; }
  .cl-date-week span { width: 44px; height: 44px; }
  .cl-date-time { display: block; }
  .cl-date-week { flex-wrap: wrap; justify-content: center; }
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
  .cl-ui[data-layout='minimal'] { --cl-top: max(24px, env(safe-area-inset-top)); --cl-right: max(24px, env(safe-area-inset-right)); --cl-clock-w: 103px; --cl-map-size: 159px; }
  .cl-ui[data-layout='minimal'] .cl-clock-top { padding: 12px 24px; font-size: 20px; }
  .cl-ui[data-layout='minimal'] .cl-dock-photo { padding: 12px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomLeft { bottom: auto; left: auto; top: calc(var(--cl-top) + 40px); right: var(--cl-right); }
  .cl-ui[data-layout='minimal'] .cl-slot-hud\\.bottomLeft { top: calc(var(--cl-top) + 46px); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock { bottom: var(--cl-bot); left: 0; right: 0; max-width: calc(100% - 18px); flex-direction: column; gap: 16px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-tools { max-width: 100%; padding: 10px; gap: 8px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets { order: -1; padding: 16px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topRight { top: calc(var(--cl-top) + 40px + var(--cl-map-size) + 24px); right: var(--cl-right); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomRight { bottom: var(--cl-over-dock); right: var(--cl-right); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottom { bottom: var(--cl-over-dock); }
  .cl-toasts { top: auto; bottom: var(--cl-over-dock); flex-direction: column-reverse; }
}
/*
 * A phone on its side: the map in the bottom left corner, the pill of small tools and the pockets
 * along the bottom, the phone (smaller) in the top left; the title's logo beside its menu.
 */
@media (max-height: 540px) and (min-aspect-ratio: 11/10) {
  .cl-ui { --cl-map-size: 104px; }
  .cl-title { flex-direction: row; justify-content: center; padding: 3vh 4vw; }
  .cl-title-side { flex-direction: row; align-items: center; text-align: left; gap: 32px; }
  .cl-title-logo img { width: clamp(220px, 38vw, 340px); }
  .cl-title-menu { gap: 8px; width: 240px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-title-btn { padding: 8px 20px; }
  .cl-ui .cl-phonebtn-shot { width: 44px; height: 67px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomLeft { bottom: max(12px, env(safe-area-inset-bottom)); left: max(12px, env(safe-area-inset-left)); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock { bottom: max(12px, env(safe-area-inset-bottom)); --cl-dock-side: calc(max(12px, env(safe-area-inset-left)) * 2 + var(--cl-map-size) + 16px); gap: 12px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-tools { padding: 8px; gap: 8px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-btn.tool { flex-basis: 48px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets { padding: 12px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets .cl-icon-lg { display: none; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets .cl-icon-sm { display: block; }
  /* the answers of a talk reach up to the top: the clock, the camera and the weather step aside */
  .cl-ui:has(.cl-choices) :is(.cl-slot-hud\\.top, .cl-slot-hud\\.topRight, .cl-dock-photo) { opacity: 0; visibility: hidden; }
  .cl-date-wrap { left: 50%; right: auto; transform: translateX(-50%); }
  .cl-date-wrap:not([data-open]) { transform: translate(-50%, -6px); }
  .cl-date-card { width: 420px; padding: 16px 28px; gap: 8px; }
  .cl-date-title { font-size: 26px; }
  .cl-date-sub { font-size: 19px; }
  .cl-date-week { flex-wrap: nowrap; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topRight { top: calc(var(--cl-top) + 52px); right: var(--cl-right); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomRight { bottom: calc(max(12px, env(safe-area-inset-bottom)) + 76px); right: var(--cl-right); }
}
${SHEET_CSS}${CONTROLS_CSS}${READING_CSS}`
