/** Styles of the atelier's window (`editor.tsx`): beside the character, or a sheet under them on a tall screen. */
export const EDITOR_CSS = /* css */ `
.cl-atelier { gap: 14px; }
.cl-atelier > .cl-heading { padding-bottom: 0; text-wrap: balance; }
.cl-atelier > .cl-frame { flex: 1 1 0; }
.cl-atelier .cl-frame-in { gap: 0; }
.cl-atelier .cl-scroll { flex: 1; margin: 0; padding: 12px 12px 16px; gap: 14px; }
.cl-atelier .cl-modes { flex: none; margin: 10px 10px 0; }
/* (on a small screen too the choices alone are scrolled: what to change stays over them, the colours of a thing under them) */
.cl-atelier > .cl-frame > .cl-frame-in { overflow: hidden; }
.cl-atelier > .cl-frame > .cl-frame-in > .cl-scroll { flex: 1; overflow: auto; }
.cl-atelier .cl-scroll .cl-modes { margin: 0; }
.cl-atelier h3 { margin: 4px 6px -4px; }
/* a colour of the face with its name; the place of a picture nobody has seen yet */
.cl-atelier-row { display: grid; gap: 8px; }
.cl-atelier-unseen { width: 100%; height: 100%; }
/* the pages, and the lock of the one that is open */
.cl-atelier-tabs { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.cl-atelier-tabs > .cl-tabs { flex: 0 1 auto; min-width: 0; }
.cl-atelier-tabs > .cl-tabs > .cl-btn { gap: 5px; padding: 9px 13px; }
.cl-atelier-tabs > .cl-tool { flex: none; }
.cl-atelier-tabs > .cl-tool[aria-pressed='false'] > * { opacity: .45; filter: grayscale(1); }
.cl-atelier-line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.cl-atelier-line > .cl-input { flex: 1 1 110px; width: auto; min-width: 0; }
.cl-atelier-foot > .cl-input { flex: 1; min-width: 0; }
p.cl-atelier-foot { font: 700 15px/1.3 var(--ui-font); }
/* (its place stays while an outfit is chosen to be written over or thrown away) */
.cl-kept-new { display: grid; }
.cl-kept-new[data-away] { visibility: hidden; }
/* a colour of one's own: the dab of all colours, and the three sliders; other sliders are like them */
.cl-own-dab { display: grid; place-items: center; flex: none; background: conic-gradient(from 90deg, #f59aa5, #f5d58a, #a6dc9c, #8fd5e6, #a9a4ee, #eda0d4, #f59aa5); color: #241d17; }
.cl-own-dab[aria-expanded='true'] { border-color: #fff; box-shadow: 0 0 0 3px var(--sh-accent); }
.cl-own { flex: none; display: grid; gap: 8px; padding: 12px 14px; border-radius: 24px; background: var(--sh-well); }
.cl-own > label { display: grid; grid-template-columns: 116px minmax(0, 1fr); align-items: center; gap: 10px; font: 800 14px/1.2 var(--ui-font); }
.cl-own input[type='range'] { width: 100%; height: 32px; touch-action: pan-y; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, .6); }
.cl-own input[type='range']::-webkit-slider-thumb { width: 32px; height: 32px; box-shadow: 0 1px 5px rgba(40, 32, 44, .4); }
.cl-own input[type='range']::-moz-range-thumb { width: 24px; height: 24px; box-shadow: 0 1px 5px rgba(40, 32, 44, .4); }
.cl-atelier-name { flex: none; display: flex; align-items: center; gap: 14px; font-size: 16px; }
.cl-atelier-foot { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; background: var(--sh-well); border-radius: 24px; margin: 0 6px 6px; }
.cl-atelier-foot > .cl-btn { flex: none; padding: 9px 16px 9px 12px; }
.cl-atelier-foot > b { padding-left: 6px; font-size: 17px; }
/* (one drawing is being changed on a phone: all the room is its own, a button under it leads back to the sections) */
@media (max-width: 560px), (max-height: 540px) {
  .cl-atelier .cl-frame-in:has(> .cl-mark-open) > .cl-modes { display: none; }
}
@media (max-width: 560px) {
  .cl-atelier { gap: 8px; }
  .cl-atelier > .cl-heading { display: none; }
  .cl-atelier .cl-scroll { padding: 10px 8px 12px; }
  .cl-atelier .cl-modes { margin: 6px 6px 0; }
  .cl-atelier .cl-modes button { padding: 8px 12px; font-size: 14px; }
  .cl-atelier .cl-modes, .cl-atelier-foot .cl-dabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .cl-atelier .cl-modes button, .cl-atelier-foot .cl-dab { flex: none; }
  .cl-atelier-foot { padding: 0 10px 0 0; margin: 0 4px 4px; }
  .cl-atelier-foot > .cl-dabs { padding: 8px 10px; }
  .cl-atelier-foot > b { padding: 14px; }
  p.cl-atelier-foot { padding: 10px 14px; }
  .cl-atelier-tabs > .cl-tabs > .cl-btn { padding: 9px 12px; font-size: 15px; }
  .cl-sheet-stand:has(.cl-atelier) .cl-act[data-of='pad'] { font-size: 0; }
  .cl-ui[data-touch] .cl-sheet-stand:has(.cl-atelier) .cl-act-arrow { width: 48px; height: 48px; background: rgba(255, 255, 255, .88); color: var(--sh-ink); }
  .cl-ui[data-device='touch'] .cl-sheet-stand:has(.cl-atelier) .cl-acts, .cl-sheet-stand:has(.cl-atelier) .cl-act[data-of='pad'] { gap: 6px 8px; }
}
@media (max-height: 540px) {
  .cl-atelier { gap: 6px; }
  .cl-atelier > .cl-heading { display: none; }
  .cl-atelier-tabs > .cl-tabs > .cl-btn { padding: 6px 15px; }
  .cl-atelier .cl-modes { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 4px 4px 0; padding: 3px; }
  .cl-atelier .cl-modes button { flex: none; }
  .cl-atelier .cl-modes button { padding: 6px 12px; font-size: 14px; }
  .cl-atelier .cl-scroll { padding: 8px; }
  .cl-atelier .cl-picks { grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); }
  .cl-atelier .cl-pic-name { font-size: 12px; }
  .cl-atelier-foot { padding: 5px 8px; margin: 0 2px 2px; border-radius: 20px; }
  .cl-atelier-foot > .cl-input { padding: 7px 14px; }
  p.cl-atelier-foot { font-size: 13px; }
  /* (the outfits kept: no room for all of it at once, so the whole page is scrolled; a thing being dyed: its sliders come before what else there is) */
  .cl-atelier > .cl-frame > .cl-frame-in:has(> .cl-kept-name) { overflow: auto; }
  .cl-atelier > .cl-frame > .cl-frame-in:has(> .cl-kept-name) > .cl-scroll { flex: none; overflow: visible; }
  /* (what to do with an outfit is under them: over them it would leave of each no more than down to the knees) */
  .cl-atelier .cl-scroll > .cl-modes:has(+ .cl-aside) { order: 1; }
  .cl-atelier .cl-scroll > .cl-modes + .cl-aside { order: 2; min-height: 2.7em; }
  .cl-atelier .cl-frame-in:has(> .cl-scroll > .cl-own:only-child) > .cl-modes { display: none; }
  .cl-atelier-tabs > .cl-tool { width: 36px; height: 36px; }
  .cl-own { gap: 5px; padding: 8px 12px; }
  .cl-atelier-foot > .cl-dabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding: 5px; }
  .cl-atelier-foot .cl-dab { flex: none; width: 36px; height: 36px; }
}
`
