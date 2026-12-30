import { LEAVES } from './sheetCss'

/** What stands over everything: the title with its menu, the veil of a loading; and the rows of a menu (Press.tsx). */
export const TITLE_CSS = /* css */ `
/* a row that is pressed at once: filled with light while it is pointed at, or for good (\`lit\`) */
.cl-press { transition: transform var(--sh-morph); }
.cl-press .cl-cells-name { font-size: 18px; }
.cl-press .cl-cells-name > span:first-child { display: block; }
.cl-press .cl-cells-name small { margin-top: 1px; letter-spacing: 0; }
/* (lit: the one that is on, until another is being chosen) */
.cl-press:not(:disabled):is(:hover, :focus-visible, [data-chosen], [data-lit]:not(:has(~ .cl-press:is(:hover, :focus-visible, [data-chosen])), .cl-press:is(:hover, :focus-visible, [data-chosen]) ~ *)) > * { background: var(--sh-lit); border-radius: 29px; box-shadow: var(--sh-lit-shadow); }
.cl-press:not(:disabled):is(:hover, :focus-visible, [data-chosen], [data-lit]:not(:has(~ .cl-press:is(:hover, :focus-visible, [data-chosen])), .cl-press:is(:hover, :focus-visible, [data-chosen]) ~ *)) .cl-cells-icon > * { transform: scale(1.14) rotate(-5deg); }
.cl-press:disabled { opacity: .5; cursor: default; }
.cl-press-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 8px; }

/* the menu's pages: the island one has, large; a question in the place of everything else; a quiet line */
.cl-menu { display: flex; flex-direction: column; gap: 14px; width: 640px; max-width: 100%; }
.cl-island { display: flex; align-items: center; gap: 20px; padding: 4px 2px; }
.cl-island-picture { flex: none; display: grid; place-items: center; width: 96px; height: 96px; border-radius: 34px; background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); }
.cl-island h2 { margin: 0; font: 900 28px/1.15 var(--ui-font); letter-spacing: -.01em; overflow-wrap: anywhere; }
.cl-island p { margin: 5px 0 0; font-size: 15px; font-weight: 700; color: var(--sh-soft); }
.cl-island .cl-island-missing, .cl-island-missing { margin: 4px 0 0; color: var(--ui-bad); }
.cl-island-does { display: flex; flex-wrap: wrap; gap: 8px; }
.cl-ask { width: 440px; max-width: 100%; margin: 0 auto; display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 12px 0 0; text-align: center; font-size: 17px; font-weight: 800; line-height: 1.4; }
.cl-ask p { margin: 0; text-wrap: balance; }
.cl-ask .cl-foot { justify-content: center; padding-top: 12px; }
.cl-note-line { margin: 0 4px; font-size: 14px; font-weight: 700; line-height: 1.4; color: var(--sh-soft); }
.cl-note-line[data-bad], .cl-mod-about[data-bad] { color: var(--ui-bad); }
.cl-ask h2 { margin: 0; font: 900 24px/1.2 var(--ui-font); }
.cl-ask h2 small { font-size: 16px; color: var(--sh-soft); }
.cl-mod-about { display: block; margin-top: 3px; overflow-wrap: anywhere; }

.cl-title { position: absolute; inset: 0; pointer-events: auto; display: flex; align-items: center; gap: clamp(24px, 4cqw * var(--ui-cq), 72px); overflow: auto; scrollbar-width: none; container-type: inline-size; animation: cl-fade .5s ease-out;
  padding: max(28px, env(safe-area-inset-top)) max(4.5vw, env(safe-area-inset-right)) max(28px, env(safe-area-inset-bottom)) max(4.5vw, env(safe-area-inset-left)); }
.cl-title-side { display: flex; flex-direction: column; align-items: stretch; gap: 30px; flex: none; width: 400px; max-width: 100%; }
.cl-title-logo { margin: 0; line-height: 0; align-self: center; filter: drop-shadow(0 8px 14px rgba(40, 30, 50, .3)); animation: cl-bob 6s ease-in-out infinite; }
.cl-title-logo img { display: block; width: 400px; max-width: 100%; height: auto; }
.cl-title-menu.cl-sheet { flex: none; width: 100%; flex-direction: column; gap: 8px; padding: 14px; border-radius: 40px; animation: cl-sheet-in .5s cubic-bezier(.2, 1.25, .4, 1); }
.cl-title-menu.cl-sheet::after { border-radius: 49px; }
.cl-title-menu .cl-cells { height: 60px; font-size: 19px; }
.cl-title-menu .cl-cells[data-tall] { height: 78px; }
.cl-title-menu .cl-cells[data-tall] .cl-cells-name { flex-direction: row; align-items: center; font-size: 22px; font-weight: 900; }
.cl-title-menu .cl-cells[data-tall] > * { border-radius: 39px; }
/* a line for the player over the menu; what is being done, in its place */
.cl-title-note { padding: 14px 18px; border-radius: 24px; background: var(--sh-lit); font: 800 15px/1.4 var(--ui-font); color: var(--sh-ink); }
.cl-title-busy { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 26px 12px 24px; font: 900 22px/1.2 var(--ui-font); text-align: center; }
.cl-dots { display: flex; gap: 8px; }
.cl-dots i { width: 10px; height: 10px; border-radius: 50%; background: var(--sh-accent); animation: cl-dot 1s ease-in-out infinite; }
.cl-dots i:nth-child(2) { animation-delay: .15s; }
.cl-dots i:nth-child(3) { animation-delay: .3s; }
@keyframes cl-dot { 0%, 100% { transform: translateY(0); opacity: .45 } 40% { transform: translateY(-7px); opacity: 1 } }
.cl-title .cl-sheet-stand { position: relative; inset: auto; margin: auto; flex: 0 1 auto; min-width: 0; max-height: min(100%, calc(94dvh / var(--ui-zoom))); gap: 18px; }
.cl-title .cl-acts { min-height: 0; }
.cl-title-version { position: fixed; right: max(20px, env(safe-area-inset-right)); bottom: max(14px, env(safe-area-inset-bottom)); font-size: 13px; font-weight: 800; color: #fff; opacity: .85; text-shadow: 0 1px 4px rgba(20, 24, 34, .6); pointer-events: none; }
/* (another window has the island: nothing can be done under it) */
.cl-title[data-asks] { background: rgba(20, 24, 34, .28); }
@container (max-width: 1060px) {
  .cl-title:has(> .cl-sheet-stand) :is(.cl-title-side, .cl-title-version) { display: none; }
}
@media (max-width: 560px), (max-width: 760px) and (min-height: 541px) {
  .cl-title { flex-direction: column; justify-content: space-between; }
  .cl-title-side { flex: 1 0 auto; justify-content: space-between; }
  .cl-title-logo img { width: min(330px, 80cqw * var(--ui-cq)); }
  .cl-title .cl-sheet-stand { width: 100%; }
}
/* a phone on its side, a small window: the logo beside the menu */
@media (max-height: 640px) and (min-aspect-ratio: 11/10) {
  .cl-title { justify-content: center; padding-top: 16px; padding-bottom: 16px; }
  .cl-title-side { flex-direction: row; align-items: center; justify-content: center; width: 100%; gap: 36px; }
  .cl-title-logo img { width: clamp(220px, 38cqw * var(--ui-cq), 340px); }
  .cl-title-menu.cl-sheet { width: min(340px, 54cqw * var(--ui-cq)); gap: 6px; padding: 10px; border-radius: 32px; }
  .cl-title-menu.cl-sheet::after { border-radius: 41px; }
  .cl-title-menu .cl-cells { height: 46px; font-size: 16px; }
  .cl-title-menu .cl-cells[data-tall] { height: 58px; }
}

/* the veil of a loading: the same milky glass, near enough to see nothing through it; a circle closes and opens */
.cl-loading { position: absolute; inset: 0; z-index: 50; pointer-events: auto; display: grid; place-items: center; color: var(--sh-ink); background: ${LEAVES}, linear-gradient(180deg, #eef4f3, #dbe6da);
  animation: cl-iris-in var(--cl-veil-ms) cubic-bezier(.5, 0, .3, 1) both; }
.cl-loading.leaving { animation: cl-iris-out var(--cl-veil-ms) cubic-bezier(.6, 0, .4, 1) both; pointer-events: none; }
.cl-loading-card { display: flex; flex-direction: column; align-items: center; gap: 22px; padding: 24px; animation: cl-rise .4s .1s ease-out both; }
.cl-loading.leaving .cl-loading-card { animation: cl-fade-out calc(var(--cl-veil-ms) * .5) ease-in forwards; }
.cl-loading-icon { display: grid; place-items: center; width: 132px; height: 132px; border-radius: 50%; background: var(--sh-lit); box-shadow: 0 0 0 7px rgba(255, 255, 255, .4), 0 14px 34px rgba(40, 50, 60, .14); animation: cl-bob 2.4s ease-in-out infinite; }
.cl-loading-title { font: 900 38px/1.15 var(--ui-font); letter-spacing: -.015em; text-align: center; text-wrap: balance; }
.cl-loading-asks { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; max-width: 420px; }
.cl-loading-asks p { flex: 1 0 100%; margin: 0; font: 700 18px/1.4 var(--ui-font); text-align: center; }
@keyframes cl-iris-in { from { clip-path: circle(0% at 50% 50%) } to { clip-path: circle(75% at 50% 50%) } }
@keyframes cl-iris-out { from { clip-path: circle(75% at 50% 50%) } to { clip-path: circle(0% at 50% 50%) } }
@media (max-width: 560px) { .cl-loading-title { font-size: 30px; } }
@media (prefers-reduced-motion: reduce) {
  .cl-title-logo, .cl-title-menu.cl-sheet, .cl-loading-icon, .cl-dots i { animation: none; }
  .cl-loading, .cl-loading.leaving { animation-name: cl-fade; }
  .cl-loading.leaving { animation-name: cl-fade-out; }
}
`
