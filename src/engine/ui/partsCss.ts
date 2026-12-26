/** Styles of parts.tsx and Turntable.tsx, in the three materials of the sheets (sheetCss.ts). */
export const PARTS_CSS = /* css */ `
/* the line a sheet begins with */
.cl-head { flex: none; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 18px; min-height: 48px; padding: 0 8px 0 0; }
.cl-head > .cl-heading { padding: 4px 14px 0; }
.cl-head > .cl-coins { font: 900 18px/1 var(--ui-font); padding: 0 12px; }

/* how many */
.cl-stepper { flex: none; display: inline-flex; align-items: center; gap: 4px; padding: 5px; border-radius: 999px; background: var(--sh-well); }
.cl-stepper button { display: grid; place-items: center; width: 46px; height: 46px; padding: 0; border: 0; border-radius: 50%; background: var(--sh-lit); box-shadow: 0 2px 8px rgba(40, 32, 44, .16); color: var(--sh-ink); cursor: pointer; touch-action: manipulation; transition: transform var(--sh-morph), opacity .15s; }
.cl-stepper button:active { transform: scale(.88); }
.cl-stepper button:disabled { opacity: .4; box-shadow: none; cursor: default; }
.cl-stepper output { min-width: 58px; text-align: center; font: 900 24px/1 var(--ui-font); font-variant-numeric: tabular-nums; }

/* a thing's picture on its paint */
.cl-painted { display: grid; place-items: center; border-radius: 12px; }

/* what something takes */
.cl-needs { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.cl-need { min-width: 92px; max-width: 132px; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 11px 9px; border-radius: 20px; background: rgba(255, 255, 255, .58); text-align: center; }
.cl-need-icon { height: 46px; display: grid; place-items: center; }
.cl-need-icon img { width: 46px; height: 46px; }
.cl-need b { display: flex; align-items: center; gap: 3px; font: 900 16px/1.1 var(--ui-font); font-variant-numeric: tabular-nums; }
.cl-need small { width: 0; min-width: 100%; font: 700 12px/1.15 var(--ui-font); color: var(--sh-soft); overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; hyphens: auto; letter-spacing: -.02em; }
.cl-need[data-short] { background: var(--sh-well); }
.cl-need[data-short] b { color: #a3361b; }
.cl-need[data-short] .cl-need-icon { opacity: .6; }

/* colours to choose from */
.cl-choice { display: flex; flex-direction: column; align-items: center; gap: 7px; }
.cl-choice > small { font: 700 13px/1.2 var(--ui-font); color: var(--sh-soft); }
:is(.cl-look, .cl-desk) .cl-swatches { justify-content: center; }

/* what else there is to the thing looked at: it keeps its height, the picture takes the rest */
.cl-look-more { flex: none; align-self: stretch; display: flex; flex-direction: column; align-items: center; gap: 12px; padding-top: 10px; }
.cl-look:has(> .cl-look-more) { overflow: auto; padding: 14px 20px 18px; scrollbar-width: none; }
.cl-look:has(> .cl-look-more) > .cl-look-thing { position: relative; align-self: stretch; min-height: 130px; }
.cl-look:has(> .cl-look-more) > .cl-look-thing > * { position: absolute; inset: 0; margin: auto; width: 100%; height: 100%; max-height: 380px; object-fit: contain; }
.cl-look > .cl-look-thing > .cl-painted { width: auto; aspect-ratio: 1; max-width: 100%; max-height: 340px; border-radius: 34px; }
.cl-look > .cl-look-thing > .cl-painted img { width: 84%; height: 84%; }

/* a low window: what is to be pressed stays in sight, the picture and the cells are smaller */
@media (min-width: 761px) and (min-height: 541px) and (max-height: 700px) {
  .cl-look:has(> .cl-look-more) { gap: 2px; padding: 8px 16px 10px; }
  .cl-look:has(> .cl-look-more) > .cl-look-thing { min-height: 76px; }
  .cl-look:has(> .cl-look-more) > h2 { font-size: 22px; }
  .cl-look:has(> .cl-look-more) > p { margin-top: 2px; font-size: 14px; line-height: 1.3; }
  .cl-look-more { gap: 7px; padding-top: 6px; }
  .cl-look .cl-choice { gap: 4px; }
  .cl-look .cl-swatch { width: 34px; height: 34px; }
  .cl-look .cl-need { padding: 5px 10px 6px; border-radius: 16px; }
  .cl-look .cl-need-icon { height: 34px; }
  .cl-look .cl-need-icon img { width: 34px; height: 34px; }
  .cl-look .cl-stepper { padding: 4px; }
  .cl-look .cl-stepper button { width: 36px; height: 36px; }
}

/* a thing turned about by hand */
.cl-turn { position: absolute; inset: 0; container-type: size; display: grid; place-items: center; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
.cl-turn:active { cursor: grabbing; }
/* (its rows come bottom first, its shadow with them) */
.cl-turn canvas { width: min(100cqw * var(--ui-cq), 100cqh * var(--ui-cq)); height: min(100cqw * var(--ui-cq), 100cqh * var(--ui-cq)); scale: 1 -1; filter: drop-shadow(0 -22px 18px rgba(40, 30, 40, .3)); animation: cl-look-in .38s cubic-bezier(.2, 1.5, .4, 1); }
.cl-turn img { width: min(72cqw * var(--ui-cq), 72cqh * var(--ui-cq)); height: min(72cqw * var(--ui-cq), 72cqh * var(--ui-cq)); object-fit: contain; filter: drop-shadow(0 22px 18px rgba(40, 30, 40, .3)); pointer-events: none; }

/* what one has, under the words of a talk */
.cl-stars { display: flex; gap: 2px; color: var(--sh-soft); }
.cl-dialogue-wrap > .cl-needs { justify-content: flex-start; margin-top: 12px; }

/* how many, and what that comes to */
.cl-sum { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px 22px; font: 900 26px/1 var(--ui-font); font-variant-numeric: tabular-nums; }

/* two boxes of cells side by side, each under its own line */
.cl-pane-top { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 58px; padding: 8px 10px 6px 20px; }
.cl-pane-top h3 { margin: 0; font: 900 18px/1.2 var(--ui-font); }
.cl-pane-top .cl-btn { flex: none; white-space: nowrap; }
.cl-pane-top small { margin-left: 4px; font: 700 14px/1 var(--ui-font); color: var(--sh-soft); font-variant-numeric: tabular-nums; }
.cl-pane-cells { flex: 1; min-height: 0; overflow: auto; scrollbar-width: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(74px, 1fr)); align-content: start; gap: 9px; padding: 8px 14px 18px; }
.cl-pane-cells .cl-slotbox { width: 100%; height: auto; aspect-ratio: 1; }
.cl-pane-cells .cl-slotbox img { width: 78%; height: 78%; }
/* (the name of the one chosen is said at the head of the sheet; under a cell at the edge it would be cut) */
.cl-pane-cells .cl-slotbox::before { display: none; }
.cl-frame-in:has(> .cl-pane-cells) { display: flex; flex-direction: column; }

/* prices of the last days, as bars */

/* a drawing of cells, as large as its frame allows, and the round tools over it */
.cl-drawing { position: absolute; inset: 0; container-type: size; display: grid; place-items: center; touch-action: none; }
.cl-drawing > div { display: grid; gap: 2px; width: calc(min(100cqw * var(--ui-cq), 100cqh * var(--ui-cq)) - 24px); aspect-ratio: 1; padding: 10px; border-radius: 26px; box-shadow: var(--sh-lit-shadow), inset 0 0 0 2px rgba(255, 255, 255, .5); transition: background .2s; }
.cl-drawing button { min-width: 0; min-height: 0; padding: 0; border: 0; border-radius: 22%; background: rgba(255, 255, 255, .13); cursor: pointer; }
.cl-drawing button:hover { background: rgba(255, 255, 255, .34); }
.cl-drawing button[aria-pressed='true'] { background: rgba(255, 255, 255, .92); }
.cl-pens { display: flex; gap: 6px; }
.cl-tool { display: grid; place-items: center; width: 46px; height: 46px; padding: 0; border: 0; border-radius: 50%; background: var(--sh-well); color: var(--sh-ink); cursor: pointer; }
.cl-tool:hover { background: rgba(255, 255, 255, .6); }
.cl-tool[aria-pressed='true'] { background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); }
.cl-tool:disabled { opacity: .38; cursor: default; }
.cl-desk { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 6px 8px; }
.cl-desk .cl-swatches { max-width: 264px; }
.cl-desk > .cl-purse { width: 100%; max-width: 340px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.cl-desk > .cl-purse > :last-child:nth-child(odd) { grid-column: 1 / -1; }
.cl-desk > .cl-input { width: 100%; max-width: 340px; }
.cl-cloth { flex: none; width: 100%; height: 130px; border-radius: 24px; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, .5); }

/* a word that asks for something at once, over the rest */
.cl-slip { flex: none; display: flex; align-items: center; gap: 14px; margin: 0 6px; padding: 8px 10px 8px 18px; border-radius: 24px; background: rgba(255, 255, 255, .58); font: 800 16px/1.25 var(--ui-font); }
.cl-slip > span { flex: 1; min-width: 0; }
.cl-slip small { display: block; margin-top: 2px; font: 700 13px/1.2 var(--ui-font); color: var(--sh-soft); }
.cl-tiles > h3 { grid-column: 1 / -1; }

/* a quiet word about the whole of it; a few switches side by side */
.cl-sheet .cl-aside { flex: none; grid-column: 1 / -1; margin: 0; padding: 2px 14px 6px; font: 700 14px/1.4 var(--ui-font); color: var(--sh-soft); text-wrap: pretty; }
.cl-switches { flex: none; display: flex; flex-wrap: wrap; gap: 8px; padding: 0 8px; }
.cl-switches > .cl-field { flex: 1 1 130px; }

/* its name and what is said of it, at the foot of the picture */
.cl-stage { position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 26px 32px; pointer-events: none; }
.cl-stage h2 { margin: 0; max-width: 18ch; font: 900 36px/1.08 var(--ui-font); letter-spacing: -.015em; text-wrap: balance; }
.cl-stage p { margin: 0; max-width: 34ch; font: 700 16px/1.4 var(--ui-font); color: var(--sh-soft); }
.cl-stage b { margin-top: 6px; padding: 9px 18px; border-radius: 999px; background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); font: 900 24px/1 var(--ui-font); }
.cl-stage b[data-short] { color: #a3361b; }
.cl-purse { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }

/* a finger's and a small screen's */
@media (max-width: 760px), (max-height: 540px) {
  .cl-head { min-height: 0; }
  :is(.cl-look, .cl-look:has(> .cl-look-more)) { display: grid; grid-template-columns: 96px minmax(0, 1fr); align-content: start; justify-items: start; gap: 2px 14px; padding: 10px 14px 12px; text-align: left; }
  :is(.cl-look, .cl-look:has(> .cl-look-more)) > .cl-look-thing { position: relative; align-self: start; grid-row: 1 / span 2; width: 96px; min-height: 0; height: 88px; }
  :is(.cl-look, .cl-look:has(> .cl-look-more)) > .cl-look-thing > * { position: absolute; inset: 0; margin: auto; width: 100%; height: 100%; object-fit: contain; }
  .cl-look > .cl-look-thing > .cl-painted { border-radius: 18px; }
  .cl-look > h2 { align-self: end; font-size: 18px; }
  .cl-look:not(:has(> p)) > h2 { grid-row: 1 / span 2; align-self: center; }
  .cl-look > p { margin: 0; font-size: 13px; line-height: 1.3; }
  .cl-look-more { grid-column: 1 / -1; justify-self: stretch; min-width: 0; flex-direction: row; flex-wrap: wrap; align-items: center; padding-top: 8px; gap: 8px 12px; }
  .cl-look-more > .cl-choice { width: 100%; align-items: flex-start; }
  :is(.cl-look-more, .cl-choice) > .cl-swatches { justify-content: flex-start; }
  .cl-need { min-width: 80px; padding: 5px 4px 6px; border-radius: 15px; }
  .cl-need-icon, .cl-need-icon :is(img, svg) { height: 34px; }
  .cl-need-icon :is(img, svg) { width: 34px; }
  .cl-need b { font-size: 14px; }
  .cl-stepper button { width: 42px; height: 42px; }
  .cl-stepper output { min-width: 48px; font-size: 20px; }
  .cl-sum { font-size: 21px; gap: 8px 16px; }
  .cl-pane-top { min-height: 0; padding: 7px 8px 4px 14px; }
  .cl-pane-top h3 { font-size: 15px; }
  .cl-pane-top small { display: inline-block; margin-left: 0; }
  .cl-pane-cells { grid-template-columns: repeat(auto-fill, minmax(52px, 1fr)); gap: 6px; padding: 5px 10px 12px; }
  .cl-cloth { height: 90px; }
  .cl-stage { padding: 16px 18px; }
  .cl-stage h2 { font-size: 24px; }
  .cl-stage p { font-size: 13px; }
  .cl-stage b { padding: 7px 14px; font-size: 19px; }
  .cl-purse { justify-content: flex-start; }
}
@media (max-width: 560px), (max-width: 760px) and (min-height: 541px) {
  /* the words and what is beside them on one line, the tabs under it; the quiet word about it all makes room */
  .cl-head { gap: 8px; padding: 0; }
  .cl-head > .cl-heading { flex: 1 1 0; min-width: min-content; }
  .cl-ui .cl-head > .cl-btn { padding: 9px 14px; font-size: 14.5px; white-space: nowrap; }
  .cl-cells-name { padding: 0 9px 0 11px; font-size: 14px; }
  .cl-head > :is(.cl-tabs, .cl-modes) { order: 3; flex: 1 1 100%; }
  .cl-head > .cl-modes { flex-wrap: nowrap; }
  .cl-head > .cl-modes button { flex: 1 1 auto; padding: 9px 5px; font-size: 13.5px; white-space: nowrap; }
  .cl-sheet > .cl-aside { display: none; }
  /* (its button goes under its words) */
  .cl-slip { flex-wrap: wrap; padding: 10px 12px 10px 16px; }
  .cl-slip > span { flex-basis: calc(100% - 60px); }
  .cl-slip > .cl-btn { flex: 1; }
  .cl-frame:has(> .cl-frame-in > .cl-drawing) { flex: none; width: 100%; height: auto; aspect-ratio: 1; max-height: 60%; }
  /* a finger scrolls what is chosen from; what is looked at takes no more than half of the sheet */
  .cl-frame:has(> .cl-frame-in > .cl-look > .cl-look-more) { flex: 0 1 auto; max-height: 56%; overflow: hidden; display: flex; flex-direction: column; }
  .cl-frame:has(> .cl-frame-in > .cl-look > .cl-look-more) > .cl-frame-in { height: auto; min-height: 0; flex: 1; }
  .cl-side > .cl-frame.cl-frame:has(> .cl-frame-in > .cl-look > .cl-look-more) { max-height: none; }
}
/* a tablet upright: a list beside a letter keeps room for its names */
@media (min-width: 761px) and (max-width: 1000px) {
  .cl-columns > .cl-frame:first-child:has(.cl-list) { min-width: 270px; }
}
/* …and on a small phone on its side */
@media (max-height: 540px) and (min-width: 561px) and (max-width: 760px) {
  .cl-columns > .cl-frame:first-child:has(.cl-list) { min-width: 250px; }
  .cl-cells-end > .num { min-width: 58px; }
}
/* a narrow one: a row's own words come before the size of its cells */
:root[data-ui-slim] .cl-heading { font-size: 21px; }
:root[data-ui-slim] .cl-ui .cl-head > .cl-btn { padding: 9px 11px; font-size: 13.5px; }
:root[data-ui-slim] .cl-head > .cl-modes button { padding-inline: 2px; font-size: 12.5px; }
:root[data-ui-slim] .cl-cells:not([data-tall]) { gap: 5px; }
:root[data-ui-slim] .cl-cells:not([data-tall]) .cl-cells-icon { width: 48px; }
:root[data-ui-slim] .cl-cells:not([data-tall]) .cl-cells-icon img { width: 40px; height: 40px; }
:root[data-ui-slim] .cl-cells:not([data-tall]) > .cl-cells-name { gap: 4px; padding: 0 6px 0 10px; hyphens: auto; overflow-wrap: anywhere; }
:root[data-ui-slim] .cl-cells-end { gap: 3px; padding: 4px; }
:root[data-ui-slim] .cl-cells-end > :not(.cl-go) { padding: 0 6px; }
:root[data-ui-slim] .cl-cells-end > .num { min-width: 44px; font-size: 15px; }
:root[data-ui-slim] .cl-cells-end > .coin { width: 28px; }
/* a phone lying on its side: the tabs are the head, everything a size smaller */
@media (max-height: 540px) and (min-width: 561px) {
  .cl-head { flex-wrap: nowrap; }
  .cl-head:has(> :is(.cl-tabs, .cl-modes)) > .cl-heading { display: none; }
  .cl-sheet .cl-modes button, .cl-sheet .cl-tabs .cl-btn { padding: 6px 13px; font-size: 14px; }
  .cl-ui .cl-head > .cl-btn { padding: 8px 14px; font-size: 14px; white-space: nowrap; }
  .cl-tool { width: 40px; height: 40px; }
  .cl-sheet:has(> .cl-head) { gap: 7px; }
  .cl-sheet > .cl-aside { display: none; }
  .cl-slip { padding: 4px 8px 4px 14px; font-size: 14px; }
  .cl-tiles { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)) !important; }
  .cl-tile-icon img { width: 50px; height: 50px; }
  .cl-cells-name { padding: 0 9px 0 11px; font-size: 14px; }
  .cl-tile { min-height: 84px; padding: 8px; }
  .cl-tile-name { font-size: 13px; }
  :is(.cl-look, .cl-look:has(> .cl-look-more)) { grid-template-columns: 62px minmax(0, 1fr); padding: 7px 10px 8px; }
  :is(.cl-look, .cl-look:has(> .cl-look-more)) > .cl-look-thing { width: 62px; height: 54px; }
  .cl-look-more { padding-top: 5px; gap: 6px 8px; }
  /* (with little to say of it, its picture has the height) */
  .cl-look:only-child:not(:has(.cl-needs, .cl-choice, .cl-swatches, .cl-painted, .cl-facts, .cl-finds, .cl-strip)) { display: flex; align-items: center; gap: 2px; padding: 10px 14px 12px; text-align: center; }
  .cl-look:only-child:not(:has(.cl-needs, .cl-choice, .cl-swatches, .cl-painted, .cl-facts, .cl-finds, .cl-strip)) > .cl-look-thing { flex: 1; align-self: stretch; width: auto; min-height: 72px; }
  .cl-look:only-child:not(:has(.cl-needs, .cl-choice, .cl-swatches, .cl-painted, .cl-facts, .cl-finds, .cl-strip)) > h2 { align-self: auto; }
  .cl-look:only-child:not(:has(.cl-needs, .cl-choice, .cl-swatches, .cl-painted, .cl-facts, .cl-finds, .cl-strip)) > .cl-look-more { justify-content: center; }
  .cl-need { min-width: 74px; gap: 1px; padding: 3px 3px 4px; }
  .cl-need-icon, .cl-need-icon :is(img, svg) { height: 26px; }
  .cl-need-icon :is(img, svg) { width: 26px; }
  .cl-look .cl-stepper { padding: 3px; }
  .cl-look .cl-stepper button { width: 40px; height: 40px; }
  .cl-look .cl-stepper output { min-width: 34px; font-size: 17px; }
  /* a room's switches in one line (its name is not needed inside it) */
  .cl-heading:has(+ .cl-switches) { display: none; }
  .cl-switches { flex-wrap: nowrap; padding: 0; }
  .cl-switches > .cl-field { flex-wrap: nowrap; min-height: 44px; padding-block: 4px; }
  .cl-switches .cl-field-words { flex-basis: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-turn canvas { animation: none; }
}
`
