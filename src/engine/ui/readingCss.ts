/** Styles of what is read and looked through in the sheets (reading.tsx), in the terms of sheetCss.ts: sunk, lit, one accent. */
export const READING_CSS = /* css */ `
.cl-sheet:has(> .cl-head) { flex-direction: column; gap: 12px; }
.cl-look-thing > .cl-shade { display: contents; }
.cl-shade img { filter: brightness(0) opacity(.2) !important; }

.cl-face { display: block; flex: none; width: 100%; height: 100%; overflow: hidden; border-radius: inherit; background: linear-gradient(180deg, rgba(255, 255, 255, .5), rgba(255, 255, 255, .12)); }
.cl-face[style] { border-radius: 38%; }
.cl-face img, .cl-cells-icon .cl-face img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cl-cells-icon > .cl-face { width: 58px; height: 58px; }
.cl-cells[data-tall] .cl-cells-icon > .cl-face { width: 78px; height: 78px; }
.cl-cells[data-tall] .cl-cells-icon .cl-face img { width: 100%; height: 100%; }
.cl-cells[aria-current] .cl-cells-icon > .cl-face { transform: none; }

.cl-side { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 14px; }
.cl-said { flex: none; display: flex; align-items: center; gap: 14px; padding: 10px 18px 10px 10px; border-radius: 28px; background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); font: 700 15px/1.4 var(--ui-font); animation: cl-pop .3s var(--ui-spring); }
.cl-said b { display: block; font-size: 13px; font-weight: 900; color: var(--sh-accent); }

.cl-read { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 18px; padding: 24px 32px 26px; animation: cl-read-in .3s ease-out, cl-fade-top linear both, cl-fade-bottom linear both; animation-timeline: auto, scroll(self), scroll(self); animation-range: normal, 0px 34px, calc(100% - 34px) 100%; }
@keyframes cl-read-in { from { opacity: 0; translate: 0 10px; } }
.cl-read header { flex: none; display: flex; align-items: center; gap: 18px; }
.cl-read h2 { margin: 0; font: 900 26px/1.15 var(--ui-font); }
.cl-read header small { display: block; margin-top: 3px; font-size: 14px; font-weight: 700; color: var(--sh-soft); }
.cl-read-text { flex: none; max-width: 62ch; font: 700 18px/1.6 var(--ui-font); white-space: pre-wrap; overflow-wrap: anywhere; }
.cl-read > small { flex: none; max-width: 62ch; font: 700 14px/1.45 var(--ui-font); color: var(--sh-soft); }
.cl-read > .cl-facts, .cl-read > .cl-finds { flex: none; justify-content: flex-start; }
.cl-read-sign { flex: none; max-width: 62ch; text-align: right; font: 900 18px var(--ui-font); color: var(--sh-soft); }

.cl-gift { flex: none; align-self: flex-start; display: flex; align-items: center; gap: 16px; max-width: 100%; min-width: min(340px, 100%); padding: 10px 22px 10px 14px; border: 0; border-radius: 30px; background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); color: inherit; font: 900 19px/1.2 var(--ui-font); text-align: left; cursor: pointer; transition: transform var(--sh-morph); }
.cl-gift > span { flex: 1; min-width: 0; }
.cl-gift small { display: block; margin-bottom: 3px; font-size: 14px; font-weight: 700; color: var(--sh-soft); }
.cl-gift img { flex: none; filter: drop-shadow(0 6px 6px rgba(40, 30, 40, .25)); transition: transform var(--sh-morph); }
.cl-gift:hover img { transform: scale(1.1) rotate(-5deg); }
.cl-gift:active { transform: scale(.96); }
.cl-gift:disabled { background: var(--sh-well); box-shadow: none; cursor: default; }
.cl-gift:disabled img { transform: none; opacity: .75; }

.cl-step { flex: none; display: flex; gap: 14px; padding: 12px 16px 12px 12px; border-radius: 20px; background: var(--sh-well); text-align: left; }
.cl-step-mark { flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: rgba(255, 255, 255, .5); font-weight: 900; font-size: 16px; font-variant-numeric: tabular-nums; }
.cl-step[data-state='now'] .cl-step-mark { background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); color: var(--sh-accent); }
.cl-step[data-state='done'] .cl-step-mark { background: var(--sh-accent); color: #fff; }
.cl-step[data-state='later'] > * { opacity: .55; }
.cl-step-words { flex: 1; min-width: 0; min-height: 36px; display: flex; flex-direction: column; justify-content: center; gap: 6px; }
.cl-step-top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font: 800 17px/1.25 var(--ui-font); }
.cl-step-top > small { flex: none; }
.cl-step small { font-size: 14px; font-weight: 700; line-height: 1.4; color: var(--sh-soft); font-variant-numeric: tabular-nums; }
.cl-step .cl-step { padding: 8px 12px 8px 8px; background: rgba(255, 255, 255, .28); border-radius: 16px; gap: 10px; }
.cl-step .cl-step .cl-step-mark { width: 28px; height: 28px; font-size: 13px; }
.cl-step .cl-step .cl-step-words { min-height: 28px; gap: 3px; }
.cl-step .cl-step .cl-step-top { font-size: 15px; }
.cl-step .cl-line { flex-wrap: wrap; padding-top: 4px; }

.cl-finds { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.cl-finds > span { display: grid; place-items: center; width: 50px; height: 50px; border-radius: 16px; background: rgba(255, 255, 255, .3); }
.cl-look .cl-finds img { width: 40px; height: 40px; filter: none; }

.cl-facts { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.cl-facts > span { display: inline-flex; align-items: center; gap: 8px; min-height: 34px; padding: 4px 14px 4px 10px; border-radius: 17px; background: rgba(255, 255, 255, .36); font: 800 15px/1.2 var(--ui-font); text-align: left; }

.cl-strip { align-self: stretch; display: flex; flex-direction: column; gap: 5px; text-align: left; }
.cl-strip-words { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 15px; font-weight: 800; }
.cl-strip small { font-size: 13px; font-weight: 700; color: var(--sh-soft); }
.cl-strip-line { display: flex; gap: 2px; }
.cl-strip-line > span { position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 3px; }
.cl-strip-line i { width: 100%; height: 12px; border-radius: 4px; background: rgba(255, 255, 255, .5); }
.cl-strip-line > :first-child i { border-radius: 8px 4px 4px 8px; }
.cl-strip-line > :last-child i { border-radius: 4px 8px 8px 4px; }
.cl-strip-line [data-on] i { background: var(--sh-accent); }
.cl-strip-line [data-now] i { box-shadow: 0 0 0 2.5px #fff, 0 2px 6px rgba(40, 32, 44, .4); z-index: 1; border-radius: 5px; }
.cl-strip-line small { font-size: 11px; line-height: 1; font-weight: 800; white-space: nowrap; }
.cl-strip-line [data-now] small { color: var(--sh-ink); }

@media (max-width: 560px), (max-width: 760px) and (min-height: 541px) {
  .cl-side { order: -1; flex: 0 1 auto; max-height: 50%; }
  .cl-side:not(:has(.cl-read)) > .cl-frame { flex: 0 1 auto !important; max-height: none; }
  .cl-side:has(.cl-read) { order: 0; flex: 1.5 1 0; max-height: none; }
  /* things that wait: the chosen one stays large over its list */
  [data-size='narrow'] > .cl-sheet > .cl-heading { order: -2; }
  .cl-heading + .cl-frame > .cl-frame-in > .cl-look { display: flex; text-align: center; }
  .cl-heading + .cl-frame > .cl-frame-in > .cl-look .cl-look-thing { flex: none; align-self: stretch; width: auto; height: 180px; }
  .cl-heading + .cl-frame > .cl-frame-in > .cl-look h2 { align-self: auto; }
  .cl-side .cl-said { display: none; }
  .cl-read { padding: 16px 18px; gap: 12px; }
  .cl-read h2 { font-size: 20px; }
  .cl-read-text, .cl-read-sign { font-size: 16px; line-height: 1.5; }
  .cl-look .cl-facts, .cl-look .cl-finds, .cl-look .cl-strip { grid-column: 1 / -1; width: 100%; justify-content: flex-start; }
  .cl-look .cl-facts, .cl-look .cl-finds { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .cl-look .cl-facts > span, .cl-look .cl-finds > span { flex: none; white-space: nowrap; }
  .cl-facts > span { min-height: 28px; padding: 2px 10px 2px 7px; font-size: 13px; }
  .cl-finds > span { width: 42px; height: 42px; border-radius: 13px; }
  .cl-look .cl-finds img { width: 34px; height: 34px; }
}
/* a phone on its side: the tabs stay on the heading's line, pictures are smaller, words begin at once, and what is looked at scrolls */
@media (max-height: 540px) and (min-width: 561px) {
  .cl-sheet:has(> .cl-head) { gap: 8px; padding: 12px 14px; }
  .cl-head > .cl-heading { flex: none; font-size: 21px; }
  .cl-head ~ .cl-columns { gap: 12px; }
  .cl-sheet:has(> .cl-heading + .cl-frame > .cl-frame-in > .cl-look) { display: grid; grid-template: auto minmax(0, 1fr) / 38% minmax(0, 1fr); gap: 8px 12px; padding: 12px 14px; }
  .cl-sheet:has(> .cl-heading + .cl-frame > .cl-frame-in > .cl-look) > .cl-heading { grid-column: 1 / -1; font-size: 21px; }
  .cl-side .cl-said { display: none; }
  .cl-look { display: grid; grid-template-columns: 84px 1fr; align-content: start; justify-items: start; gap: 3px 14px; padding: 10px 14px; text-align: left; overflow: auto; scrollbar-width: none; }
  .cl-look-thing { grid-row: 1 / span 2; height: 84px; }
  .cl-look h2 { font-size: 18px; align-self: end; }
  .cl-look p { margin: 0; font-size: 13px; line-height: 1.35; }
  .cl-heading + .cl-frame > .cl-frame-in > .cl-look { display: flex; justify-content: center; text-align: center; }
  .cl-heading + .cl-frame > .cl-frame-in > .cl-look .cl-look-thing { flex: 1; align-self: stretch; width: auto; }
  .cl-heading + .cl-frame > .cl-frame-in > .cl-look h2 { align-self: auto; }
  .cl-look .cl-facts, .cl-look .cl-finds, .cl-look .cl-strip { grid-column: 1 / -1; width: 100%; justify-content: flex-start; }
  .cl-facts > span { min-height: 28px; padding: 2px 10px 2px 7px; font-size: 13px; }
  .cl-read { padding: 12px 18px; gap: 10px; }
  .cl-read header { gap: 12px; }
  .cl-read header > :is(.cl-face, img, svg) { width: 60px !important; height: 60px !important; object-fit: contain; }
  .cl-read h2 { font-size: 19px; }
  .cl-read header small { font-size: 13px; }
  .cl-read-text { font-size: 16px; line-height: 1.45; }
  .cl-step { padding: 8px 12px 8px 8px; }
  .cl-step-top { font-size: 15px; }
}
@media (prefers-reduced-motion: reduce) { .cl-read { animation-name: none, cl-fade-top, cl-fade-bottom; } }
`
