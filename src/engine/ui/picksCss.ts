/** Styles of picks.tsx: pictures sunk in the sheet, the taken one lit; round dabs of colour. */
export const PICKS_CSS = /* css */ `
.cl-picks { display: grid; gap: 10px; grid-template-columns: repeat(auto-fill, minmax(var(--pick), 1fr)); }
.cl-pic { position: relative; min-width: 0; display: flex; flex-direction: column; align-items: stretch; padding: 0 0 10px; border: 0; border-radius: 24px; background: var(--sh-well); color: inherit; font: 800 14px/1.15 var(--ui-font); text-align: center; cursor: pointer; overflow: hidden;
  transition: border-radius var(--sh-morph), background .14s ease-out, transform var(--sh-morph); }
.cl-pic:hover { background: rgba(255, 255, 255, .45); }
.cl-pic:active { transform: scale(.95); }
.cl-pic[aria-pressed='true'] { background: var(--sh-lit); border-radius: 34px; box-shadow: var(--sh-lit-shadow); }
.cl-pic-in { aspect-ratio: 1; display: grid; place-items: center; overflow: hidden; }
.cl-pic[data-tall] .cl-pic-in { aspect-ratio: 5 / 6; }
.cl-pic-in > img { width: 100%; height: 100%; object-fit: contain; transition: transform var(--sh-morph); animation: cl-pic-in .28s ease-out; }
.cl-pic:is(:hover, :focus-visible) .cl-pic-in > img { transform: scale(1.06); }
.cl-pic-in:last-child, .cl-pic-in:has(+ .cl-pic-tick) { margin-bottom: -10px; }
.cl-pic[data-tall] .cl-pic-in > img { width: 122%; height: 122%; }
.cl-pic-name { position: relative; padding: 0 8px; overflow-wrap: anywhere; }
.cl-pic-tick { position: absolute; right: 9px; top: 9px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: #cfe8b8; animation: cl-pop .24s var(--ui-spring); }
@keyframes cl-pic-in { from { opacity: 0; transform: scale(.9); } }
.cl-dabs { display: flex; flex-wrap: wrap; gap: 9px; }
.cl-dab { width: 40px; height: 40px; padding: 0; border: 3px solid rgba(255, 255, 255, .8); border-radius: 50%; box-shadow: 0 2px 6px rgba(40, 32, 44, .16); cursor: pointer; transition: transform var(--sh-morph); }
.cl-dab:hover { transform: scale(1.1); }
.cl-dab:active { transform: scale(.9); }
.cl-dab[aria-pressed='true'] { border-color: #fff; transform: scale(1.14); box-shadow: 0 0 0 3px var(--sh-accent), 0 4px 10px rgba(40, 32, 44, .2); }
.cl-sheet .cl-dab[aria-pressed='true']:focus-visible { outline: 3px solid var(--sh-accent); outline-offset: 5px; }
.cl-ui[data-touch] .cl-dab { width: 46px; height: 46px; }
@media (max-width: 560px) {
  .cl-picks { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .cl-pic { font-size: 13px; border-radius: 20px; }
  .cl-pic[aria-pressed='true'] { border-radius: 26px; }
  .cl-pic-name { padding: 0 3px; font-size: 12px; letter-spacing: -.02em; }
}
@media (prefers-reduced-motion: reduce) { .cl-pic-in > img, .cl-pic-tick { animation: none; } }
`
