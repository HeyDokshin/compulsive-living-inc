import { patternCss, waveMask } from './patterns'

/** Shared look of all game UI: cream panels, warm brown text, rounded font, soft shadows, quiet patterns behind text. */
export const UI_CSS = /* css */ `
${patternCss('rgba(176, 124, 72, .09)', 'rgba(255, 255, 255, .2)')}
:root { --ui-wave: ${waveMask()}; }
/* wavy edges: a 9-slice mask on each panel's background only (text stays crisp); plain rounded where unsupported */
:root {
  --ui-bg: #fffaf0;
  --ui-bg-2: #f7eedc;
  --ui-line: #eadcc2;
  --ui-text: #6b5a4e;
  --ui-text-soft: #a08c7c;
  --ui-accent: #7fcfb0;
  --ui-accent-2: #ffb3c7;
  --ui-gold: #f4c76b;
  --ui-shadow: 0 6px 18px rgba(120, 90, 70, .18);
  --ui-zoom: 1;
  --ui-radius: 18px;
  --ui-font: ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", system-ui, sans-serif;
}
.cl-ui { position: fixed; inset: 0; zoom: var(--ui-zoom); pointer-events: none; z-index: 10; font-family: var(--ui-font); color: var(--ui-text); }
.cl-ui * { box-sizing: border-box; }
.cl-slot { position: absolute; display: flex; gap: 10px; pointer-events: none; }
.cl-slot > * { pointer-events: auto; }
.cl-slot-screen { inset: 0; }
.cl-clock { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; pointer-events: none; }
.cl-clock-time { font-size: 40px; font-weight: 800; line-height: 1; letter-spacing: -0.02em; color: #fffdf7; font-variant-numeric: tabular-nums;
  text-shadow: 0 2px 0 rgba(90, 70, 60, 0.35), 0 6px 18px rgba(60, 40, 30, 0.3); }
.cl-clock-date { position: relative; isolation: isolate; display: flex; gap: 6px; align-items: center; padding: 4px 12px; border-radius: 999px; color: var(--ui-text);
  font-size: 13px; font-weight: 700; filter: drop-shadow(0 4px 8px rgba(80, 60, 40, 0.18)); }
/* hidden HUD must not catch clicks: visibility (not just opacity) — it flips at the end of the fade out, at once on the way back */
.cl-slot { transition: opacity 0.4s ease, visibility 0.4s; }
.cl-bare { pointer-events: auto; animation: cl-pop 0.22s ease-out; }
.cl-quiet { transition: opacity 0.5s ease, transform 0.5s ease; }
.cl-quiet:not([data-awake]) { opacity: 0; transform: translateY(-6px); pointer-events: none; }
.cl-ui[data-peek] .cl-quiet { opacity: 1; transform: none; pointer-events: auto; }
.cl-ui[data-cinema] .cl-slot:not(.cl-slot-screen) { opacity: 0; visibility: hidden; pointer-events: none; }
.cl-ui[data-cinema] .cl-slot:not(.cl-slot-screen) > * { pointer-events: none; }
.cl-slot-screen > * { pointer-events: none; }
.cl-slot-hud\\.topLeft { top: 16px; left: 16px; flex-direction: column; align-items: flex-start; }
.cl-slot-hud\\.topRight { top: 16px; right: 16px; flex-direction: column; align-items: flex-end; }
.cl-slot-hud\\.bottomLeft { bottom: 18px; left: 18px; align-items: flex-end; }
.cl-slot-hud\\.bottomRight { bottom: 18px; right: 18px; align-items: flex-end; }
.cl-slot-hud\\.bottom { bottom: 24px; left: 50%; transform: translateX(-50%); flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottom > * { pointer-events: none; }
.cl-slot-hud\\.center { top: 50%; left: 50%; transform: translate(-50%, -50%); flex-direction: column; align-items: center; }

.cl-pill { position: relative; isolation: isolate; border-radius: 999px; padding: 7px 16px; font-weight: 700; font-size: 14px;
  filter: drop-shadow(0 4px 8px rgba(110, 80, 70, .16)); display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.cl-pill::before, .cl-toast::before, .cl-clock-date::before { -webkit-mask-box-image: var(--ui-wave) 40 / 18px round; content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit;
  background: var(--ui-pat-dots), rgba(255, 250, 240, .94); background-size: 14px; }
.cl-key { display: inline-block; min-width: 22px; padding: 1px 7px; border-radius: 8px; background: var(--ui-bg-2);
  border: 1.5px solid var(--ui-line); font-size: 12px; font-weight: 800; text-align: center; color: var(--ui-text-soft); }

.cl-backdrop { position: absolute; inset: 0; background: rgba(90, 70, 80, .18); backdrop-filter: blur(2px);
  display: flex; align-items: center; justify-content: center; pointer-events: auto; animation: cl-fade .18s ease-out; }
.cl-backdrop.clear { background: transparent; backdrop-filter: none; }
.cl-backdrop.left { justify-content: flex-start; padding-left: 4vw; }
.cl-backdrop.right { justify-content: flex-end; padding-right: 4vw; }
.cl-backdrop.bottom { align-items: flex-end; padding-bottom: 5vh; }
.cl-window { position: relative; isolation: isolate; border-radius: 28px; filter: drop-shadow(0 14px 26px rgba(110, 80, 70, .24));
  min-width: 300px; max-width: min(calc(92vw / var(--ui-zoom)), 720px); animation: cl-pop .26s cubic-bezier(.3, 1.4, .5, 1); }
.cl-window::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--ui-pat), var(--ui-bg);
  -webkit-mask-box-image: var(--ui-wave) 40 / 36px round; }
.cl-window-inner { max-height: calc(86vh / var(--ui-zoom)); overflow: auto; border-radius: inherit; }
.cl-window.wide { max-width: min(calc(96vw / var(--ui-zoom)), 1040px); }
.cl-window-body > * { max-width: 100%; }
.cl-window-title { display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 14px 18px 6px 22px; font-size: 20px; font-weight: 800; }
.cl-window-body { padding: 8px 20px 20px; }
/* the window's buttons stay in reach while its content scrolls (short screens) */
.cl-window-foot { position: sticky; bottom: -20px; z-index: 1; margin: 0 -20px -20px; padding: 12px 20px 18px;
  background: linear-gradient(rgba(255, 250, 240, 0), var(--ui-bg) 12px); }
.cl-close { border: 0; background: var(--ui-bg-2); color: var(--ui-text-soft); width: 32px; height: 32px; border-radius: 50%;
  font-size: 18px; font-weight: 800; cursor: pointer; }
.cl-close:hover { background: var(--ui-accent-2); color: #fff; }

.cl-btn { border: 0; border-radius: 999px; padding: 8px 18px; font: 800 14px var(--ui-font); cursor: pointer;
  background: var(--ui-pat-dots-light) 0 0 / 12px, var(--ui-accent); color: #fff; box-shadow: 0 3px 0 rgba(0, 0, 0, .08); transition: transform .08s; }
.cl-btn:hover { transform: translateY(-1px); filter: brightness(1.04); }
.cl-btn:active { transform: translateY(1px); }
.cl-btn.secondary { background: var(--ui-pat-dots) 0 0 / 12px, var(--ui-bg-2); color: var(--ui-text); }
.cl-btn:disabled { opacity: .45; cursor: default; transform: none; }

.cl-grid { display: grid; gap: 8px; }
.cl-dialogue { border-radius: 18px; padding: 14px 16px; min-height: 84px; font-size: 15px; line-height: 1.45; }
.cl-dialogue-speaker { font-weight: 800; font-size: 12px; color: var(--ui-accent); margin-bottom: 4px; }
.cl-slotbox { position: relative; width: 64px; height: 64px; border-radius: 18px; background: var(--ui-bg-2);
  border: 3px solid transparent; display: flex; align-items: center; justify-content: center; cursor: pointer;
  transition: transform .1s, border-color .1s; }
.cl-slotbox:hover { transform: scale(1.05); }
.cl-slotbox.selected { border-color: var(--ui-accent); background: #eef9f3; }
.cl-slotbox.equipped::after { content: '✦'; position: absolute; top: 2px; left: 6px; color: var(--ui-gold); font-size: 13px; }
.cl-slotbox img { width: 48px; height: 48px; pointer-events: none; }
.cl-count { position: absolute; right: 4px; bottom: 2px; font-size: 12px; font-weight: 800; background: #fff;
  border-radius: 999px; padding: 0 6px; box-shadow: 0 1px 3px rgba(0, 0, 0, .12); }

.cl-toasts { position: absolute; top: 18px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column;
  gap: 8px; align-items: center; }
.cl-toast { position: relative; isolation: isolate; border-radius: 999px; padding: 9px 20px; font-weight: 700; font-size: 15px;
  filter: drop-shadow(0 6px 12px rgba(110, 80, 70, .18)); animation: cl-pop .28s cubic-bezier(.3, 1.4, .5, 1); display: flex; gap: 8px; align-items: center;
  transition: transform .25s ease; }
.cl-toast.leaving { animation: cl-pop-out .22s ease-in forwards; }
.cl-toast img { width: 28px; height: 28px; }
@keyframes cl-pop { from { transform: scale(.85); opacity: 0 } to { transform: scale(1); opacity: 1 } }
@keyframes cl-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes cl-fade-out { to { opacity: 0 } }
.cl-loading { position: absolute; inset: 0; z-index: 50; pointer-events: auto; display: grid; place-items: center;
  background: var(--ui-pat-stars), radial-gradient(circle at 50% 45%, #fffaf0, #f4e6cf);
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
.cl-veil { position: absolute; inset: 0; background: #fff8ec; pointer-events: none; animation: cl-fade-out .65s ease-out forwards; }
@keyframes cl-pop-out { to { transform: scale(.9); opacity: 0 } }
@keyframes cl-rise { from { transform: translateY(8px); opacity: 0 } to { transform: none; opacity: 1 } }
.cl-backdrop.leaving { animation: cl-fade-out .22s ease-in forwards; pointer-events: none; background: transparent; backdrop-filter: none; }
.cl-backdrop.leaving > * { animation: cl-pop-out .22s ease-in forwards; }
/* whatever joins the HUD slides in softly */
.cl-slot > * { animation: cl-rise .35s cubic-bezier(.3, 1.2, .5, 1); }
.cl-dialogue { position: relative; isolation: isolate; }
.cl-dialogue::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--ui-pat-hearts), #fffaf0;
  -webkit-mask-box-image: var(--ui-wave) 40 / 26px round; }
.cl-bells-float { position: absolute; right: 12px; top: 100%; font-weight: 800; font-size: 14px; white-space: nowrap; pointer-events: none;
  text-shadow: 0 1px 0 #fff, 0 0 6px #fff; animation: cl-float 1.4s ease-out forwards; }
@keyframes cl-float { 0% { transform: translateY(6px); opacity: 0 } 15% { transform: translateY(0); opacity: 1 } 100% { transform: translateY(-34px); opacity: 0 } }
.cl-input { border: 2px solid var(--ui-line); border-radius: 14px; padding: 9px 14px; font: 700 15px var(--ui-font); color: var(--ui-text);
  background: #fff; outline: none; width: 100%; }
.cl-code { font: 500 12px ui-monospace, Menlo, monospace; resize: vertical; }
.cl-row { display: flex; align-items: center; gap: 8px; border: 0; border-radius: 12px; padding: 6px 10px; background: none; text-align: left; cursor: pointer;
  font: 700 14px var(--ui-font); color: var(--ui-text); flex: none; }
.cl-row:hover { background: var(--ui-bg-2); }
.cl-row[aria-pressed='true'] { background: #eef9f3; box-shadow: inset 0 0 0 2px var(--ui-accent); }
.cl-input:focus { border-color: var(--ui-accent); }
.cl-input::placeholder { color: var(--ui-text-soft); opacity: .7; }

.cl-title { position: absolute; inset: 0; pointer-events: auto; display: flex; align-items: center; gap: 24px; padding: 4vh 5vw; overflow: auto;
  background: linear-gradient(90deg, rgba(255, 250, 240, .55), rgba(255, 250, 240, 0) 60%); animation: cl-fade .5s ease-out; }
.cl-title-side { display: flex; flex-direction: column; align-items: flex-start; gap: 26px; flex: none; }
.cl-title-logo { margin: 0; font-size: clamp(44px, 7vw, 84px); line-height: .95; font-weight: 900; letter-spacing: -.02em; color: #fffaf0;
  -webkit-text-stroke: 10px #8a6a55; paint-order: stroke fill; filter: drop-shadow(0 6px 0 rgba(110, 80, 70, .28)); animation: cl-bob 5s ease-in-out infinite; }
.cl-title-menu { display: flex; flex-direction: column; gap: 10px; width: 270px; }
.cl-title-btn { border: 3px solid #fff; border-radius: 22px; padding: 11px 22px; text-align: left; cursor: pointer; background: var(--ui-pat-stars), rgba(255, 250, 240, .94);
  color: var(--ui-text); font: 800 18px var(--ui-font); box-shadow: var(--ui-shadow); transition: transform .12s; }
.cl-title-btn small { display: block; font-size: 12px; font-weight: 700; opacity: .85; margin-top: 2px; }
.cl-title-btn:hover, .cl-title-btn.on { transform: translateX(8px); }
.cl-title-btn.on { border-color: var(--ui-accent); }
.cl-title-btn.main { background: var(--ui-pat-stars-light), var(--ui-accent); color: #fff; }
.cl-title-btn:focus-visible, .cl-btn:focus-visible, .cl-slotbox:focus-visible, .cl-close:focus-visible, .cl-row:focus-visible, input:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }
.cl-title-panel { margin: auto; max-height: calc(88vh / var(--ui-zoom)); }
.cl-title-busy { display: flex; align-items: center; gap: 12px; font-weight: 800; font-size: 18px; background: var(--ui-pat-dots) 0 0 / 14px, rgba(255, 250, 240, .94);
  border-radius: 999px; padding: 12px 24px; box-shadow: var(--ui-shadow); }
.cl-title-dots { display: inline-flex; gap: 5px; }
.cl-title-dots i { width: 9px; height: 9px; border-radius: 50%; background: var(--ui-accent); }
.cl-title .cl-pill { white-space: normal; max-width: min(420px, 88vw); }
.cl-title-version { position: fixed; left: 16px; bottom: 12px; font-size: 12px; font-weight: 700; color: #fff; text-shadow: 0 1px 3px rgba(90, 70, 60, .6); }
@keyframes cl-bob { 50% { transform: translateY(-6px) } }
@media (max-width: 760px) {
  .cl-title { flex-direction: column; justify-content: flex-start; }
  .cl-title-side { align-items: center; text-align: center; gap: 16px; }
  .cl-title-panel { margin: 0 auto; max-height: none; flex: none; }
}
/* a tall screen: a window beside the picture (the atelier) becomes a sheet at its bottom, the picture above it */
@media (max-aspect-ratio: 11/10) {
  .cl-backdrop.left, .cl-backdrop.right { justify-content: center; align-items: flex-end; padding: 0 0 max(6px, env(safe-area-inset-bottom)); }
  .cl-backdrop.clear.left .cl-window-inner, .cl-backdrop.clear.right .cl-window-inner { max-height: calc(48vh / var(--ui-zoom)); }
}
/* fingers: the touch buttons say what the keys do, the held item's key caps are not needed */
.cl-ui[data-touch] .cl-held-keys { display: none; }
/* a phone, either way up: what is in hand shows by its picture alone (the name sits on its tooltip) */
@media (max-width: 560px), (max-height: 540px) { .cl-ui[data-touch] .cl-held-name { display: none; } }
@media (max-width: 560px) {
  .cl-slot-hud\\.topLeft { max-width: 52vw; }
  .cl-slot-hud\\.topRight { gap: 6px; }
  .cl-slot-hud\\.topRight .cl-pill { padding: 5px 11px; font-size: 12px; }
  .cl-slot-hud\\.bottom { bottom: 76px; }
  .cl-window { min-width: 0; border-radius: 20px; }
  .cl-window-body { padding: 6px 14px 16px; }
}
@media (prefers-reduced-motion: reduce) { .cl-title-logo { animation: none } }
/* fingers: every target at least ~44 px, no text selection or long-press menus, room for the notch */
.cl-ui[data-touch] { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
.cl-ui[data-touch] .cl-btn { min-height: 46px; padding: 12px 24px; font-size: 16px; }
.cl-ui[data-touch] .cl-close { width: 44px; height: 44px; font-size: 22px; }
.cl-ui[data-touch] .cl-row { min-height: 48px; padding: 10px 14px; }
.cl-ui[data-touch] .cl-slotbox { width: 72px; height: 72px; }
.cl-ui[data-touch] .cl-slotbox img { width: 54px; height: 54px; }
.cl-ui[data-touch] .cl-input { min-height: 46px; font-size: 16px; }
.cl-ui[data-touch] .cl-title-btn { padding: 15px 24px; }
.cl-ui[data-touch] .cl-grid { gap: 10px; }
.cl-ui[data-touch] .cl-phone-tile { width: 70px; height: 70px; font-size: 34px; }
.cl-ui[data-touch] .cl-phone-back { width: 44px; height: 44px; }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft, .cl-ui[data-touch] .cl-slot-hud\\.bottomRight { bottom: max(18px, env(safe-area-inset-bottom)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft { left: max(18px, env(safe-area-inset-left)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomRight { right: max(18px, env(safe-area-inset-right)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottom { bottom: 112px; }
/*
 * A phone held upright: the touch buttons take the bottom right corner (the thumb), the map goes up to
 * the top right, smaller, with the held item under it; the clock gets smaller and the hints (what is
 * under the finger, what the action does) stand above it on the left — the middle stays free for the
 * player. (Last, and as specific as the touch rules above: it wins over them.)
 */
@media (max-width: 560px) and (max-aspect-ratio: 11/10) {
  .cl-ui { --cl-map-size: 92px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottomRight { bottom: auto; top: max(14px, env(safe-area-inset-top)); right: max(14px, env(safe-area-inset-right));
    flex-direction: column-reverse; align-items: flex-end; gap: 8px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottomRight .cl-minimap { border-width: 4px !important; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottomRight .cl-pill { padding: 5px 12px; font-size: 13px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.topRight { top: calc(max(14px, env(safe-area-inset-top)) + 92px + 54px); right: max(14px, env(safe-area-inset-right)); }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.topLeft { top: max(14px, env(safe-area-inset-top)); left: max(14px, env(safe-area-inset-left)); max-width: calc(100vw - 92px - 52px); }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottomLeft { bottom: max(14px, env(safe-area-inset-bottom)); left: max(14px, env(safe-area-inset-left)); gap: 8px; }
  .cl-clock-time { font-size: 30px; }
  .cl-clock-date { font-size: 12px; padding: 3px 10px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottom { left: max(14px, env(safe-area-inset-left)); transform: none; align-items: flex-start; bottom: calc(max(14px, env(safe-area-inset-bottom)) + 92px); }
}
/*
 * A phone on its side (a short screen): the title's logo beside its menu; in play the map shrinks with the
 * held item above it, and the hints stand above the clock on the left (the touch buttons sit between).
 */
@media (max-height: 540px) and (min-aspect-ratio: 11/10) {
  .cl-ui { --cl-map-size: 108px; }
  .cl-title { flex-direction: row; justify-content: center; padding: 3vh 4vw; }
  .cl-title-side { flex-direction: row; align-items: center; text-align: left; gap: 32px; }
  .cl-title-logo { font-size: clamp(34px, 6vw, 56px); }
  .cl-title-menu { gap: 8px; width: 240px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-title-btn { padding: 8px 20px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottomRight { flex-direction: column; align-items: flex-end; gap: 8px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottomRight .cl-minimap { border-width: 4px !important; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottomRight .cl-pill { padding: 5px 12px; font-size: 13px; }
  .cl-clock-time { font-size: 32px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-slot-hud\\.bottom { left: max(14px, env(safe-area-inset-left)); transform: none; align-items: flex-start;
    bottom: calc(max(14px, env(safe-area-inset-bottom)) + 96px); }
}
`
