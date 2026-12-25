import calendarPattern from './assets/calendar-pattern.png'
import glassPattern from './assets/pattern.jpg'
import { windowPatternCss } from './windowPatterns'

/** Shared look of all game UI: warm paper windows — a faint drifting motif, a soft wave round the edge — dark liquid glass over the island, espresso text. */
export const UI_CSS = /* css */ `
${windowPatternCss('#a9773f', 0.085)}
/* Two materials, no more: warm paper for what is read and chosen (windows, talk), dark glass for what floats over the island (the HUD, toasts). */
:root {
  --ui-bg: #fffcf5;
  --ui-bg-2: #f4ebdb;
  --ui-line: #e7d9c0;
  --ui-ink: #4a3a30;
  --ui-text: #544339;
  --ui-text-soft: #7f6a5b;
  --ui-accent: #5ec9a7;
  --ui-accent-deep: #3dab88;
  --ui-accent-hover: #44b691;
  --ui-accent-edge: #2e8b6d;
  --ui-accent-ink: #2f8f70;
  --ui-accent-wash: #e8f7f1;
  --ui-gold: #f5c358;
  --ui-shadow: 0 6px 18px rgba(96, 70, 54, .14), 0 1px 3px rgba(96, 70, 54, .08);
  --ui-shadow-window: 0 18px 40px rgba(78, 56, 44, .28);
  --ui-spring: cubic-bezier(.3, 1.4, .5, 1);
  --ui-zoom: 1;
  /* a hundredth of the window in the interface's own pixels (plain vw and vh are zoomed with it) */
  --ui-vw: calc(1vw / var(--ui-zoom));
  --ui-vh: calc(1vh / var(--ui-zoom));
  --ui-font: "Nunito", ui-rounded, "SF Pro Rounded", "Varela Round", system-ui, sans-serif;
  /* liquid glass: the HUD floats over the island, frosted, with slowly drifting luminous patterns */
  --ui-glass: rgba(255, 255, 255, .26);
  --ui-glass-dim: var(--lg-film-dim, rgba(0, 0, 0, .46));
  --ui-glass-blur: blur(calc(var(--lg-frost, 5px) * 3)) saturate(1.5);
  --ui-glass-edge: inset 0 1.5px 0 rgba(255, 255, 255, .6), inset 0 -1px 0 rgba(255, 255, 255, .18), 0 12px 30px rgba(30, 38, 60, .2);
  --ui-glass-text: 0 1px 2px rgba(20, 26, 42, .46);
  /* HUD tokens: edge inset, tool bar height, the map (its window; the rim adds 16 px) clear of the tool bar */
  --cl-hud-edge: 24px;
  --cl-dock-h: 84px;
  --cl-map-size: clamp(120px, min(32vh, 50vw - 346px), 244px);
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
.cl-ui[data-cinema] .cl-slot:not(.cl-slot-screen) { opacity: 0; visibility: hidden; pointer-events: none; }
.cl-ui[data-cinema] .cl-slot:not(.cl-slot-screen) > * { pointer-events: none; }
.cl-slot-screen > * { pointer-events: none; }
.cl-slot-hud\\.topLeft { top: 20px; left: var(--cl-hud-edge); flex-direction: column; align-items: flex-start; }
.cl-slot-hud\\.topRight { top: var(--cl-hud-edge); right: var(--cl-hud-edge); flex-direction: column; align-items: flex-end; }
.cl-slot-hud\\.top { top: var(--cl-hud-edge); left: 0; right: 0; margin: 0 auto; width: max-content; flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottomLeft { bottom: 54px; left: var(--cl-hud-edge); align-items: flex-end; }
/* the clock between the camera's turn buttons, across the foot of the map */
.cl-slot-hud\\.time { bottom: 42px; left: calc(var(--cl-hud-edge) + var(--cl-map-size) / 2 + 8px); transform: translateX(-50%); align-items: center; gap: 12px; }
.cl-slot-hud\\.time:not(:has(.cl-clock-corner)) { display: none; }
.cl-slot-hud\\.bottomRight { bottom: var(--cl-hud-edge); right: var(--cl-hud-edge); align-items: flex-end; gap: 12px; }
.cl-slot-hud\\.bottom { bottom: calc(var(--cl-hud-edge) + var(--cl-dock-h) + 12px); left: 50%; transform: translateX(-50%); flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottom > * { pointer-events: none; }
/* the tool bar: glass drops side by side along the bottom — the camera, the pill of tools, the pockets */
.cl-slot-hud\\.dock { bottom: var(--cl-hud-edge); --cl-dock-side: calc(var(--cl-hud-edge) * 2 + var(--cl-map-size) + 16px);
  left: var(--cl-dock-side); right: var(--cl-dock-side); margin: 0 auto; width: max-content; max-width: calc(100vw - var(--cl-dock-side) * 2); align-items: center; gap: 24px; }
.cl-slot-hud\\.dock:empty { display: none; }

/* liquid glass, as drawn in the design: the lens itself is the renderer's (\`ui.useGlass\`); over it a
   faint pattern and a dark film, a fine dark line around. Without the renderer's glass, a frosted backdrop. */
.cl-lg { position: relative; isolation: isolate; color: #fff; background: var(--lg-film, rgba(0, 0, 0, .16)); box-shadow: 0 0 0 1px var(--lg-rim, rgba(0, 0, 0, .32)), 0 10px 26px var(--lg-shadow, transparent);
  font-family: var(--ui-font); font-weight: 800; --ui-text: #fff; --ui-text-soft: rgba(255, 255, 255, .66); }
.cl-lg::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none;
  background: var(--lg-pat, url("${glassPattern}") 0 0 / 166px 166px); opacity: calc(var(--lg-pattern, .2) * var(--lg-pat-k, 1)); }
.cl-ui:not([data-lglass]) .cl-lg { -webkit-backdrop-filter: blur(var(--lg-frost, 5px)) saturate(1.3); backdrop-filter: blur(var(--lg-frost, 5px)) saturate(1.3); }

/* glass: a frosted layer under the content (text stays crisp), slowly drifting light pattern over it */
.cl-glass { position: relative; isolation: isolate; color: #fff; text-shadow: var(--ui-glass-text); --ui-text: #fff; --ui-text-soft: rgba(255, 255, 255, .8); }
.cl-glass::before, .cl-slot .cl-pill::before, .cl-minimap::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none;
  background: var(--glass-bg, var(--ui-glass));
  -webkit-backdrop-filter: var(--ui-glass-blur); backdrop-filter: var(--ui-glass-blur); box-shadow: var(--ui-glass-edge); }
/* liquid glass drawn by the renderer under elements with \`ui.useGlass\`: their CSS glass steps aside */
.cl-ui[data-lglass] [data-glass]:not(.cl-lg)::before { display: none; }
/* HUD pills use tinted frosted glass so labels ("Закопать", "Трава") stay crisp on white snow and bright sand */
.cl-slot .cl-pill { --glass-bg: var(--ui-glass-dim); }
.cl-slot .cl-pill { filter: none; color: #fff; text-shadow: var(--ui-glass-text); --ui-text: #fff; --ui-text-soft: rgba(255, 255, 255, .82); }
.cl-glass .cl-key, .cl-modes .cl-key, .cl-slot .cl-pill .cl-key { background: rgba(255, 255, 255, .22); border-color: rgba(255, 255, 255, .42); color: #fff; text-shadow: none; }

.cl-dock-btn { flex: none; display: grid; place-items: center; border: 0; border-radius: 999px; color: #fff; cursor: pointer; pointer-events: auto;
  transition: transform .16s cubic-bezier(.3, 1.4, .5, 1); }
.cl-dock-btn:hover { transform: scale(1.04); }
.cl-dock-btn:active { transform: scale(.94); }
.cl-icon { display: block; flex: none; }
.cl-flip { transform: scaleX(-1); }
/* a round glass button: 80 px in the tool bar, 48 px by the clock */
.cl-dock-btn.small { padding: 24px; }
.cl-slot-hud\\.time .cl-dock-btn.small { padding: 12px; }
/* the tools: a glass pill of 60 px wells, the one in hand ringed */
/* many tools: the pill keeps clear of the map and scrolls */
.cl-tools { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 999px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.cl-dock-btn.tool { width: 60px; height: 60px; padding: 7px; border-radius: 40px; border: 1px solid rgba(255, 255, 255, .12);
  background: linear-gradient(180deg, rgba(0, 0, 0, .32), rgba(0, 0, 0, 0)); }
.cl-dock-btn.tool[aria-pressed='true'] { padding: 4px; border: 4px solid rgba(255, 255, 255, .5);
  background: linear-gradient(180deg, rgba(0, 0, 0, .44), rgba(102, 102, 102, .44)); box-shadow: 0 0 0 2px rgba(255, 255, 255, .24); }
.cl-dock-btn.tool img { display: block; width: 44px; height: 44px; pointer-events: none; }
.cl-dock-btn.tool:empty { cursor: default; opacity: .6; }
.cl-dock-btn.tool:empty:hover, .cl-dock-btn.tool:empty:active { transform: none; }
/* the pockets: one glass panel of round cells — the pockets, a line, the quick bar — and glass pills under it */
.cl-pockets-wrap { display: flex; flex-direction: column; align-items: center; gap: 12px; max-width: calc(96vw / var(--ui-zoom)); }
.cl-pockets { --cl-gap: 8px; --cl-pad: 18px; --cl-cell: min(48px, (96vw / var(--ui-zoom) - 2 * var(--cl-pad) - (var(--cl-columns) - 1) * var(--cl-gap)) / var(--cl-columns));
  display: flex; flex-direction: column; align-items: center; gap: var(--cl-pad); padding: var(--cl-pad); border-radius: 32px; --lg-pat-k: 0; }
.cl-pockets-grid { display: grid; grid-template-columns: repeat(var(--cl-columns), var(--cl-cell)); gap: var(--cl-gap); }
.cl-pockets-line { align-self: stretch; height: 1px; margin: 0; border: 0; background: rgba(255, 255, 255, .16); }
.cl-pockets-bar, .cl-pockets-extras { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--cl-gap, 6px); }
.cl-cell { position: relative; flex: none; display: grid; place-items: center; width: var(--cl-cell, 48px); height: var(--cl-cell, 48px); padding: 0; border-radius: 50%; color: #fff; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, .18); background: rgba(255, 255, 255, .13); font: inherit;
  transition: transform .15s cubic-bezier(.3, 1.4, .5, 1), background-color .15s, border-color .15s, box-shadow .15s; }
.cl-cell:empty { cursor: default; }
.cl-cell:not(:empty):not([aria-pressed='true']):hover { background: rgba(255, 255, 255, .22); }
.cl-cell img { display: block; width: 84%; height: 84%; pointer-events: none; }
.cl-cell[aria-pressed='true'] { background: rgba(8, 14, 10, .56); border-color: rgba(0, 0, 0, .34); box-shadow: 0 0 0 2px rgba(0, 0, 0, .22); }
.cl-cell[data-carried] { box-shadow: 0 0 0 3px var(--ui-gold); }
.cl-cell:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }
.cl-cell-count { position: absolute; right: -3px; bottom: -3px; min-width: 18px; padding: 0 5px; border-radius: 999px; background: rgba(8, 14, 10, .7); font-size: 11px; font-weight: 800; line-height: 18px; }
.cl-gpill { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border-radius: 999px; font-size: 16px; line-height: 20px; white-space: nowrap; font-variant-numeric: tabular-nums; }
/* dragging a thing between cells (ui.useSlotDrag): its picture under the pointer, the cell it left, the cell it would land on */
[data-cl-full] { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
[data-dragging] img { opacity: .22; }
[data-drop-over] { transform: scale(1.1); }
.cl-cell[data-drop-over], .cl-dock-btn[data-drop-over] { background: rgba(255, 255, 255, .36); border-color: rgba(255, 255, 255, .8); box-shadow: 0 0 0 2px rgba(255, 255, 255, .5); }
.cl-slotbox[data-drop-over] { border-color: var(--ui-accent); background: var(--ui-accent-wash); box-shadow: 0 0 0 3px rgba(94, 201, 167, .3); }
.cl-drag-ghost { position: fixed; left: 0; top: 0; z-index: 1000; pointer-events: none; will-change: transform; filter: drop-shadow(0 8px 10px rgba(0, 0, 0, .35)); }
.cl-drag-ghost img { display: block; width: 100%; height: 100%; }
:root[data-cl-drag], :root[data-cl-drag] * { cursor: grabbing !important; }
.cl-modes { display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 999px; pointer-events: auto; }
.cl-modes button { border: 0; border-radius: 999px; padding: 9px 14px; background: transparent; color: #fff; font: inherit; font-size: 14px; cursor: pointer; white-space: nowrap; }
.cl-modes button[aria-pressed='true'] { background: rgba(255, 255, 255, .3); box-shadow: 0 0 0 1px rgba(255, 255, 255, .35) inset; }
.cl-modes .cl-key { margin: 0 8px 0 4px; }
.cl-ui[data-touch] .cl-modes .cl-key { display: none; }
.cl-modes button:focus-visible, .cl-dock-btn:focus-visible, .cl-clock:focus-visible, .cl-minimap:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }

/* the clock: a glass pill — under the map (big screens), at the top right (phones); a tap shows the calendar */
.cl-clock { border: 0; cursor: pointer; border-radius: 999px; padding: 12px 24px; font: 800 24px/1 var(--ui-font); color: #fff; font-variant-numeric: tabular-nums; }
.cl-clock.cl-lg { --lg-film: var(--lg-film-dim); } /* (it lies on the map's white rim) */
.cl-clock-top { display: none; }
/* two sizes of an icon: the big one here, the small one on phones */
.cl-icon-sm { display: none; }
/* the calendar: the date, the sign and the moon, the week */
.cl-date-card { width: 420px; max-width: calc(100vw - 32px); padding: 24px 32px; border-radius: 32px; display: flex; flex-direction: column; align-items: center; gap: 12px;
  text-align: center; --lg-pat: url("${calendarPattern}") 0 0 / 320px 320px; --lg-pat-k: .4; transition: opacity .5s ease, transform .5s ease; }
.cl-date-title { font-size: 32px; line-height: 1.1; white-space: nowrap; }
.cl-date-sub { font-size: 24px; color: rgba(255, 255, 255, .66); white-space: nowrap; }
.cl-date-week { display: flex; gap: 8px; }
.cl-date-week span { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 999px; font-size: 12px; color: rgba(255, 255, 255, .66);
  background: rgba(255, 255, 255, .1); border: 1px solid rgba(255, 255, 255, .12); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); }
.cl-date-week span.on { background: rgba(255, 255, 255, .16); border: 2px solid rgba(255, 255, 255, .44); }
.cl-date-time { display: none; font-size: 20px; line-height: 1; font-variant-numeric: tabular-nums; }
/* on a big screen the calendar stays up (a phone shows it when asked) */
/* the calendar: out only when the clock is tapped */
.cl-date-wrap { transition: opacity .35s ease, transform .35s ease, visibility .35s; }
.cl-date-wrap:not([data-open]) { opacity: 0; transform: translateY(-6px); visibility: hidden; pointer-events: none; }
.cl-date-card { cursor: pointer; }

/* the map: a round window in a glass rim */
.cl-minimap { position: relative; isolation: isolate; display: block; padding: 8px; border: 0; border-radius: 50%; background: none; cursor: pointer;
  transition: transform .2s cubic-bezier(.3, 1.4, .5, 1); }
.cl-minimap:hover { transform: scale(1.02); }
.cl-minimap canvas { border-radius: 50%; }
.cl-minimap::after { content: ''; position: absolute; inset: 8px; border-radius: 50%; pointer-events: none;
  background: radial-gradient(120% 60% at 30% 0%, rgba(255, 255, 255, .3), rgba(255, 255, 255, 0) 55%);
  box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, .6), inset 0 10px 18px rgba(255, 255, 255, .2), inset 0 -10px 22px rgba(10, 40, 70, .24); }

/* the full map: the sheet and its legend beside it (under it on a narrow screen) */
.cl-map-full { display: flex; gap: 18px; align-items: flex-start; justify-content: center; }
.cl-map-sheet { border-radius: 28px; overflow: hidden; border: 4px solid #fffaf0; box-shadow: 0 2px 10px rgba(74, 59, 48, .18); }
.cl-map-legend { flex: 0 1 210px; min-width: 150px; display: flex; flex-direction: column; gap: 8px; font-size: 14px; }
.cl-map-name { font-weight: 800; font-size: 18px; }
.cl-map-row { display: flex; align-items: center; gap: 10px; }
.cl-map-chip { flex: 0 0 auto; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; border: 2.5px solid; background: #fffaf0; font-size: 13px; }
.cl-map-note { font-size: 13px; color: var(--ui-text-soft); }
@media (max-width: 760px) { .cl-map-full { flex-direction: column; align-items: center; } .cl-map-legend { flex: none; width: 100%; } }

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
.cl-pill::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: rgba(255, 252, 245, .96); box-shadow: var(--ui-shadow); }
.cl-key { display: inline-block; min-width: 22px; padding: 1px 7px; border-radius: 8px; background: var(--ui-bg-2);
  border: 1.5px solid var(--ui-line); font-size: 12px; font-weight: 800; text-align: center; color: var(--ui-text-soft); }

.cl-backdrop { position: absolute; inset: 0; background: rgba(74, 58, 66, .22); backdrop-filter: blur(4px);
  display: flex; align-items: center; justify-content: center; pointer-events: auto; animation: cl-fade .18s ease-out; }
.cl-backdrop.clear { background: transparent; backdrop-filter: none; }
.cl-backdrop.left { justify-content: flex-start; padding-left: 4vw; }
.cl-backdrop.right { justify-content: flex-end; padding-right: 4vw; }
.cl-backdrop.bottom { align-items: flex-end; padding-bottom: 5vh; }
.cl-window { position: relative; isolation: isolate; border-radius: 28px; --cl-wave-amp: 5;
  filter: drop-shadow(0 18px 36px rgba(78, 56, 44, .22)) drop-shadow(0 4px 10px rgba(78, 56, 44, .09));
  min-width: min(300px, calc(92vw / var(--ui-zoom))); max-width: min(calc(92vw / var(--ui-zoom)), 720px); animation: cl-pop .28s cubic-bezier(.3, 1.35, .5, 1); }
/* a sheet of warm paper: a faint motif of its own drifts under the text, and one soft wave runs round its edge, corners and all (ui/waveEdge.ts) */
.cl-window::before, .cl-dialogue::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit;
  background: var(--ui-pat, none) 0 0 / var(--ui-pat-size, 40px), linear-gradient(175deg, #fffdf8, #fbf4e7);
  clip-path: var(--cl-wave-clip, none); animation: cl-pat-drift 48s linear infinite; }
@keyframes cl-pat-drift { to { background-position: var(--ui-pat-size, 40px) calc(var(--ui-pat-size, 40px) * -1), 0 0; } }
.cl-window-inner { max-height: calc(86vh / var(--ui-zoom)); overflow: auto; border-radius: inherit; }
.cl-window-inner:has(> .cl-window-body > .cl-window-layout), .cl-title-panel:has(.cl-window-layout) {
  display: flex; flex-direction: column; overflow: hidden; }
.cl-window-layout, .cl-window-body:has(> .cl-window-layout) { display: flex; flex-direction: column; min-height: 0; }
.cl-window-inner:has(.cl-window-layout) > .cl-window-body, .cl-title-panel:has(.cl-window-layout) > .cl-window-body { padding-bottom: 0; }
.cl-window-scroll { min-height: 0; overflow: auto; padding: 4px 4px 12px; }
.cl-window-actions { flex: none; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 10px 0 14px;
  border-top: 1px solid var(--ui-line); }
.cl-window-inner:has(.cl-dialogue-wrap) { overflow: visible; }
.cl-window.wide { max-width: min(calc(96vw / var(--ui-zoom)), 1040px); }
.cl-window-body > * { max-width: 100%; }
.cl-window-title { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 20px 22px 8px 26px; font-size: 21px; font-weight: 800; letter-spacing: -.015em; color: var(--ui-ink); }
.cl-window-body { padding: 8px 26px 26px; }
/* the window's buttons stay in reach while its content scrolls (short screens) */
.cl-window-foot { position: sticky; bottom: -26px; z-index: 1; margin: 0 -18px -22px; padding: 14px 18px 18px;
  background: linear-gradient(rgba(250, 241, 226, 0), rgba(250, 241, 226, .94) 18px); border-radius: 0 0 22px 22px; }
.cl-close { border: 0; background: var(--ui-bg-2); color: var(--ui-text-soft); width: 34px; height: 34px; border-radius: 50%;
  font-size: 18px; font-weight: 800; cursor: pointer; display: grid; place-items: center;
  transition: transform .18s var(--ui-spring), background-color .16s, color .16s; }
.cl-close:hover { background: var(--ui-line); color: var(--ui-ink); transform: scale(1.06); }
.cl-close:active { transform: scale(.94); }

/* buttons: one plain colour each — the green one is the step forward, the paper one everything else */
.cl-btn { border: 0; border-radius: 999px; padding: 9px 20px; font: 800 14px var(--ui-font); cursor: pointer;
  background: var(--ui-accent-deep); color: #fff; box-shadow: 0 2px 0 var(--ui-accent-edge);
  transition: transform .16s var(--ui-spring), background-color .15s, box-shadow .15s; }
.cl-btn:hover { background: var(--ui-accent-hover); transform: translateY(-1px); box-shadow: 0 3px 0 var(--ui-accent-edge); }
.cl-btn:active { transform: translateY(2px); box-shadow: 0 0 0 var(--ui-accent-edge); }
.cl-btn.secondary { background: var(--ui-bg-2); color: var(--ui-text); box-shadow: inset 0 0 0 1px var(--ui-line), 0 2px 0 rgba(120, 90, 70, .1); }
.cl-btn.secondary:hover { background: #f9f2e4; box-shadow: inset 0 0 0 1.5px var(--ui-accent), 0 3px 0 rgba(120, 90, 70, .1); }
.cl-btn.secondary:active { box-shadow: inset 0 0 0 1.5px var(--ui-accent); }
.cl-btn:disabled { opacity: .5; cursor: default; transform: none; filter: saturate(.6); box-shadow: none; }
/* tabs and the choices of a setting: quiet chips, the chosen one in a wash of green (the solid green stays the button that does something) */
.cl-btn.cl-pick, .cl-btn.cl-pick:hover, .cl-btn.cl-pick:active { transform: none; background: var(--ui-accent-wash); color: var(--ui-accent-ink); box-shadow: inset 0 0 0 1.5px var(--ui-accent); }
.cl-btn.cl-pick.secondary { background: transparent; color: var(--ui-text-soft); box-shadow: inset 0 0 0 1px var(--ui-line); }
.cl-btn.cl-pick.secondary:hover { background: var(--ui-bg-2); color: var(--ui-text); box-shadow: inset 0 0 0 1px var(--ui-line); }
.cl-btn.cl-pick[role='tab'].secondary, .cl-btn.cl-pick[role='tab'].secondary:hover { box-shadow: none; }
/* ticks and sliders in the game's green, the size of a finger */
.cl-ui input[type='checkbox'] { appearance: none; -webkit-appearance: none; flex: none; width: 42px !important; height: 24px !important; margin: 0; border-radius: 999px; background: var(--ui-line); cursor: pointer; position: relative; transition: background-color .16s; }
.cl-ui input[type='checkbox']::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(78, 56, 44, .3); transition: transform .18s var(--ui-spring); }
.cl-ui input[type='checkbox']:checked { background: var(--ui-accent-deep); }
.cl-ui input[type='checkbox']:checked::after { transform: translateX(18px); }
.cl-ui input[type='range'] { accent-color: var(--ui-accent-deep); }

/* as many columns as fit, up to --cl-columns */
.cl-grid { --cl-cell: 64px; --cl-gap: 8px; display: grid; gap: var(--cl-gap); grid-template-columns: repeat(auto-fill, var(--cl-cell));
  width: calc(var(--cl-columns) * (var(--cl-cell) + var(--cl-gap)) - var(--cl-gap)); max-width: 100%; }
.cl-dialogue-speaker { font-weight: 800; font-size: 13px; color: var(--ui-accent-ink); margin-bottom: 4px; }
.cl-slotbox { position: relative; width: 64px; height: 64px; border-radius: 18px; background: var(--ui-bg-2);
  border: 1.5px solid var(--ui-line); display: flex; align-items: center; justify-content: center; cursor: pointer;
  transition: transform .15s var(--ui-spring), border-color .15s, background-color .15s, box-shadow .15s; }
.cl-slotbox:hover { transform: scale(1.04); border-color: var(--ui-accent); }
.cl-slotbox.selected { border-color: var(--ui-accent); background: var(--ui-accent-wash); box-shadow: 0 0 0 3px rgba(94, 201, 167, .22); }
.cl-slotbox.equipped::after { content: ''; position: absolute; top: 6px; left: 6px; width: 8px; height: 8px; border-radius: 50%; background: var(--ui-gold); box-shadow: 0 0 0 2px var(--ui-bg); }
.cl-slotbox img { width: 48px; height: 48px; pointer-events: none; }
.cl-count { position: absolute; right: 3px; bottom: 3px; min-width: 20px; text-align: center; font-size: 12px; font-weight: 800; line-height: 18px; background: var(--ui-bg);
  border-radius: 999px; padding: 0 5px; box-shadow: 0 0 0 1px var(--ui-line); font-variant-numeric: tabular-nums; }

.cl-toasts { position: absolute; top: var(--cl-toast-top, max(18px, env(safe-area-inset-top))); left: 50%; transform: translateX(-50%); display: flex; flex-direction: column;
  gap: 8px; align-items: center; width: max-content; max-width: calc(100vw - 32px); }
/* a toast is of the HUD: dark glass over the island, like the pills */
.cl-toast { position: relative; isolation: isolate; border-radius: 999px; padding: 9px 20px; font-weight: 700; font-size: 15px; text-align: center; max-width: 100%;
  color: #fff; --ui-text: #fff; --ui-text-soft: rgba(255, 255, 255, .78);
  animation: cl-pop .28s var(--ui-spring); display: flex; gap: 8px; align-items: center; transition: transform .25s ease; }
.cl-toast::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--ui-glass-dim);
  -webkit-backdrop-filter: var(--ui-glass-blur); backdrop-filter: var(--ui-glass-blur); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .14), 0 8px 20px rgba(20, 26, 30, .18); }
.cl-toast.leaving { animation: cl-pop-out .22s ease-in forwards; }
.cl-toast img { width: 28px; height: 28px; }
.cl-toast-icon { font-size: 20px; line-height: 1; margin-right: 6px; vertical-align: -2px; }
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
.cl-loading-icon { font-size: 54px; line-height: 1; animation: cl-bob 1.6s ease-in-out infinite; filter: drop-shadow(0 6px 8px rgba(110, 80, 70, .18)); }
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
.cl-dialogue-wrap { position: relative; }
.cl-dialogue { position: relative; isolation: isolate; border-radius: 26px; --cl-wave-amp: 6; --cl-wave: 170; min-height: 112px; padding: 18px 22px; font-size: 16px; line-height: 1.5;
  filter: drop-shadow(0 14px 26px rgba(78, 56, 44, .2)); }
/* Dialogue choices float to the right of the dialogue box (out of flow) so the dialogue plate NEVER jumps vertically! */
.cl-choices { position: absolute; left: calc(100% + 16px); bottom: 0; z-index: 20; display: flex; flex-direction: column;
  align-items: stretch; gap: 8px; min-width: 156px; max-width: clamp(156px, calc(50vw - 330px), 300px); width: max-content; animation: cl-fade .18s ease-out; }
/* a whole sentence for an answer takes as many lines as it needs, within the screen */
.cl-choices .cl-btn { text-align: center; text-wrap: balance; overflow-wrap: anywhere; line-height: 1.25; border-radius: 20px; max-width: 100%; }
@media (max-width: 1020px) {
  .cl-choices { left: 0; right: 0; bottom: calc(100% + 12px); flex-direction: row; flex-wrap: wrap; justify-content: flex-end; width: auto; max-width: none; }
  /* clear of the window's title and its close button */
  .cl-window:has(.cl-window-title) .cl-choices { bottom: calc(100% + 80px); }
}
.cl-bells-float { position: absolute; right: 12px; top: 100%; font-weight: 800; font-size: 14px; white-space: nowrap; pointer-events: none;
  text-shadow: 0 1px 0 #fff, 0 0 6px #fff; animation: cl-float 1.4s ease-out forwards; }
@keyframes cl-float { 0% { transform: translateY(6px); opacity: 0 } 15% { transform: translateY(0); opacity: 1 } 100% { transform: translateY(-34px); opacity: 0 } }
.cl-input { border: 2px solid var(--ui-line); border-radius: 16px; padding: 10px 15px; font: 700 15px var(--ui-font); color: var(--ui-text);
  background: rgba(255, 255, 255, .94); outline: none; width: 100%; box-shadow: inset 0 2px 4px rgba(120, 90, 70, .06);
  transition: border-color .16s, box-shadow .16s, background-color .16s; }
.cl-input:hover { border-color: #d7c09c; background: #fff; }
.cl-code { font: 500 12px ui-monospace, Menlo, monospace; resize: vertical; }
.cl-row { display: flex; align-items: center; gap: 8px; border: 0; border-radius: 14px; padding: 7px 11px; background: none; text-align: left; cursor: pointer;
  font: 700 14px var(--ui-font); color: var(--ui-text); flex: none; transition: background-color .14s, transform .12s; }
.cl-row:hover { background: var(--ui-bg-2); }
.cl-row[aria-pressed='true'] { background: var(--ui-accent-wash); box-shadow: inset 0 0 0 1.5px var(--ui-accent); }
.cl-input:focus { border-color: var(--ui-accent); background: #fff; box-shadow: inset 0 1px 2px rgba(94, 201, 167, .08), 0 0 0 4px rgba(94, 201, 167, .22); }
.cl-input::placeholder { color: var(--ui-text-soft); opacity: .68; }

.cl-title { position: absolute; inset: 0; pointer-events: auto; display: flex; align-items: center; gap: 24px;
  padding: max(4vh, calc(env(safe-area-inset-top) + 18px)) max(5vw, env(safe-area-inset-right)) max(4vh, calc(env(safe-area-inset-bottom) + 18px)) max(5vw, env(safe-area-inset-left));
  overflow: auto; container-type: inline-size;
  background: linear-gradient(90deg, rgba(255, 250, 240, .73), rgba(255, 250, 240, .38) 30%, transparent 62%); animation: cl-fade .5s ease-out; }
.cl-title-side { display: flex; flex-direction: column; align-items: flex-start; gap: 26px; flex: none; }
.cl-title-logo { margin: 0; line-height: 0; filter: drop-shadow(0 6px 0 rgba(110, 80, 70, .28)); animation: cl-bob 5s ease-in-out infinite; }
.cl-title-logo img { display: block; width: clamp(280px, 36vw, 460px); height: auto; }
.cl-title-menu { display: flex; flex-direction: column; gap: 10px; width: 270px; }
.cl-title-btn { border: 0; border-radius: 22px; padding: 13px 22px; text-align: left; cursor: pointer;
  background: rgba(255, 252, 245, .95); color: var(--ui-ink); font: 800 18px var(--ui-font); box-shadow: var(--ui-shadow);
  transition: transform .18s var(--ui-spring), box-shadow .16s, background-color .16s; }
.cl-title-btn small { display: block; font-size: 12px; font-weight: 600; opacity: .8; margin-top: 2px; }
.cl-title-btn:hover, .cl-title-btn.on { transform: translateX(6px); background: #fff; }
.cl-title-btn.on { box-shadow: 0 0 0 3px var(--ui-accent), var(--ui-shadow); }
.cl-title-btn.main, .cl-title-btn.main:hover { background: var(--ui-accent-deep); color: #fff; }
.cl-title-btn:focus-visible, .cl-btn:focus-visible, .cl-slotbox:focus-visible, .cl-close:focus-visible, .cl-row:focus-visible, input:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }
.cl-title-panel { margin: auto; flex: 0 1 auto; max-height: calc(88dvh / var(--ui-zoom)); overflow: auto; }
.cl-title-form { width: 380px; max-width: 100%; }
.cl-title-form details { font-size: 13px; }
.cl-title-form summary { cursor: pointer; font-weight: 700; }
.cl-title-form details[open] summary { margin-bottom: 8px; }
@container (max-width: 1000px) {
  .cl-title:has(.cl-title-panel) .cl-title-side, .cl-title:has(.cl-title-panel) .cl-title-version { display: none; }
}
.cl-ui[data-device='gamepad'] [data-chosen] { scroll-margin: 18px; }
/* a gamepad: what is chosen is always ringed, whatever it is; the mouse's arrow is away */
.cl-ui[data-device='gamepad'] [data-chosen] { outline: 4px solid #ffb21e; outline-offset: 2px; scale: 1.04;
  box-shadow: 0 0 0 2px #fff, 0 0 0 8px rgba(77, 56, 40, .8); }
.cl-ui[data-device='gamepad'] :is(.cl-row, .cl-input, input[type='range'])[data-chosen] { scale: 1.01; }
:root[data-device='gamepad'], :root[data-device='gamepad'] * { cursor: none !important; }
.cl-padhints { position: absolute; z-index: 45; right: max(20px, env(safe-area-inset-right)); bottom: max(14px, env(safe-area-inset-bottom)); display: flex; align-items: center; gap: 8px;
  padding: 8px 16px; border-radius: 999px; background: rgba(40, 28, 34, .72); color: #fff; font: 700 14px var(--ui-font); pointer-events: none; white-space: nowrap; }
.cl-padhints b { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 6px; border-radius: 999px; background: rgba(255, 255, 255, .22); font-size: 12px; }
.cl-padhints b:not(:first-child) { margin-left: 8px; }
.cl-padhints b + b.more { margin-left: 0; }
.cl-padkeys { position: absolute; z-index: 40; left: 0; right: 0; bottom: max(56px, env(safe-area-inset-bottom)); margin: 0 auto; width: max-content; max-width: 98vw; pointer-events: auto;
  display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 18px 22px; border-radius: 28px; background: var(--ui-bg);
  box-shadow: var(--ui-shadow-window); animation: cl-rise .2s ease-out; }
.cl-padkeys-text { min-width: 300px; min-height: 44px; padding: 8px 18px; border-radius: 16px; background: #fff; font-size: 20px; font-weight: 800; text-align: center; white-space: pre; }
.cl-padkeys-text i { display: inline-block; width: 2px; height: 22px; margin-left: 3px; vertical-align: -4px; background: var(--ui-accent); }
.cl-padkeys-row { display: flex; gap: 7px; }
.cl-padkey { min-width: 44px; height: 44px; padding: 0 8px; border: 0; border-radius: 12px; background: var(--ui-bg-2); color: var(--ui-text); font: 800 18px var(--ui-font); cursor: pointer; }
.cl-padkey.wide { min-width: 68px; }
.cl-padkey.space { min-width: 190px; }
.cl-padkey[aria-pressed='true'], .cl-padkey.done { background: var(--ui-accent); color: #fff; }
.cl-padkey.done { padding: 0 20px; }
.cl-title-busy { display: flex; align-items: center; gap: 12px; font-weight: 800; font-size: 18px; background: var(--ui-bg);
  border-radius: 999px; padding: 12px 24px; box-shadow: var(--ui-shadow); }
.cl-title-dots { display: inline-flex; gap: 5px; }
.cl-title-dots i { width: 9px; height: 9px; border-radius: 50%; background: var(--ui-accent); }
.cl-title .cl-pill { white-space: normal; max-width: min(420px, 88vw); }
.cl-title-version { position: fixed; left: max(16px, env(safe-area-inset-left)); bottom: max(12px, env(safe-area-inset-bottom)); font-size: 12px; font-weight: 700; color: #fff; text-shadow: 0 1px 3px rgba(90, 70, 60, .6); pointer-events: none; }
@keyframes cl-bob { 50% { transform: translateY(-6px) } }
@media (max-width: 760px) {
  .cl-title { flex-direction: column; justify-content: flex-start; }
  .cl-title-side { align-items: center; text-align: center; gap: 16px; }
  .cl-title:has(.cl-title-panel) .cl-title-side, .cl-title:has(.cl-title-panel) .cl-title-version { display: none; }
  .cl-title-panel { margin: auto; max-height: calc(100% - 8px); width: min(420px, 100%); flex: none; }
}
/* a tall screen: a window beside the picture (the atelier) becomes a sheet at its bottom, the picture above it */
@media (max-aspect-ratio: 11/10) {
  .cl-backdrop.left, .cl-backdrop.right { justify-content: center; align-items: flex-end; padding: 0 0 max(10px, env(safe-area-inset-bottom)); }
  .cl-backdrop.clear.left .cl-window-inner, .cl-backdrop.clear.right .cl-window-inner { max-height: calc(52dvh / var(--ui-zoom)); }
}
/* a phone, either way up: what is in hand shows by its picture alone (the name sits on its tooltip) */
@media (max-width: 560px), (max-height: 540px) { .cl-ui[data-touch] .cl-held-name { display: none; } }
@media (max-width: 560px) {
  .cl-slot-hud\\.topLeft { max-width: 52vw; }
  .cl-slot-hud\\.topRight { gap: 6px; }
  .cl-slot-hud\\.topRight .cl-pill { padding: 5px 11px; font-size: 12px; }
  .cl-window { min-width: 0; border-radius: 20px; }
  .cl-window-body { padding: 6px 14px 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-title-logo, .cl-title-btn, .cl-btn, .cl-window::before, .cl-dialogue::before, .cl-phone::before,
  .cl-slot-hud\\.dock::before, .cl-slot-hud\\.dock::after, .cl-glass::before, .cl-slot .cl-pill::before, .cl-minimap::before,
  .cl-pill::before, .cl-toast::before, .cl-toast::after { animation: none !important; }
}
/* fingers: every target at least ~44 px, no text selection or long-press menus, room for the notch */
.cl-ui[data-touch] { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
.cl-ui[data-touch] .cl-btn { min-height: 46px; padding: 12px 24px; font-size: 16px; }
.cl-ui[data-touch] .cl-close { width: 44px; height: 44px; font-size: 22px; }
.cl-ui[data-touch] .cl-row { min-height: 48px; padding: 10px 14px; }
.cl-ui[data-touch] .cl-slotbox { width: 72px; height: 72px; }
.cl-ui[data-touch] .cl-slotbox img { width: 54px; height: 54px; }
.cl-ui[data-touch] .cl-input { min-height: 46px; font-size: 16px; }
.cl-ui[data-touch] .cl-title-btn { padding: 15px 24px; }
.cl-ui[data-touch] .cl-grid { --cl-cell: 72px; --cl-gap: 10px; }
.cl-ui[data-touch] .cl-phone-tile { width: 70px; height: 70px; font-size: 34px; }
.cl-ui[data-touch] .cl-phone-back { width: 44px; height: 44px; }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft, .cl-ui[data-touch] .cl-slot-hud\\.bottomRight { bottom: max(18px, env(safe-area-inset-bottom)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft { left: max(18px, env(safe-area-inset-left)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomRight { right: max(18px, env(safe-area-inset-right)); }
/* a narrower screen: a tighter tool bar, a smaller calendar */
@media (max-width: 1080px) {
  /* the clock and the turn buttons are wider than the map here: they stand from the edge, the tool bar clear of them */
  .cl-slot-hud\\.time { left: 12px; transform: none; gap: 4px; }
  .cl-slot-hud\\.time .cl-dock-btn { padding: 8px; }
  .cl-slot-hud\\.time .cl-clock-corner { padding: 8px 14px; font-size: 20px; }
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
  .cl-date-card { width: auto; max-width: none; padding: 24px 32px; gap: 12px; border: 1px solid rgba(255, 255, 255, .24); }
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
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock { bottom: var(--cl-bot); left: 0; right: 0; max-width: calc(100vw - 18px); flex-direction: column; gap: 16px; }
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
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-btn.tool { width: 48px; height: 48px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-btn.tool img { width: 32px; height: 32px; }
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
`
