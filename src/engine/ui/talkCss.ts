/**
 * Styles of a talk (talk.tsx): the words on a sheet of glass at the foot of the picture, under the faces — a scene's own
 * sheet, the whole of a window at its foot, or a cell in a window. Over its upper edge whose words they are, over the
 * lower one the sign that they go on; the answers beside it, white.
 */
export const TALK_CSS = /* css */ `
:root {
  /* how far what floats beside a talk (its answers) stands off its words: past the sheet's own margin */
  --sh-out: 26px;
}
[data-align='bottom']:has(.cl-dialogue-wrap) { --sh-out: 60px; }
/* a window at the foot of the screen is the talk itself: its speaker is its title */
[data-align='bottom'] > .cl-sheet:has(.cl-dialogue-wrap) { max-width: 100%; border-radius: 40px; }
[data-align='bottom'] > .cl-sheet:has(.cl-dialogue-wrap) > .cl-heading { display: none; }
[data-align='bottom'] > .cl-sheet:has(.cl-dialogue-wrap) > .cl-sheet-body { overflow: visible; padding: 30px 34px 24px; animation: none; mask: none; -webkit-mask: none; }
[data-align='bottom'] > .cl-sheet .cl-dialogue-wrap { width: min(620px, calc(100 * var(--ui-vw) - 96px)); }

.cl-dialogue-wrap { position: relative; }
.cl-dialogue { border-radius: 40px; min-height: 124px; padding: 36px 36px 26px; font-size: 19px; font-weight: 700; line-height: 1.5; text-wrap: pretty; cursor: default; }
.cl-dialogue::after { border-radius: 48px; inset: -8px; }
.cl-dialogue:is([data-typing], [data-goes-on]) { cursor: pointer; }
.cl-dialogue [data-rest]::after { content: attr(data-rest); visibility: hidden; }
.cl-sheet .cl-dialogue { --lglass: 0; background: var(--sh-well); -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; border-radius: 26px; margin-top: 16px; min-height: 92px; padding: 27px 22px 16px; font-size: 17px; line-height: 1.4; }
.cl-sheet .cl-dialogue::before, .cl-sheet .cl-dialogue::after { display: none; }
[data-align='bottom'] > .cl-sheet .cl-dialogue { margin: 0; padding: 4px 2px 0; background: none; min-height: 92px; font-size: 19px; line-height: 1.5; }

/* whose words they are, on a drop of light over the edge */
.cl-dialogue-speaker { position: absolute; left: 26px; top: -21px; display: flex; align-items: center; gap: 10px; max-width: calc(100% - 52px); min-height: 42px; padding: 6px 20px; border-radius: 999px; background: #fff; box-shadow: 0 5px 16px rgba(40, 32, 44, .2); color: var(--sh-ink); font-size: 19px; font-weight: 900; line-height: 1.15; }
.cl-dialogue-speaker small { white-space: nowrap; font-size: 14px; font-weight: 800; color: var(--sh-soft); }
.cl-sheet .cl-dialogue-speaker { left: 14px; min-height: 34px; padding: 4px 16px; top: -18px; font-size: 16px; }
[data-align='bottom'] > .cl-sheet .cl-dialogue-speaker { left: -8px; top: -51px; min-height: 42px; padding: 6px 20px; font-size: 19px; }
.cl-hearts { display: inline-flex; align-items: center; gap: 2px; vertical-align: middle; }
/* …and that there is more, nudging on */
.cl-next { position: absolute; right: 26px; bottom: -20px; display: flex; align-items: center; gap: 8px; min-height: 42px; padding: 6px 16px 6px 20px; border: 0; border-radius: 999px; background: #fff; box-shadow: 0 5px 16px rgba(40, 32, 44, .22); color: var(--sh-ink); font: 900 17px/1.2 var(--ui-font); cursor: pointer; animation: cl-answer .3s var(--ui-spring) both; transition: transform var(--sh-morph); }
.cl-next:hover { transform: scale(1.05); }
.cl-next:active { transform: scale(.95); }
.cl-next .cl-go { animation: none; margin-left: -8px; }
.cl-next > .cl-ic { animation: cl-goes-on 1.1s ease-in-out infinite; }
@keyframes cl-goes-on { 50% { transform: translateX(5px); } }

/* what goes with the words: things, papers (they hold the sheet open: the words need no room kept for more of them) */
[data-align='bottom'] > .cl-sheet .cl-dialogue:has(> :is(.cl-talk-under, .cl-errand)) { min-height: 0; }
.cl-talk-under { display: flex; flex-direction: column; gap: 8px; max-height: min(290px, calc(36 * var(--ui-vh))); margin: 12px -10px -14px; padding: 4px 10px 24px; overflow: auto; font-size: 16px; line-height: 1.3; animation-name: cl-fade-top, cl-fade-bottom; }
.cl-talk-under > * { flex: none; }
/* (two rows of cells and a glimpse of the third: more would hide the one they are for) */
.cl-talk-under:has(> .cl-grid) { max-height: min(204px, calc(34 * var(--ui-vh))); }
.cl-talk-under .cl-grid { justify-content: start; width: auto; }
.cl-talk-under .cl-tile { min-height: 96px; padding: 8px 10px 9px; font-size: 15px; }
/* what stands quietly under the words: a purse, a level */
.cl-talk-foot { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 10px; font-size: 15px; font-weight: 800; color: var(--sh-soft); }
.cl-talk-foot .cl-coins { color: var(--sh-ink); }

/* the answers float to the right of the talk (out of flow, so it never jumps): white, the usual one whitest */
.cl-choices { position: absolute; left: calc(100% + var(--sh-out)); bottom: 0; z-index: 20; display: flex; flex-direction: column; align-items: stretch; gap: 10px; min-width: 156px;
  max-width: clamp(156px, calc(50 * var(--ui-vw) - 396px), 300px); width: max-content; }
/* a whole sentence for an answer takes as many lines as it needs, within the screen */
.cl-choices .cl-btn { text-align: center; text-wrap: balance; overflow-wrap: anywhere; line-height: 1.25; border-radius: 26px; max-width: 100%; min-height: 48px; padding: 11px 22px; font-size: 17px; animation: cl-answer .3s var(--ui-spring) both; }
.cl-choices .cl-btn:has(> .cl-ic) { justify-content: flex-start; gap: 12px; padding-left: 16px; text-align: left; }
.cl-choices .cl-btn.secondary { background: color-mix(in srgb, #fff 80%, transparent); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); box-shadow: 0 4px 14px rgba(24, 28, 44, .18); }
.cl-choices .cl-btn.secondary:is(:hover, :focus-visible) { background: #fff; }
.cl-choices:has(.secondary:is(:hover, :focus-visible)) .cl-btn:not(.secondary, :hover, :focus-visible) { background: color-mix(in srgb, #fff 80%, transparent); }
.cl-choices .cl-btn:nth-child(2) { animation-delay: .04s; }
.cl-choices .cl-btn:nth-child(3) { animation-delay: .08s; }
.cl-choices .cl-btn:nth-child(n + 4) { animation-delay: .12s; }
.cl-choices[data-many] { gap: 7px; }
.cl-choices[data-many] .cl-btn { min-height: 42px; padding-top: 8px; padding-bottom: 8px; font-size: 16px; }
@keyframes cl-answer { from { opacity: 0; transform: translateX(-14px) scale(.92); } }
/* (how much room there is counts in the interface's own pixels: scale.ts) */
:where(:root[data-ui-over]) .cl-choices { left: 0; right: 0; bottom: calc(100% + var(--sh-out)); flex-direction: row; flex-wrap: wrap; justify-content: flex-end; gap: 8px; width: auto; max-width: none; }
@media (max-width: 560px) {
  .cl-dialogue, [data-align='bottom'] > .cl-sheet .cl-dialogue { font-size: 17px; line-height: 1.42; }
  .cl-dialogue { padding: 32px 24px 24px; }
  [data-align='bottom'] > .cl-sheet:has(.cl-dialogue-wrap) > .cl-sheet-body { padding: 28px 22px 20px; }
  [data-align='bottom'] > .cl-sheet .cl-dialogue-wrap { width: calc(100 * var(--ui-vw) - 72px); }
  .cl-dialogue-speaker, [data-align='bottom'] > .cl-sheet .cl-dialogue-speaker { font-size: 17px; padding: 6px 16px; gap: 8px; }
  [data-align='bottom'] > .cl-sheet .cl-dialogue-speaker { left: -4px; top: -49px; }
  .cl-dialogue-speaker, [data-align='bottom'] > .cl-sheet .cl-dialogue-speaker { max-width: calc(100% + 14px); }
  .cl-dialogue-speaker small { font-size: 13px; }
  .cl-dialogue-speaker .cl-hearts .cl-ic { width: 15px; height: 15px; }
  .cl-talk-under .cl-grid { --cl-cell: 56px; --cl-gap: 6px; }
  .cl-talk-under .cl-slotbox { width: 56px; height: 56px; }
  /* two across: they stay under the faces */
  .cl-choices { display: grid; grid-template-columns: 1fr 1fr; left: -14px; right: -14px; }
  .cl-choices > :only-child { grid-column: 2; }
  .cl-choices .cl-btn, .cl-choices[data-many] .cl-btn { font-size: 15px; min-height: 48px; padding: 7px 12px; line-height: 1.15; }
  .cl-choices .cl-btn:has(> .cl-ic) { gap: 8px; padding: 7px 5px 7px 12px; }
  .cl-choices[data-many] { gap: 6px; }
  .cl-choices[data-many] .cl-btn { min-height: 44px; padding-block: 5px; }
}
/* a low upright one (a browser with its bars): the words are smaller, so the faces keep their room */
@media (max-width: 560px) and (max-height: 700px) and (min-height: 541px) {
  .cl-dialogue, [data-align='bottom'] > .cl-sheet .cl-dialogue { min-height: 0; font-size: 15.5px; line-height: 1.34; }
  [data-align='bottom'] > .cl-sheet:has(.cl-dialogue-wrap) > .cl-sheet-body { padding: 24px 20px 14px; }
  [data-align='bottom'] > .cl-sheet .cl-dialogue-speaker { top: -44px; min-height: 36px; }
  [data-align='bottom']:has(.cl-dialogue-wrap) { --sh-out: 48px; }
  .cl-choices, .cl-choices[data-many] { gap: 5px; }
  .cl-choices .cl-btn, .cl-choices[data-many] .cl-btn { min-height: 40px; padding-block: 3px; font-size: 14px; }
  .cl-talk-foot { margin-top: 6px; }
}
/* a phone on its side: the words to the left and low, the answers in a column at the right edge, the faces over them */
@media (max-height: 540px) and (min-width: 561px) {
  :root { --cl-talk-w: min(560px, max(calc(100 * var(--ui-vw) - 356px), calc(52 * var(--ui-vw)))); }
  .cl-sheet-stand[data-align='bottom']:has(.cl-dialogue-wrap) { align-items: flex-start; }
  [data-align='bottom'] > .cl-sheet .cl-dialogue-wrap { width: var(--cl-talk-w); }
  [data-align='bottom'] > .cl-sheet:has(.cl-dialogue-wrap) > .cl-sheet-body { padding: 24px 28px 14px; }
  [data-align='bottom']:has(.cl-dialogue-wrap) { --sh-out: 48px; }
  [data-align='bottom'] > .cl-sheet .cl-dialogue { min-height: 62px; font-size: 17px; line-height: 1.35; }
  [data-align='bottom'] > .cl-sheet .cl-dialogue-speaker { top: -44px; min-height: 36px; font-size: 17px; }
  .cl-scene .cl-dialogue { min-height: 88px; padding: 28px 30px 18px; font-size: 17px; line-height: 1.35; }
  .cl-talk-under { max-height: calc(34 * var(--ui-vh)); margin-top: 8px; }
  .cl-talk-under .cl-slotbox { width: 56px; height: 56px; }
  .cl-talk-under .cl-grid { --cl-cell: 56px; --cl-gap: 6px; }
  .cl-sheet-stand .cl-choices { left: calc(100% + var(--sh-out)); right: auto; bottom: -10px; flex-direction: column; flex-wrap: nowrap; gap: 5px; width: max-content; max-width: min(236px, calc(100 * var(--ui-vw) - var(--cl-talk-w) - 116px)); }
  .cl-sheet-stand .cl-choices .cl-btn { min-height: 40px; padding: 5px 16px 5px 14px; font-size: 15px; line-height: 1.15; }
  /* (more than there is height for are scrolled by a finger) */
  .cl-sheet-stand .cl-choices[data-many] { gap: 4px; max-height: calc(100 * var(--ui-vh) - 74px); margin: 0 -10px -10px; padding: 0 10px 10px; box-sizing: content-box; overflow: auto; scrollbar-width: none; }
  .cl-sheet-stand .cl-choices[data-many] .cl-btn { flex: none; min-height: 40px; padding-top: 2px; padding-bottom: 2px; font-size: 14px; }
  .cl-sheet-stand .cl-choices[data-many]:has(> :nth-child(8)) .cl-btn { min-height: 36px; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-choices .cl-btn, .cl-next, .cl-next > .cl-ic { animation: none; }
}
`
