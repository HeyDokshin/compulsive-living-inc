import { patternCss, waveEdgeCss, waveMask } from './patterns'

/** Shared look of all game UI: sunlit cream panels, flowing wave edges, slowly drifting light patterns, warm espresso text, liquid-glass HUD. */
export const UI_CSS = /* css */ `
${patternCss('rgba(184, 140, 92, .085)', 'rgba(255, 255, 255, .24)')}
${waveEdgeCss('ui-edge', '#fffdf8', '#fdf9f0', '#faf1e2', 'ripple', 160, 18)}
${waveEdgeCss('ui-roll', '#fffdf8', '#fdf9f0', '#faf1e2', 'roll', 180, 18)}
${waveEdgeCss('ui-paper', '#fffdf8', '#fdf9f0', '#faf1e2', 'paper', 140, 16)}
:root { --ui-wave: ${waveMask()}; }
/* smooth organic wavy edges (9-slice mask on background) + flowing wave ribbon around the perimeter */
:root {
  --ui-bg: #fffcf5;
  --ui-bg-2: #f5ecdc;
  --ui-line: #e6d5b8;
  --ui-text: #544339;
  --ui-text-soft: #948070;
  --ui-accent: #5ec9a7;
  --ui-accent-deep: #46b390;
  --ui-accent-2: #ff9eb8;
  --ui-gold: #f5c358;
  --ui-shadow: 0 10px 26px rgba(96, 70, 54, .18), 0 2px 6px rgba(96, 70, 54, .08);
  --ui-zoom: 1;
  --ui-radius: 20px;
  --ui-font: ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", system-ui, sans-serif;
  /* liquid glass: the HUD floats over the island, frosted, with slowly drifting luminous patterns */
  --ui-glass: rgba(255, 255, 255, .26);
  --ui-glass-dim: rgba(24, 34, 40, .46);
  --ui-glass-btn: rgba(20, 28, 34, .26);
  --ui-glass-on: rgba(20, 28, 34, .52);
  --ui-glass-blur: blur(16px) saturate(1.5);
  --ui-glass-edge: inset 0 1.5px 0 rgba(255, 255, 255, .6), inset 0 -1px 0 rgba(255, 255, 255, .18), 0 12px 30px rgba(30, 38, 60, .2);
  --ui-glass-sheen: linear-gradient(165deg, rgba(255, 255, 255, .32), rgba(255, 255, 255, 0) 52%);
  --ui-glass-text: 0 1px 2px rgba(20, 26, 42, .46);
  /* consistent HUD tokens: edge inset, dock height, and compact map size */
  --cl-hud-edge: 18px;
  --cl-dock-h: 92px;
  --cl-map-size: clamp(120px, min(28vh, 42vw - 340px), 224px);
}
@keyframes cl-pat-drift {
  from { background-position: 0 0, 0 0, 0 0; }
  to { background-position: 0 0, 32px 32px, 0 0; }
}
@keyframes cl-pat-drift-sm {
  from { background-position: 0 0, 0 0, 0 0; }
  to { background-position: 0 0, 16px 16px, 0 0; }
}
@keyframes cl-pat-drift-dock {
  from { background-position: 0 0, 0 0, 0 0; }
  to { background-position: 0 0, 24px 24px, 0 0; }
}
@keyframes cl-pat-drift-btn {
  from { background-position: 0 0, 0 0; }
  to { background-position: 0 0, 24px 24px; }
}
@keyframes cl-edge-flow {
  from { background-position: 0 0, 100% 0, 0 100%, 0 0; }
  to { background-position: 160px 0, 100% 160px, -160px 100%, 0 -160px; }
}
@keyframes cl-roll-flow {
  from { background-position: 0 0, 100% 0, 0 100%, 0 0; }
  to { background-position: 180px 0, 100% 180px, -180px 100%, 0 -180px; }
}
@keyframes cl-paper-flow {
  from { background-position: 0 0, 100% 0, 0 100%, 0 0; }
  to { background-position: 140px 0, 100% 140px, -140px 100%, 0 -140px; }
}
.cl-ui { position: fixed; inset: 0; zoom: var(--ui-zoom); pointer-events: none; z-index: 10; font-family: var(--ui-font); color: var(--ui-text);
  /* toasts drop under the clock wherever it stands at the top (minimal layout, narrower screens) */
  --cl-under-clock: calc(max(20px, env(safe-area-inset-top)) + 52px); }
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
.cl-slot-hud\\.topLeft { top: var(--cl-hud-edge); left: var(--cl-hud-edge); flex-direction: column; align-items: flex-start; }
.cl-slot-hud\\.topRight { top: var(--cl-hud-edge); right: var(--cl-hud-edge); flex-direction: column; align-items: flex-end; }
.cl-slot-hud\\.top { top: var(--cl-hud-edge); left: 0; right: 0; margin: 0 auto; width: max-content; flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottomLeft { bottom: var(--cl-hud-edge); left: var(--cl-hud-edge); align-items: flex-end; }
.cl-slot-hud\\.bottomRight { bottom: var(--cl-hud-edge); right: var(--cl-hud-edge); align-items: flex-end; gap: 12px; }
.cl-slot-hud\\.bottom { bottom: calc(var(--cl-hud-edge) + var(--cl-dock-h) + 12px); left: 50%; transform: translateX(-50%); flex-direction: column; align-items: center; }
.cl-slot-hud\\.bottom > * { pointer-events: none; }
/* the dock: one glass panel of round buttons along the bottom (the glass is a layer of its own, so a
   button the phone layout takes out of it is placed against the screen) */
.cl-slot-hud\\.dock { bottom: var(--cl-hud-edge); left: 0; right: 0; margin: 0 auto; width: max-content; max-width: calc(100vw - 16px); align-items: center;
  gap: 12px; padding: 10px 24px; border-radius: 999px; isolation: isolate; }
.cl-slot-hud\\.dock:empty { display: none; }
.cl-slot-hud\\.dock::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none;
  background: var(--ui-glass-sheen), var(--ui-pat-stars-light) 0 0 / 24px 24px, var(--ui-glass);
  animation: cl-pat-drift-dock 24s linear infinite;
  -webkit-backdrop-filter: var(--ui-glass-blur); backdrop-filter: var(--ui-glass-blur); box-shadow: var(--ui-glass-edge); }

/* glass: a frosted layer under the content (text stays crisp), slowly drifting light pattern over it */
.cl-glass { position: relative; isolation: isolate; color: #fff; text-shadow: var(--ui-glass-text); --ui-text: #fff; --ui-text-soft: rgba(255, 255, 255, .8); }
.cl-glass::before, .cl-slot .cl-pill::before, .cl-minimap::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none;
  background: var(--ui-glass-sheen), var(--glass-pat, var(--ui-pat-dots-light)) 0 0 / 16px 16px, var(--glass-bg, var(--ui-glass));
  animation: cl-pat-drift-sm 20s linear infinite;
  -webkit-backdrop-filter: var(--ui-glass-blur); backdrop-filter: var(--ui-glass-blur); box-shadow: var(--ui-glass-edge); -webkit-mask-box-image: none; }
/* liquid glass drawn by the renderer under elements with \`ui.useGlass\`: their CSS glass steps aside */
.cl-ui[data-lglass] [data-glass]::before { display: none; }
/* HUD pills & task card use tinted frosted glass so labels ("Закопать", "Трава") stay crisp on white snow and bright sand */
.cl-slot .cl-pill, .cl-task-card { --glass-bg: var(--ui-glass-dim); }
.cl-slot .cl-pill { filter: none; color: #fff; text-shadow: var(--ui-glass-text); --ui-text: #fff; --ui-text-soft: rgba(255, 255, 255, .82); }
.cl-glass .cl-key, .cl-slot .cl-pill .cl-key { background: rgba(255, 255, 255, .22); border-color: rgba(255, 255, 255, .42); color: #fff; text-shadow: none; }

.cl-dock-btn { flex: none; display: grid; place-items: center; padding: 8px; border: 2px solid transparent; border-radius: 999px; color: #fff;
  background: var(--ui-glass-btn) padding-box; cursor: pointer; pointer-events: auto; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .16);
  transition: transform .16s cubic-bezier(.3, 1.4, .5, 1), background-color .15s, box-shadow .15s; }
.cl-dock-btn:hover { transform: translateY(-2px) scale(1.05); background-color: rgba(0, 0, 0, .28); }
.cl-dock-btn:active { transform: scale(.94); }
.cl-dock-btn[aria-pressed='true'] { border-color: #fff; background-color: var(--ui-glass-on); box-shadow: inset 0 0 0 4px rgba(255, 255, 255, .5); }
.cl-dock-btn.tool img { display: block; width: 56px; height: 56px; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, .22)); }
.cl-dock-btn.small { background-color: var(--ui-glass-dim); }
.cl-dock-btn.small .cl-glyph { width: 32px; height: 32px; filter: drop-shadow(0 1px 1px rgba(40, 30, 60, .3)); }
.cl-dock-btn:focus-visible, .cl-clock:focus-visible, .cl-minimap:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }

/* the clock: a glass pill — big in the corner (comfortable), small at the top (minimal, phones); a tap shows the date card */
.cl-clock { border: 0; background: none; cursor: pointer; border-radius: 999px; padding: 10px 24px; font: 900 32px/1.05 var(--ui-font);
  font-variant-numeric: tabular-nums; letter-spacing: .01em; }
.cl-clock-top { display: none; padding: 10px 16px; font-size: 20px; --glass-bg: var(--ui-glass-dim); }
.cl-ui[data-layout='minimal'] .cl-clock-top { display: block; }
.cl-ui[data-layout='minimal'] .cl-clock-corner { display: none; }
.cl-date-card { width: 334px; max-width: calc(100vw - 32px); padding: 22px 24px; border-radius: 40px; display: flex; flex-direction: column; gap: 8px;
  --glass-pat: var(--ui-pat-stars-light); }
.cl-date-title { font-size: 40px; font-weight: 900; line-height: 1.08; }
.cl-date-sub { font-size: 21px; font-weight: 800; color: rgba(255, 255, 255, .72); }

/* the map: a round window in a glass rim */
.cl-minimap { position: relative; isolation: isolate; display: block; padding: 8px; border: 0; border-radius: 50%; background: none; cursor: pointer;
  transition: transform .2s cubic-bezier(.3, 1.4, .5, 1); }
.cl-minimap:hover { transform: scale(1.02); }
.cl-minimap canvas { border-radius: 50%; }
.cl-minimap::after { content: ''; position: absolute; inset: 8px; border-radius: 50%; pointer-events: none;
  background: radial-gradient(120% 60% at 30% 0%, rgba(255, 255, 255, .3), rgba(255, 255, 255, 0) 55%);
  box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, .6), inset 0 10px 18px rgba(255, 255, 255, .2), inset 0 -10px 22px rgba(10, 40, 70, .24); }

/* the minimal layout: the tools alone in a smaller dock, a smaller map */
.cl-ui[data-layout='minimal'] { --cl-dock-h: 76px; --cl-phone-size: 132px; --cl-map-size: clamp(130px, 28vh, 230px); --cl-toast-top: var(--cl-under-clock); }
.cl-ui[data-layout='minimal'] .cl-slot-hud\\.dock { bottom: 20px; padding: 8px 10px 8px 8px; gap: 8px; }
.cl-ui[data-layout='minimal'] .cl-dock-btn.tool img { width: 40px; height: 40px; }
.cl-ui[data-layout='minimal'] .cl-dock-extra { display: none; }
/* …and while walking, nothing at all (hints, toasts and windows stay) */
.cl-ui[data-hush] .cl-slot:not(.cl-slot-screen):not(.cl-slot-hud\\.bottom) { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .6s ease, visibility .6s; }
.cl-ui[data-hush] .cl-slot:not(.cl-slot-screen):not(.cl-slot-hud\\.bottom) > * { pointer-events: none; }
.cl-slot-hud\\.center { top: 50%; left: 50%; transform: translate(-50%, -50%); flex-direction: column; align-items: center; }

.cl-pill { position: relative; isolation: isolate; border-radius: 999px; padding: 7px 16px; font-weight: 700; font-size: 14px;
  filter: drop-shadow(0 4px 8px rgba(110, 80, 70, .16)); display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.cl-pill::before, .cl-toast::before { -webkit-mask-box-image: var(--ui-wave) 48 / 20px round; content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit;
  background: linear-gradient(170deg, rgba(255, 255, 255, .72), rgba(255, 248, 234, .1)), var(--ui-pat-dots) 0 0 / 16px 16px, rgba(255, 252, 245, .96);
  animation: cl-pat-drift-sm 20s linear infinite; }
.cl-key { display: inline-block; min-width: 22px; padding: 1px 7px; border-radius: 8px; background: var(--ui-bg-2);
  border: 1.5px solid var(--ui-line); font-size: 12px; font-weight: 800; text-align: center; color: var(--ui-text-soft); }

.cl-backdrop { position: absolute; inset: 0; background: rgba(74, 58, 66, .22); backdrop-filter: blur(4px);
  display: flex; align-items: center; justify-content: center; pointer-events: auto; animation: cl-fade .18s ease-out; }
.cl-backdrop.clear { background: transparent; backdrop-filter: none; }
.cl-backdrop.left { justify-content: flex-start; padding-left: 4vw; }
.cl-backdrop.right { justify-content: flex-end; padding-right: 4vw; }
.cl-backdrop.bottom { align-items: flex-end; padding-bottom: 5vh; }
.cl-window { position: relative; isolation: isolate; border-radius: 28px;
  filter: drop-shadow(0 18px 36px rgba(78, 56, 44, .22)) drop-shadow(0 4px 10px rgba(78, 56, 44, .09));
  min-width: 300px; max-width: min(calc(92vw / var(--ui-zoom)), 720px); animation: cl-pop .28s cubic-bezier(.3, 1.35, .5, 1); }
/* solid cream inner core with slowly drifting light pattern (concentric inset 3px / r=25px inside r=28px outer — zero holes, zero bevels) */
.cl-window::before { content: ''; position: absolute; inset: 3px; z-index: -1; border-radius: 25px;
  background:
    radial-gradient(120% 75% at 15% 0%, rgba(255, 255, 255, .72), rgba(255, 249, 238, 0) 64%),
    var(--ui-pat) 0 0 / 32px 32px,
    linear-gradient(175deg, #fffdf8, #faf1e2);
  animation: cl-pat-drift 30s linear infinite; }
/* solid filled handcrafted organic ripple waves gliding smoothly around the outer silhouette */
.cl-window::after { content: ''; position: absolute; inset: 0; z-index: -2; border-radius: 28px; pointer-events: none;
  background-image: var(--ui-edge-t), var(--ui-edge-r), var(--ui-edge-b), var(--ui-edge-l);
  background-repeat: repeat-x, repeat-y, repeat-x, repeat-y;
  background-size: 160px 18px, 18px 160px, 160px 18px, 18px 160px;
  animation: cl-edge-flow 16s linear infinite; }
.cl-window-inner { max-height: calc(86vh / var(--ui-zoom)); overflow: auto; border-radius: inherit; }
.cl-window-inner:has(.cl-dialogue-wrap) { overflow: visible; }
.cl-window.wide { max-width: min(calc(96vw / var(--ui-zoom)), 1040px); }
.cl-window-body > * { max-width: 100%; }
.cl-window-title { display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 20px 22px 8px 26px; font-size: 21px; font-weight: 900; letter-spacing: -.02em; color: #4d3d33; }
.cl-window-body { padding: 8px 26px 26px; }
/* the window's buttons stay in reach while its content scrolls (short screens) */
.cl-window-foot { position: sticky; bottom: -26px; z-index: 1; margin: 0 -18px -22px; padding: 14px 18px 18px;
  background: linear-gradient(rgba(250, 241, 226, 0), rgba(250, 241, 226, .94) 18px); border-radius: 0 0 22px 22px; }
.cl-close { border: 1.5px solid rgba(214, 190, 158, .5); background: var(--ui-bg-2); color: var(--ui-text-soft); width: 34px; height: 34px; border-radius: 50%;
  font-size: 18px; font-weight: 800; cursor: pointer; display: grid; place-items: center; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .8);
  transition: transform .22s cubic-bezier(.3, 1.4, .5, 1), background-color .16s, color .16s, border-color .16s; }
.cl-close:hover { background: var(--ui-accent-2); border-color: transparent; color: #fff; transform: scale(1.08) rotate(90deg); }
.cl-close:active { transform: scale(.94) rotate(90deg); }

.cl-btn { border: 0; border-radius: 999px; padding: 9px 20px; font: 800 14px var(--ui-font); cursor: pointer;
  background: linear-gradient(180deg, rgba(255, 255, 255, .24), rgba(255, 255, 255, 0) 56%), var(--ui-pat-dots-light) 0 0 / 24px 24px, linear-gradient(180deg, var(--ui-accent), var(--ui-accent-deep));
  color: #fff; text-shadow: 0 1px 1px rgba(24, 96, 72, .25);
  box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, .42), 0 3px 0 rgba(36, 118, 92, .24), 0 6px 14px rgba(56, 148, 118, .22);
  animation: cl-pat-drift-dock 20s linear infinite;
  transition: transform .16s cubic-bezier(.3, 1.4, .5, 1), filter .15s, box-shadow .15s; }
.cl-btn:hover { transform: translateY(-2px); filter: brightness(1.04); box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, .5), 0 5px 0 rgba(36, 118, 92, .22), 0 10px 18px rgba(56, 148, 118, .26); }
.cl-btn:active { transform: translateY(1px); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .3), 0 1px 0 rgba(36, 118, 92, .26); }
.cl-btn.secondary { background: linear-gradient(180deg, rgba(255, 255, 255, .65), rgba(255, 255, 255, 0) 56%), var(--ui-pat-dots) 0 0 / 24px 24px, var(--ui-bg-2);
  color: var(--ui-text); text-shadow: none;
  box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, .85), inset 0 0 0 1px rgba(214, 190, 158, .38), 0 2px 0 rgba(120, 90, 70, .1); }
.cl-btn.secondary:hover { filter: brightness(1.02); box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, .95), inset 0 0 0 1.5px rgba(94, 201, 167, .65), 0 4px 10px rgba(120, 90, 70, .14); }
.cl-btn:disabled { opacity: .55; cursor: default; transform: none; filter: saturate(.65); box-shadow: none; animation: none; }

.cl-grid { display: grid; gap: 8px; }
.cl-dialogue { border-radius: 22px; padding: 16px 18px; min-height: 84px; font-size: 15px; line-height: 1.5; }
.cl-dialogue-speaker { font-weight: 900; font-size: 13px; color: var(--ui-accent-deep); margin-bottom: 4px; letter-spacing: .01em; }
.cl-slotbox { position: relative; width: 64px; height: 64px; border-radius: 18px; background: var(--ui-bg-2);
  border: 2.5px solid rgba(214, 190, 158, .42); box-shadow: inset 0 2px 4px rgba(120, 90, 70, .06);
  display: flex; align-items: center; justify-content: center; cursor: pointer;
  transition: transform .15s cubic-bezier(.3, 1.4, .5, 1), border-color .15s, background-color .15s, box-shadow .15s; }
.cl-slotbox:hover { transform: scale(1.06) translateY(-1px); border-color: rgba(94, 201, 167, .65); }
.cl-slotbox.selected { border-color: var(--ui-accent); background: #eafaf4; box-shadow: 0 0 0 3px rgba(94, 201, 167, .22); }
.cl-slotbox.equipped::after { content: '✦'; position: absolute; top: 2px; left: 6px; color: var(--ui-gold); font-size: 13px; }
.cl-slotbox img { width: 48px; height: 48px; pointer-events: none; }
.cl-count { position: absolute; right: 4px; bottom: 2px; font-size: 12px; font-weight: 800; background: #fff;
  border-radius: 999px; padding: 0 6px; box-shadow: 0 1px 3px rgba(0, 0, 0, .12); }

.cl-toasts { position: absolute; top: var(--cl-toast-top, max(18px, env(safe-area-inset-top))); left: 50%; transform: translateX(-50%); display: flex; flex-direction: column;
  gap: 8px; align-items: center; width: max-content; max-width: calc(100vw - 32px); }
.cl-toast { position: relative; isolation: isolate; border-radius: 999px; padding: 9px 20px; font-weight: 700; font-size: 15px; text-align: center; max-width: 100%;
  filter: drop-shadow(0 6px 12px rgba(110, 80, 70, .18)); animation: cl-pop .28s cubic-bezier(.3, 1.4, .5, 1); display: flex; gap: 8px; align-items: center;
  transition: transform .25s ease; }
.cl-toast.leaving { animation: cl-pop-out .22s ease-in forwards; }
.cl-toast img { width: 28px; height: 28px; }
.cl-toast-icon { font-size: 20px; line-height: 1; margin-right: 6px; vertical-align: -2px; }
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
.cl-dialogue-wrap { position: relative; }
.cl-dialogue { position: relative; isolation: isolate; min-height: 112px; padding: 18px 22px; font-size: 15px; line-height: 1.5;
  filter: drop-shadow(0 14px 26px rgba(78, 56, 44, .2)); }
.cl-dialogue::before { content: ''; position: absolute; inset: 3px; z-index: -1; border-radius: 23px;
  background:
    radial-gradient(120% 75% at 15% 0%, rgba(255, 255, 255, .72), rgba(255, 249, 238, 0) 64%),
    var(--ui-pat-hearts) 0 0 / 32px 32px,
    linear-gradient(175deg, #fffdf8, #faf1e2);
  animation: cl-pat-drift 30s linear infinite; }
.cl-dialogue::after { content: ''; position: absolute; inset: 0; z-index: -2; border-radius: 26px; pointer-events: none;
  background-image: var(--ui-roll-t), var(--ui-roll-r), var(--ui-roll-b), var(--ui-roll-l);
  background-repeat: repeat-x, repeat-y, repeat-x, repeat-y;
  background-size: 180px 18px, 18px 180px, 180px 18px, 18px 180px;
  animation: cl-roll-flow 18s linear infinite; }
/* Dialogue choices float to the right of the dialogue box (out of flow) so the dialogue plate NEVER jumps vertically! */
.cl-choices { position: absolute; left: calc(100% + 16px); bottom: 0; z-index: 20; display: flex; flex-direction: column;
  align-items: stretch; gap: 8px; min-width: 156px; max-width: 240px; animation: cl-fade .18s ease-out; }
.cl-choices .cl-btn { text-align: center; white-space: nowrap; }
@media (max-width: 1020px) {
  .cl-choices { left: auto; right: 0; bottom: calc(100% + 12px); flex-direction: row; flex-wrap: wrap; justify-content: flex-end; max-width: 92vw; }
}
.cl-toast::before { inset: 4px; border-radius: 18px; -webkit-mask-box-image: none; }
.cl-toast::after { content: ''; position: absolute; inset: 0; z-index: -2; border-radius: 22px; pointer-events: none;
  background-image: var(--ui-paper-t), var(--ui-paper-r), var(--ui-paper-b), var(--ui-paper-l);
  background-repeat: repeat-x, repeat-y, repeat-x, repeat-y;
  background-size: 140px 16px, 16px 140px, 140px 16px, 16px 140px;
  animation: cl-paper-flow 14s linear infinite; }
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
.cl-row[aria-pressed='true'] { background: #eafaf4; box-shadow: inset 0 0 0 2px var(--ui-accent); }
.cl-input:focus { border-color: var(--ui-accent); background: #fff; box-shadow: inset 0 1px 2px rgba(94, 201, 167, .08), 0 0 0 4px rgba(94, 201, 167, .22); }
.cl-input::placeholder { color: var(--ui-text-soft); opacity: .68; }

.cl-title { position: absolute; inset: 0; pointer-events: auto; display: flex; align-items: center; gap: 24px;
  padding: max(4vh, calc(env(safe-area-inset-top) + 18px)) max(5vw, env(safe-area-inset-right)) max(4vh, calc(env(safe-area-inset-bottom) + 18px)) max(5vw, env(safe-area-inset-left));
  overflow: auto;
  background: linear-gradient(90deg, rgba(255, 250, 240, .55), rgba(255, 250, 240, 0) 60%); animation: cl-fade .5s ease-out; }
.cl-title-side { display: flex; flex-direction: column; align-items: flex-start; gap: 26px; flex: none; }
.cl-title-logo { margin: 0; font-size: clamp(44px, 7vw, 84px); line-height: .95; font-weight: 900; letter-spacing: -.02em; color: #fffaf0;
  -webkit-text-stroke: 10px #8a6a55; paint-order: stroke fill; filter: drop-shadow(0 6px 0 rgba(110, 80, 70, .28)); animation: cl-bob 5s ease-in-out infinite; }
.cl-title-menu { display: flex; flex-direction: column; gap: 10px; width: 270px; }
.cl-title-btn { border: 3px solid rgba(255, 255, 255, .95); border-radius: 24px; padding: 12px 22px; text-align: left; cursor: pointer;
  background: linear-gradient(175deg, rgba(255, 255, 255, .55), rgba(255, 248, 234, .08)), var(--ui-pat-stars) 0 0 / 32px 32px, rgba(255, 252, 245, .94);
  color: var(--ui-text); font: 800 18px var(--ui-font); box-shadow: var(--ui-shadow);
  animation: cl-pat-drift 26s linear infinite;
  transition: transform .18s cubic-bezier(.3, 1.4, .5, 1), border-color .16s, box-shadow .16s; }
.cl-title-btn small { display: block; font-size: 12px; font-weight: 700; opacity: .85; margin-top: 2px; }
.cl-title-btn:hover, .cl-title-btn.on { transform: translateX(8px); }
.cl-title-btn.on { border-color: var(--ui-accent); }
.cl-title-btn.main { background: linear-gradient(175deg, rgba(255, 255, 255, .26), rgba(255, 255, 255, 0) 58%), var(--ui-pat-stars-light) 0 0 / 32px 32px, linear-gradient(180deg, var(--ui-accent), var(--ui-accent-deep));
  color: #fff; text-shadow: 0 1px 2px rgba(24, 96, 72, .24); }
.cl-title-btn:focus-visible, .cl-btn:focus-visible, .cl-slotbox:focus-visible, .cl-close:focus-visible, .cl-row:focus-visible, input:focus-visible { outline: 3px solid var(--ui-gold); outline-offset: 2px; }
.cl-title-panel { margin: auto; max-height: calc(88vh / var(--ui-zoom)); }
.cl-title-busy { display: flex; align-items: center; gap: 12px; font-weight: 800; font-size: 18px; background: var(--ui-pat-dots) 0 0 / 14px, rgba(255, 250, 240, .94);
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
  .cl-title-panel { margin: auto; max-height: calc(100% - 8px); width: min(420px, 94vw); flex: none; }
}
/* a tall screen: a window beside the picture (the atelier) becomes a sheet at its bottom, the picture above it */
@media (max-aspect-ratio: 11/10) {
  .cl-backdrop.left, .cl-backdrop.right { justify-content: center; align-items: flex-end; padding: 0 0 max(10px, env(safe-area-inset-bottom)); }
  .cl-backdrop.clear.left .cl-window-inner, .cl-backdrop.clear.right .cl-window-inner { max-height: calc(52dvh / var(--ui-zoom)); }
}
/* fingers: the touch buttons say what the keys do, the held item's key caps are not needed */
.cl-ui[data-touch] .cl-held-keys { display: none; }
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
  .cl-title-logo, .cl-title-btn, .cl-btn, .cl-window::before, .cl-window::after, .cl-dialogue::before, .cl-dialogue::after,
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
.cl-ui[data-touch] .cl-grid { gap: 10px; }
.cl-ui[data-touch] .cl-phone-tile { width: 70px; height: 70px; font-size: 34px; }
.cl-ui[data-touch] .cl-phone-back { width: 44px; height: 44px; }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft, .cl-ui[data-touch] .cl-slot-hud\\.bottomRight { bottom: max(18px, env(safe-area-inset-bottom)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomLeft { left: max(18px, env(safe-area-inset-left)); }
.cl-ui[data-touch] .cl-slot-hud\\.bottomRight { right: max(18px, env(safe-area-inset-right)); }
/* a narrower screen: a tighter dock, the clock goes up top so the corner keeps only the phone */
@media (max-width: 1180px) {
  .cl-ui { --cl-dock-h: 80px; --cl-toast-top: var(--cl-under-clock); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-clock-top { display: block; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-clock-corner { display: none; }
  .cl-slot-hud\\.dock { gap: 8px; padding: 8px 14px; }
  .cl-dock-btn.tool img { width: 44px; height: 44px; }
  .cl-dock-btn.small .cl-glyph { width: 28px; height: 28px; }
}
/*
 * Phones, either way up: the clock moves to the top (small), the phone button leaves the corner (the
 * touch buttons take it). (Last, and as specific as the touch and layout rules above: it wins over them.)
 */
@media (max-width: 560px), (max-height: 540px) {
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-clock-top { display: block; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-clock-corner { display: none; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.top { top: max(14px, env(safe-area-inset-top)); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-btn.tool img { width: 40px; height: 40px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock { bottom: max(12px, env(safe-area-inset-bottom)); padding: 8px; gap: 8px; }
  .cl-ui { --cl-dock-h: 76px; --cl-toast-top: var(--cl-under-clock); }
}
/*
 * A phone held upright: the dock along the bottom with the tools alone; turning the camera and the
 * snapshot go up to the corners of the top edge, the clock between them; the map at the top right,
 * the phone at the top left; the pockets button stands over the dock; the touch buttons above the
 * dock on the right (the thumb), the hints above it on the left — the middle stays free for the player.
 */
@media (max-width: 560px) and (max-aspect-ratio: 11/10) {
  .cl-ui { --cl-map-size: 128px; --cl-phone-size: 84px; --cl-top: max(14px, env(safe-area-inset-top)); --cl-row2: calc(var(--cl-top) + 58px);
    /* the bottom edge, and the room the dock of tools takes over it (none while there are no tools) */
    --cl-bot: max(16px, env(safe-area-inset-bottom)); --cl-dock-room: 94px; }
  .cl-ui:not(:has(.cl-dock-btn.tool)) { --cl-dock-room: 0px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock { max-width: calc(100vw - 12px); }
  /* the dock's own glass only around tools (its other buttons stand apart on the screen) */
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock:not(:has(.cl-dock-btn.tool)) { padding: 0; }
  .cl-slot-hud\\.dock:not(:has(.cl-dock-btn.tool))::before, .cl-slot-hud\\.dock:not(:has(.cl-dock-btn.tool))::after { display: none; }
  .cl-slot-hud\\.dock:not(:has(.cl-dock-btn.tool)) { --lglass: 0; }
  /* toasts: over the buttons at the bottom, clear of the clock, the map and the phone up top */
  .cl-toasts { top: auto; bottom: calc(var(--cl-bot) + var(--cl-dock-room) + 140px); flex-direction: column-reverse; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-turnl, :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-turnr, :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-photo, :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets { position: fixed; padding: 10px;
    background: var(--ui-glass-sheen), var(--ui-glass); -webkit-backdrop-filter: var(--ui-glass-blur); backdrop-filter: var(--ui-glass-blur);
    box-shadow: var(--ui-glass-edge); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-btn.small .cl-glyph { width: 24px; height: 24px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-turnl { top: var(--cl-top); left: max(16px, env(safe-area-inset-left)); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-turnr { top: var(--cl-top); left: calc(max(16px, env(safe-area-inset-left)) + 54px); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-photo { top: var(--cl-top); right: max(16px, env(safe-area-inset-right)); }
  /* the pockets in the bottom left corner, across from the touch buttons */
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets { bottom: calc(var(--cl-bot) + var(--cl-dock-room)); left: max(16px, env(safe-area-inset-left)); padding: 14px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomLeft { bottom: auto; top: var(--cl-row2); left: auto; right: max(12px, env(safe-area-inset-right)); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomRight { bottom: auto; top: var(--cl-row2); right: auto; left: max(6px, env(safe-area-inset-left));
    flex-direction: column; align-items: flex-start; gap: 10px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomRight .cl-pill { padding: 5px 12px; font-size: 13px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topRight { top: calc(var(--cl-row2) + var(--cl-map-size) + 28px); right: max(12px, env(safe-area-inset-right)); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topLeft { top: calc(var(--cl-row2) + 104px); left: max(12px, env(safe-area-inset-left)); max-width: calc(100vw - var(--cl-map-size) - 52px); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottom { left: max(14px, env(safe-area-inset-left)); transform: none; align-items: flex-start;
    bottom: calc(var(--cl-bot) + var(--cl-dock-room) + 76px); }
  .cl-date-card { width: 280px; padding: 18px 20px; border-radius: 32px; }
  .cl-date-title { font-size: 32px; }
  .cl-date-sub { font-size: 17px; }
}
/*
 * A phone on its side (a short screen): the title's logo beside its menu; in play the dock keeps the
 * tools and the pockets (two fingers turn the camera) and stands beside the map in the bottom left
 * corner, the touch buttons take the right one, the phone goes up to the top right, the hints stand
 * over the map.
 */
@media (max-height: 540px) and (min-aspect-ratio: 11/10) {
  .cl-ui { --cl-map-size: 104px; --cl-phone-size: 64px; }
  .cl-title { flex-direction: row; justify-content: center; padding: 3vh 4vw; }
  .cl-title-side { flex-direction: row; align-items: center; text-align: left; gap: 32px; }
  .cl-title-logo { font-size: clamp(34px, 6vw, 56px); }
  .cl-title-menu { gap: 8px; width: 240px; }
  :is(.cl-ui, .cl-ui[data-touch]) .cl-title-btn { padding: 8px 20px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-turnl, :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-turnr, :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-photo { display: none; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-btn.small .cl-glyph { width: 24px; height: 24px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-dock-pockets { padding: 16px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomLeft { bottom: max(10px, env(safe-area-inset-bottom)); left: max(10px, env(safe-area-inset-left)); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomRight { bottom: auto; top: max(12px, env(safe-area-inset-top)); right: max(14px, env(safe-area-inset-right)); align-items: flex-start; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topRight { right: calc(max(14px, env(safe-area-inset-right)) + var(--cl-phone-size) * .7 + 20px); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.topLeft { max-width: calc(50vw - 80px); }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.dock { left: calc(max(10px, env(safe-area-inset-left)) + var(--cl-map-size) + 28px); right: auto; margin: 0; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottomRight .cl-pill { padding: 5px 12px; font-size: 13px; }
  :is(.cl-ui, .cl-ui[data-layout][data-touch]) .cl-slot-hud\\.bottom { left: max(14px, env(safe-area-inset-left)); transform: none; align-items: flex-start;
    bottom: calc(max(10px, env(safe-area-inset-bottom)) + var(--cl-map-size) + 28px); }
  .cl-date-card { width: 260px; padding: 14px 18px; border-radius: 28px; }
  .cl-date-title { font-size: 26px; }
  .cl-date-sub { font-size: 15px; }
}
`
