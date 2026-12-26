/** A leaf with its rib, upright, its middle at 0 0. */
const LEAF =
  '<path d="M0 11C-9 5-8-6 0-13 8-6 9 5 0 11Z" fill="#33432b"/><path d="M0 14V-6M0 5-4 1M0 1 4-3" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".6"/>'
/** Leaves blown about, five to a tile. */
const LEAVES = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="130" viewBox="0 0 150 130"><g opacity=".1">${[
    'translate(22 26) rotate(-28)',
    'translate(76 18) rotate(64) scale(.9)',
    'translate(124 44) rotate(-8) scale(1.05)',
    'translate(48 82) rotate(112)',
    'translate(102 104) rotate(24) scale(.92)',
  ]
    .map((at) => `<g transform="${at}">${LEAF}</g>`)
    .join('')}</g></svg>`,
)}")`

/** Styles of the windows of glass (Sheet.tsx). Everything in them is one of three: the sheet, a cell sunk in it, a cell filled with light. */
export const SHEET_CSS = /* css */ `
:root {
  --sh-ink: #241d17;
  --sh-soft: #55493f;
  --sh-well: rgba(52, 44, 46, .13);
  --sh-line: rgba(255, 255, 255, .85);
  --sh-morph: .26s cubic-bezier(.3, 1.5, .5, 1);
}
.cl-ui[data-sheet] .cl-slot:not(.cl-slot-screen) { opacity: 0; visibility: hidden; pointer-events: none; }
/* the island stays as it is; only the foot of the picture is a little darker, for the words there */
.cl-backdrop.sheet { background: none; backdrop-filter: none; }
.cl-backdrop.sheet::before { content: ''; position: absolute; inset: auto 0 0; height: 82px; background: linear-gradient(0deg, rgba(20, 24, 34, .58), rgba(20, 24, 34, .34) 55%, rgba(20, 24, 34, 0)); pointer-events: none; }
.cl-sheet-stand { position: absolute; inset: 26px 28px 14px; display: flex; flex-direction: column; align-items: center; gap: 24px; animation: cl-sheet-in .38s cubic-bezier(.2, 1.25, .4, 1); pointer-events: none; }
.cl-sheet-stand > * { pointer-events: auto; }
@keyframes cl-sheet-in { from { opacity: 0; transform: translateY(22px) scale(.975); } }
.cl-sheet { position: relative; isolation: isolate; flex: 1; min-height: 0; width: 100%; max-width: 1320px; border-radius: 46px; display: flex; gap: 26px; padding: 18px; color: var(--sh-ink); font-weight: 800;
  background: var(--lg-pane-film); backdrop-filter: blur(var(--lg-pane-frost)) saturate(1.3); box-shadow: 0 20px 50px rgba(24, 28, 44, .22); }
.cl-ui[data-lglass] .cl-sheet { background: none; backdrop-filter: none; }
[data-size='narrow'] > .cl-sheet { max-width: 600px; }
/* the thin line round the sheet, and the leaves in it */
.cl-sheet::after { content: ''; position: absolute; inset: -9px; border-radius: 55px; border: 1.5px solid var(--sh-line); opacity: .75; pointer-events: none; }
.cl-sheet::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: ${LEAVES}; pointer-events: none; }
.cl-frame { flex: 1 1 0; min-width: 0; min-height: 0; border: 1.5px solid var(--sh-line); border-radius: 32px; padding: 6px; }
.cl-frame-in { position: relative; height: 100%; border-radius: 25px; overflow: hidden; display: flex; flex-direction: column; }
.cl-frame[data-sunk] > .cl-frame-in { background: var(--sh-well); }
.cl-list { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 8px; padding: 10px; scrollbar-width: none;
  mask: linear-gradient(180deg, transparent, #000 10px, #000 calc(100% - 26px), transparent); }
.cl-list::-webkit-scrollbar { display: none; }
.cl-list h3 { margin: 10px 4px 0; font: 800 14px var(--ui-font); color: var(--sh-soft); }
.cl-list h3:first-child { margin-top: 2px; }
.cl-cells { flex: none; display: flex; align-items: stretch; gap: 8px; width: 100%; height: 58px; padding: 0; border: 0; background: none; color: inherit; font: 800 17px/1.2 var(--ui-font); text-align: left; cursor: pointer; outline: none; }
.cl-cells > * { border-radius: 18px; background: var(--sh-well); transition: border-radius var(--sh-morph), background .14s ease-out, transform var(--sh-morph); }
.cl-cells-icon { flex: none; width: 58px; display: grid; place-items: center; font-size: 24px; }
.cl-cells-icon img { width: 44px; height: 44px; transition: transform var(--sh-morph); }
.cl-cells-name { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 18px; }
.cl-cells-name > span:first-child { min-width: 0; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.cl-cells small { display: block; font-size: 13px; font-weight: 700; color: var(--sh-soft); }
.cl-cells-end { flex: none; display: flex; gap: 6px; padding: 6px; font-variant-numeric: tabular-nums; }
.cl-cells-end > * { display: grid; place-items: center end; border-radius: 13px; padding: 0 12px; background: var(--sh-well); transition: border-radius var(--sh-morph); }
.cl-cells-end > .coin { width: 46px; padding: 0; place-items: center; font-size: 21px; }
.cl-cells-end > .num { min-width: 104px; }
.cl-cells-end > .num[data-short] { color: #a3361b; }
.cl-cells[data-dim] > * { opacity: .5; }
.cl-cells[aria-current] > * { background: #fff; border-radius: 29px; box-shadow: 0 4px 14px rgba(40, 32, 44, .14); }
.cl-cells[aria-current] .cl-cells-end > * { background: #ece8e6; border-radius: 23px; }
.cl-cells[aria-current] .cl-cells-icon img { transform: scale(1.14) rotate(-5deg); }
.cl-cells:active > * { transform: scale(.975); }
.cl-ui[data-device='gamepad'] .cl-cells[data-chosen] { outline: none; scale: 1; box-shadow: none; }
.cl-look { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; padding: 18px 26px 24px; }
.cl-look-thing { flex: 1; min-height: 0; width: 100%; display: grid; place-items: center; }
.cl-look-thing img { width: min(100%, 460px); height: auto; max-height: 100%; object-fit: contain; filter: drop-shadow(0 16px 14px rgba(40, 30, 40, .28)); animation: cl-look-in .34s cubic-bezier(.2, 1.5, .4, 1); }
@keyframes cl-look-in { from { opacity: 0; transform: scale(.82) rotate(-7deg); } }
.cl-look h2 { margin: 0; font: 900 26px/1.15 var(--ui-font); }
.cl-look p { margin: 4px 0 0; max-width: 40ch; font: 700 15px/1.45 var(--ui-font); color: var(--sh-soft); }
.cl-meter { height: 8px; border-radius: 8px; background: rgba(255, 255, 255, .75); overflow: hidden; }
.cl-meter i { display: block; height: 100%; border-radius: inherit; background: #7d55dc; transition: width .5s cubic-bezier(.2, 1.2, .4, 1); }
.cl-acts { flex: none; min-height: 44px; align-self: stretch; display: flex; align-items: center; justify-content: flex-start; flex-wrap: wrap; gap: 6px 34px; padding: 0 26px; }
[data-size='narrow'] > .cl-acts { justify-content: center; }
.cl-act { display: flex; align-items: center; gap: 10px; border: 0; padding: 4px 0; background: none; color: #fff; font: 800 21px var(--ui-font); cursor: pointer; text-shadow: 0 1px 3px rgba(16, 20, 32, .55), 0 0 14px rgba(16, 20, 32, .3); transition: transform var(--sh-morph); }
.cl-act:hover { transform: translateY(-2px); }
.cl-act:active { transform: scale(.94); }
.cl-act b { display: none; place-items: center; min-width: 30px; height: 30px; border-radius: 15px; font-size: 17px; font-weight: 900; text-shadow: none; box-shadow: 0 2px 6px rgba(16, 20, 32, .25); }
.cl-ui[data-device='keyboard'] .cl-act b.key { display: grid; padding: 0 9px; border-radius: 10px; background: #fff; color: var(--sh-ink); font-size: 14px; }
.cl-ui[data-device='gamepad'] .cl-act b.pad { display: grid; }
.cl-ui[data-device='touch'] .cl-act { padding: 8px 18px; border-radius: 999px; background: rgba(255, 255, 255, .22); }
.cl-act[data-of='back'] b.pad { background: #2fb457; color: #fff; }
.cl-act[data-of='go'] b.pad { background: #f03a3e; color: #fff; }
.cl-act[data-of='y'] b.pad { background: #ffcb1f; color: #30260a; }
.cl-act[data-of='x'] b.pad { background: #12b5e6; color: #06303f; }
@media (max-width: 760px) {
  .cl-sheet-stand { inset: 14px 14px 8px; gap: 14px; }
  .cl-sheet { flex-direction: column; gap: 14px; padding: 12px; border-radius: 34px; }
  .cl-sheet::after { inset: -6px; border-radius: 40px; }
  .cl-act { font-size: 16px; }
  /* what is looked at lies along the top, its words beside it */
  .cl-frame:has(> .cl-frame-in > .cl-look) { order: -1; flex: none; }
  .cl-look { display: grid; grid-template-columns: 112px 1fr; align-content: center; justify-items: start; gap: 2px 14px; padding: 12px 14px; text-align: left; }
  .cl-look-thing { grid-row: 1 / span 3; height: 112px; }
  .cl-look h2 { font-size: 18px; }
  .cl-look p { margin: 0; font-size: 13px; }
  .cl-list { padding: 8px; }
  .cl-cells { font-size: 15px; }
  .cl-cells-name { padding: 0 12px; }
  .cl-cells-end > .num { min-width: 58px; padding: 0 9px; }
  .cl-cells-end > .coin { width: 34px; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-sheet-stand, .cl-look-thing img { animation: none; }
  .cl-cells > *, .cl-cells-end > *, .cl-cells-icon img { transition: none; }
}
@media (prefers-reduced-transparency: reduce) {
  .cl-ui .cl-sheet, .cl-ui[data-lglass] .cl-sheet { background: #f4f1ee; }
}
`
