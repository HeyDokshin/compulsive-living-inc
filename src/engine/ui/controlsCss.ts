/** A small arrow down, for the fields one opens. */
const DOWN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#241d17" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>')}")`

/**
 * Buttons, tabs, fields, cells and the talk (components.tsx, kit.tsx), in the language of the sheets (sheetCss.ts):
 * sunk — what may be pressed or filled in, filled with light — what is chosen and the step forward. They squash under a
 * finger and grow a little when chosen; the ring (\`--sh-ring\`) is the keyboard's and the gamepad's.
 */
export const CONTROLS_CSS = /* css */ `
.cl-ic { display: block; flex: none; overflow: visible; }
.cl-ic-text { line-height: 1; }
.cl-ic-in { display: inline-block; vertical-align: -.2em; margin: 0 .08em; }
.cl-coins { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; font-variant-numeric: tabular-nums; }

.cl-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 999px; padding: 11px 22px; font: 800 15px/1.25 var(--ui-font); color: var(--sh-ink); cursor: pointer;
  background: var(--sh-lit); box-shadow: 0 3px 12px rgba(40, 32, 44, .18); transition: transform var(--sh-morph), background-color .15s, box-shadow .15s; }
.cl-btn:hover { transform: translateY(-1px) scale(1.02); box-shadow: 0 6px 16px rgba(40, 32, 44, .2); }
.cl-btn:active { transform: scale(.94); }
.cl-btn.secondary { background: var(--sh-well); box-shadow: none; }
.cl-btn.secondary:hover { background: rgba(255, 255, 255, .62); }
.cl-btn.danger { color: #b02a1c; }
.cl-btn:disabled { opacity: .42; cursor: default; transform: none; box-shadow: none; }
/* tabs and the choices of a setting: words, the chosen one on a drop of light */
.cl-btn.cl-pick { padding: 9px 18px; box-shadow: 0 2px 8px rgba(40, 32, 44, .14); }
.cl-btn.cl-pick.secondary { background: transparent; box-shadow: none; color: var(--sh-soft); }
.cl-btn.cl-pick.secondary:hover { background: rgba(255, 255, 255, .4); color: var(--sh-ink); transform: none; }
.cl-tabs, .cl-sheet .cl-modes { position: relative; isolation: isolate; display: flex; align-items: center; gap: 2px; flex: none; width: fit-content; max-width: 100%; margin: 0; padding: 5px; border-radius: 999px; background: var(--sh-well); box-shadow: none; }
.cl-tabs { overflow-x: auto; scrollbar-width: none; --cl-fade-l: 0px; --cl-fade-r: 0px;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 var(--cl-fade-l), #000 calc(100% - var(--cl-fade-r)), transparent);
  mask-image: linear-gradient(90deg, transparent, #000 var(--cl-fade-l), #000 calc(100% - var(--cl-fade-r)), transparent); }
.cl-tabs::-webkit-scrollbar { display: none; }
.cl-tabs[data-more~='left'] { --cl-fade-l: 32px; }
.cl-tabs[data-more~='right'] { --cl-fade-r: 32px; }
.cl-tabs > * { flex: none; white-space: nowrap; }
.cl-sheet .cl-modes { flex-wrap: wrap; border-radius: 24px; }
.cl-sheet .cl-modes button { padding: 9px 16px; font: 800 15px/1.25 var(--ui-font); color: var(--sh-soft); transition: color .15s, transform var(--sh-morph); }
.cl-sheet .cl-modes button:active { transform: scale(.94); }
/* the drop glides from one to another (ui/drop.ts) */
[data-drop]::before { content: ''; position: absolute; z-index: -1; left: 0; top: 0; width: var(--cl-drop-w); height: var(--cl-drop-h); border-radius: 999px; background: var(--sh-lit); box-shadow: 0 2px 8px rgba(40, 32, 44, .16);
  transform: translate(var(--cl-drop-x), var(--cl-drop-y)); }
[data-drop='moves']::before { transition: transform .36s cubic-bezier(.3, 1.35, .5, 1), width .3s ease-out, height .3s ease-out; }
[data-drop] > .cl-btn.cl-pick:not(.secondary), .cl-sheet .cl-modes[data-drop] > [aria-pressed='true'] { background: transparent; box-shadow: none; color: var(--sh-ink); }

/* a line of a form; an old row of a list; a line with buttons (on a phone they go under the words) */
.cl-field { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; min-height: 58px; padding: 8px 10px 8px 18px; border-radius: 20px; background: var(--sh-well); font-weight: 800; }
.cl-field-words { flex: 1 1 140px; min-width: 0; }
.cl-field small { display: block; margin-top: 2px; font-size: 13px; font-weight: 700; line-height: 1.35; color: var(--sh-soft); }
.cl-field[data-stack] { flex-direction: column; align-items: stretch; flex-wrap: nowrap; padding: 12px; }
.cl-field[data-stack] .cl-field-words { flex: none; padding: 0 6px; }
.cl-field > input[type='checkbox'] { margin-right: 8px; }
.cl-field { --cl-track: rgba(255, 255, 255, .32); }
.cl-row { flex: none; display: flex; align-items: center; gap: 8px; min-height: 42px; border: 0; border-radius: 15px; padding: 8px 14px; background: var(--sh-well); color: var(--sh-ink); text-align: left; cursor: pointer;
  font: 800 15px/1.25 var(--ui-font); transition: background-color .14s, border-radius var(--sh-morph), transform var(--sh-morph); }
.cl-row:hover { background: rgba(255, 255, 255, .55); }
.cl-row:active { transform: scale(.98); }
.cl-row[aria-pressed='true'] { background: var(--sh-lit); border-radius: 21px; box-shadow: var(--sh-lit-shadow); }
.cl-line { display: flex; align-items: center; gap: 8px; }

.cl-input, .cl-sheet select { border: 0; border-radius: 17px; padding: 12px 16px; font: 800 16px/1.3 var(--ui-font); color: var(--sh-ink); background: rgba(255, 255, 255, .6); outline: none; width: 100%;
  box-shadow: inset 0 1.5px 3px rgba(52, 44, 46, .16); transition: background-color .16s, box-shadow .16s; }
:is(.cl-input, .cl-sheet select):hover { background: rgba(255, 255, 255, .78); }
:is(.cl-input, .cl-sheet select):focus { background: #fff; box-shadow: 0 0 0 3px var(--sh-accent); }
.cl-input::placeholder { color: var(--sh-soft); opacity: .7; }
textarea.cl-input { resize: vertical; min-height: 88px; }
.cl-input[type='date'] { width: auto; }
.cl-sheet select { appearance: none; -webkit-appearance: none; width: auto; padding-right: 42px; cursor: pointer; background-image: ${DOWN}; background-repeat: no-repeat; background-position: right 14px center; background-size: 18px; }
.cl-code { font: 500 12px ui-monospace, Menlo, monospace; }
.cl-ui input[type='checkbox'] { appearance: none; -webkit-appearance: none; flex: none; width: 54px !important; height: 32px !important; margin: 0; border-radius: 999px; background: rgba(52, 44, 46, .24); cursor: pointer; position: relative; transition: background-color .18s; }
.cl-ui input[type='checkbox']::after { content: ''; position: absolute; top: 4px; left: 4px; width: 24px; height: 24px; border-radius: 12px; background: #fff; box-shadow: 0 2px 5px rgba(40, 32, 44, .3); transition: transform var(--sh-morph), width .16s; }
.cl-ui input[type='checkbox']:active::after { width: 29px; }
.cl-ui input[type='checkbox']:checked { background: var(--sh-accent); }
.cl-ui input[type='checkbox']:checked::after { transform: translateX(22px); }
.cl-ui input[type='checkbox']:checked:active::after { transform: translateX(17px); }
/* a slider: a pill filled up to its knob */
.cl-ui input[type='range'] { appearance: none; -webkit-appearance: none; height: 28px; margin: 0; border-radius: 999px; overflow: hidden; background: rgba(255, 255, 255, .55); box-shadow: inset 0 1.5px 3px rgba(52, 44, 46, .16); cursor: pointer; }
.cl-ui input[type='range']::-webkit-slider-thumb { appearance: none; -webkit-appearance: none; width: 28px; height: 28px; border: 4px solid var(--sh-accent); border-radius: 50%; background: #fff; box-shadow: -414px 0 0 400px var(--sh-accent); }
.cl-ui input[type='range']::-moz-range-thumb { width: 20px; height: 20px; border: 4px solid var(--sh-accent); border-radius: 50%; background: #fff; box-shadow: -414px 0 0 400px var(--sh-accent); }
.cl-sheet summary { cursor: pointer; font-weight: 800; border-radius: 12px; }

.cl-key { display: inline-grid; place-items: center; min-width: 26px; height: 26px; padding: 0 8px; border-radius: 9px; background: #fff; box-shadow: 0 2px 0 rgba(52, 44, 46, .25); font-size: 13px; font-weight: 900; color: var(--sh-ink); }
.cl-badge { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 24px; height: 24px; padding: 0 9px; border-radius: 999px; background: rgba(255, 255, 255, .7); font-size: 13px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }
.cl-badge[data-hot] { background: #f03a3e; color: #fff; }
.cl-empty { margin: auto; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 30px 26px; text-align: center; color: var(--sh-soft); font-weight: 700; }
.cl-empty .cl-ic { animation: cl-bob 4s ease-in-out infinite; }
.cl-empty p { margin: 0; max-width: 36ch; }

/* cells of things: the pockets, a chest, what can be made. Its name shows under the one pointed at */
.cl-grid { --cl-cell: 76px; --cl-gap: 8px; display: grid; gap: var(--cl-gap); grid-template-columns: repeat(auto-fill, var(--cl-cell)); justify-content: center;
  width: calc(var(--cl-columns) * (var(--cl-cell) + var(--cl-gap)) - var(--cl-gap)); max-width: 100%; }
.cl-slotbox { position: relative; flex: none; width: 76px; height: 76px; border-radius: 20px; background: var(--sh-well); display: flex; align-items: center; justify-content: center; cursor: pointer; outline: none;
  transition: transform var(--sh-morph), border-radius var(--sh-morph), background-color .15s, box-shadow .15s; }
.cl-slotbox:hover { background-color: rgba(255, 255, 255, .6); transform: scale(1.05); z-index: 2; }
.cl-slotbox:active { transform: scale(.94); }
.cl-slotbox.selected { background: var(--sh-lit); border-radius: 30px; box-shadow: var(--sh-lit-shadow); transform: scale(1.05); }
.cl-slotbox.equipped::after { content: ''; position: absolute; top: 8px; left: 8px; width: 10px; height: 10px; border-radius: 50%; background: var(--sh-accent); box-shadow: 0 0 0 2px #fff; }
.cl-slotbox img { width: 60px; height: 60px; pointer-events: none; filter: drop-shadow(0 3px 3px rgba(40, 30, 40, .22)); transition: transform var(--sh-morph); }
:is(.cl-slotbox:hover, .cl-slotbox.selected) img { transform: scale(1.08) rotate(-4deg); }
.cl-slotbox[data-name]::before { content: attr(data-name); position: absolute; z-index: 3; top: calc(100% - 9px); left: 50%; width: max-content; max-width: 150px; padding: 5px 12px; border-radius: 13px; background: #fff; box-shadow: 0 5px 16px rgba(40, 32, 44, .24); color: var(--sh-ink); font: 800 13px/1.2 var(--ui-font); text-align: center; pointer-events: none;
  opacity: 0; transform: translate(-50%, -5px) scale(.86); transition: opacity .12s, transform var(--sh-morph); }
.cl-slotbox[data-name]:is(:hover, :focus-visible, [data-chosen])::before { opacity: 1; transform: translate(-50%, 0); }
.cl-count { position: absolute; right: 4px; bottom: 4px; min-width: 24px; padding: 0 6px; border-radius: 999px; background: #fff; box-shadow: 0 1px 4px rgba(40, 32, 44, .25); font-size: 13px; font-weight: 900; line-height: 22px; text-align: center; font-variant-numeric: tabular-nums; }
/* …the pockets' own: as large as there is room for, the chosen one filled with light and rounder, the one in the hands marked */
.cl-cell { position: relative; display: grid; place-items: center; width: var(--cl-cell, 76px); height: var(--cl-cell, 76px); padding: 0; border: 0; border-radius: 24%; background: var(--sh-well); color: inherit; font: inherit; cursor: pointer; outline: none;
  transition: transform var(--sh-morph), border-radius var(--sh-morph), background-color .15s, box-shadow .15s; }
.cl-cell:not([data-cl-full]) { cursor: default; opacity: .62; }
.cl-cell img { display: block; width: 82%; height: 82%; pointer-events: none; filter: drop-shadow(0 4px 4px rgba(40, 30, 40, .22)); transition: transform var(--sh-morph); }
.cl-cell[aria-current] { background-color: var(--sh-lit); border-radius: 38%; opacity: 1; box-shadow: var(--sh-lit-shadow); transform: scale(1.06); z-index: 1; }
.cl-cell .cl-count { right: -2px; bottom: -2px; min-width: clamp(18px, var(--cl-cell, 76px) * .29, 26px); padding: 0 clamp(3px, var(--cl-cell, 76px) * .07, 7px); font-size: clamp(10.5px, var(--cl-cell, 76px) * .16, 15px); line-height: clamp(17px, var(--cl-cell, 76px) * .27, 24px); }
.cl-cell[aria-current] .cl-count { background: #e9e5e3; box-shadow: none; }
.cl-cell[aria-current] img { transform: scale(1.06) rotate(-4deg); }
.cl-cell:active { transform: scale(.94); }
.cl-cell[aria-pressed='true']::after { content: ''; position: absolute; top: 9%; left: 9%; width: 15%; height: 15%; border-radius: 50%; background: var(--sh-accent); box-shadow: 0 0 0 2.5px #fff; }
.cl-cell[data-carried] { border-radius: 38%; box-shadow: var(--sh-ring); animation: cl-carried 1.1s ease-in-out infinite; }
@keyframes cl-carried { 50% { transform: scale(.95) rotate(2deg); } }
.cl-swatches { display: flex; flex-wrap: wrap; gap: 8px; }
.cl-swatch { width: 40px; height: 40px; padding: 0; border: 3px solid rgba(255, 255, 255, .75); border-radius: 13px; cursor: pointer; transition: transform var(--sh-morph), border-radius var(--sh-morph); }
.cl-swatch:hover { transform: scale(1.08); }
.cl-swatch:active { transform: scale(.92); }
.cl-swatch[aria-pressed='true'] { border-color: #fff; border-radius: 20px; transform: scale(1.12); box-shadow: 0 0 0 3px var(--sh-accent); }

/* a talk: a sheet of its own over the island (a scene), the whole of a window at its foot, or a cell in a window */
.cl-dialogue-wrap { position: relative; }
.cl-dialogue { border-radius: 36px; min-height: 104px; padding: 30px 30px 20px; font-size: 18px; font-weight: 700; line-height: 1.45; }
.cl-dialogue::after { border-radius: 44px; inset: -8px; }
.cl-sheet .cl-dialogue { --lglass: 0; background: var(--sh-well); -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; border-radius: 24px; margin-top: 14px; min-height: 84px; padding: 24px 22px 16px; }
.cl-sheet .cl-dialogue::before, .cl-sheet .cl-dialogue::after { display: none; }
[data-align='bottom'] > .cl-sheet .cl-dialogue { margin: 0; padding: 4px 0 0; background: none; min-height: 82px; }
/* whose words they are, on a drop of light over the edge */
.cl-dialogue-speaker { position: absolute; left: 24px; top: -17px; display: flex; align-items: center; gap: 3px; max-width: calc(100% - 48px); padding: 7px 18px; border-radius: 999px; background: #fff; box-shadow: 0 4px 14px rgba(40, 32, 44, .18); color: var(--sh-ink); font-size: 16px; font-weight: 900; line-height: 1.2; white-space: nowrap; }
.cl-sheet .cl-dialogue-speaker { left: 14px; }
[data-align='bottom'] > .cl-sheet .cl-dialogue-speaker { left: -10px; top: -44px; }
.cl-dialogue-caret { display: inline-block; width: 3px; height: .95em; margin-left: 3px; border-radius: 2px; vertical-align: -.12em; background: var(--sh-accent); opacity: .55; }
/* the answers float to the right of the talk (out of flow, so it never jumps): drops of milk, the usual one filled with light */
.cl-choices { position: absolute; left: calc(100% + var(--sh-out)); bottom: 0; z-index: 20; display: flex; flex-direction: column; align-items: stretch; gap: 10px; min-width: 156px;
  max-width: clamp(156px, calc(50 * var(--ui-vw) - 370px), 300px); width: max-content; }
/* a whole sentence for an answer takes as many lines as it needs, within the screen */
.cl-choices .cl-btn { text-align: center; text-wrap: balance; overflow-wrap: anywhere; line-height: 1.25; border-radius: 24px; max-width: 100%; min-height: 46px; padding: 11px 20px; font-size: 16px; animation: cl-answer .3s var(--ui-spring) both; }
.cl-choices .cl-btn.secondary { background: color-mix(in srgb, #fff 74%, transparent); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); box-shadow: 0 4px 14px rgba(24, 28, 44, .18); }
.cl-choices .cl-btn.secondary:hover { background: #fff; }
.cl-choices .cl-btn:nth-child(2) { animation-delay: .04s; }
.cl-choices .cl-btn:nth-child(3) { animation-delay: .08s; }
.cl-choices .cl-btn:nth-child(n + 4) { animation-delay: .12s; }
@keyframes cl-answer { from { opacity: 0; transform: translateX(-14px) scale(.92); } }
@media (max-width: 1080px) {
  .cl-choices { left: 0; right: 0; bottom: calc(100% + var(--sh-out)); flex-direction: row; flex-wrap: wrap; justify-content: flex-end; width: auto; max-width: none; }
}

/* the keyboard on the screen, for a gamepad */
.cl-padkeys { position: absolute; z-index: 40; left: 0; right: 0; bottom: max(56px, env(safe-area-inset-bottom)); margin: 0 auto; width: max-content; max-width: 98vw; pointer-events: auto;
  display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 20px 24px; border-radius: 34px; animation: cl-rise .2s ease-out; }
.cl-padkeys-text { min-width: 300px; min-height: 46px; padding: 9px 18px; border-radius: 17px; background: #fff; font-size: 20px; font-weight: 800; text-align: center; white-space: pre; }
.cl-padkeys-text i { display: inline-block; width: 2px; height: 22px; margin-left: 3px; vertical-align: -4px; background: var(--sh-accent); }
.cl-padkeys-row { display: flex; gap: 7px; }
.cl-padkey { min-width: 46px; height: 46px; padding: 0 8px; border: 0; border-radius: 14px; background: var(--sh-well); color: var(--sh-ink); font: 800 18px var(--ui-font); cursor: pointer; transition: transform var(--sh-morph); }
.cl-padkey:active { transform: scale(.9); }
.cl-padkey.wide { min-width: 68px; }
.cl-padkey.space { min-width: 190px; }
.cl-padkey[aria-pressed='true'], .cl-padkey.done { background: var(--sh-lit); }
.cl-padkey.done { padding: 0 20px; }

/* what is chosen by the keyboard or a gamepad: a ring; rows and tiles are filled with light instead */
:is(.cl-btn, .cl-row, .cl-slotbox, .cl-swatch, .cl-padkey, .cl-modes button, .cl-sheet summary, .cl-sheet button:not(.cl-cells, .cl-tile, .cl-cell), .cl-ui input:not(.cl-input)):focus-visible { outline: none; box-shadow: var(--sh-ring); }
.cl-ui[data-device='gamepad'] [data-chosen] { outline: none; box-shadow: var(--sh-ring); scale: 1.04; scroll-margin: 24px; }
.cl-ui[data-device='gamepad'] :is(.cl-row, .cl-input, input[type='range'])[data-chosen] { scale: 1.01; }
.cl-ui[data-device='gamepad'] :is(.cl-cells, .cl-tile, .cl-cell)[data-chosen] { scale: 1; }
.cl-ui[data-device='gamepad'] .cl-cells[data-chosen] { box-shadow: none; }
.cl-ui[data-device='gamepad'] :is(.cl-tile, .cl-cell:not([data-carried]))[data-chosen] { box-shadow: var(--sh-lit-shadow); }

/* fingers: every target at least ~44 px */
.cl-ui[data-touch] .cl-btn { min-height: 46px; padding: 12px 24px; font-size: 16px; }
.cl-ui[data-touch] .cl-btn.cl-pick { padding: 11px 18px; }
.cl-ui[data-touch] .cl-row { min-height: 50px; }
.cl-ui[data-touch] .cl-swatch { width: 46px; height: 46px; }
.cl-ui[data-touch] .cl-input { min-height: 48px; }
@media (max-width: 560px) {
  .cl-line { flex-wrap: wrap; }
  .cl-line > :first-child { flex-basis: 100% !important; }
  .cl-line > .cl-btn { flex: 1 1 auto; padding-left: 12px; padding-right: 12px; }
  .cl-grid { --cl-cell: 66px; }
  .cl-slotbox { width: 66px; height: 66px; }
  .cl-slotbox img { width: 52px; height: 52px; }
  .cl-dialogue { font-size: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-btn, .cl-choices .cl-btn, .cl-empty .cl-ic, .cl-cell[data-carried] { animation: none; }
  .cl-btn, [data-drop='moves']::before, .cl-slotbox, .cl-slotbox img, .cl-cell, .cl-cell img { transition-duration: .01ms; }
}
`
