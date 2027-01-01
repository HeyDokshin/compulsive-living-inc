/** A leaf with its rib, upright, its middle at 0 0. */
const LEAF =
  '<path d="M0 11C-9 5-8-6 0-13 8-6 9 5 0 11Z" fill="#33432b"/><path d="M0 14V-6M0 5-4 1M0 1 4-3" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".6"/>'
/** Leaves blown about, five to a tile. */
export const LEAVES = `url("data:image/svg+xml,${encodeURIComponent(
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

/**
 * Styles of the windows of glass (Sheet.tsx, kit.tsx). Everything in them is one of three: the sheet, a cell sunk in it
 * (`--sh-well`), a cell filled with light (`--sh-lit`: what is chosen, and the step forward). One colour besides: `--sh-accent`.
 */
export const SHEET_CSS = /* css */ `
:root {
  --sh-ink: #241d17;
  --sh-soft: #55493f;
  --sh-well: rgba(52, 44, 46, .13);
  --sh-lit: #fff;
  --sh-lit-shadow: 0 4px 14px rgba(40, 32, 44, .14);
  --sh-line: rgba(255, 255, 255, .85);
  --sh-accent: #7a50dd;
  --sh-ring: 0 0 0 2px #fff, 0 0 0 5px var(--sh-accent);
  --sh-morph: .26s cubic-bezier(.3, 1.5, .5, 1);
}
.cl-ui[data-sheet] .cl-slot:not(.cl-slot-screen) { opacity: 0; visibility: hidden; pointer-events: none; }
/* (a small sheet at the side that asks for it, api.ui.peek: what one has stays in sight beside it) */
@media (min-width: 761px) and (min-height: 541px) { .cl-ui[data-sheet][data-peek] .cl-slot-hud\\.topRight { opacity: 1; visibility: visible; } }
/* the thick glass of a window: drawn by the renderer; without it, a film over a blurred backdrop. The leaves in it, the thin line round it */
.cl-sheet, .cl-dialogue, .cl-padkeys { position: relative; isolation: isolate; color: var(--sh-ink); --ui-accent: var(--sh-accent);
  background: var(--lg-pane-film); -webkit-backdrop-filter: blur(var(--lg-pane-frost)) saturate(1.3); backdrop-filter: blur(var(--lg-pane-frost)) saturate(1.3); box-shadow: 0 20px 50px rgba(24, 28, 44, .22); }
.cl-ui[data-lglass] :is(.cl-sheet, .cl-dialogue)[data-glass] { background: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
.cl-sheet::before, .cl-dialogue::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: ${LEAVES}; pointer-events: none; }
/* (the line under all that stands on the panel: a speaker's name goes over its edge) */
.cl-sheet::after, .cl-dialogue::after { content: ''; position: absolute; inset: -9px; z-index: -1; border-radius: 55px; border: 1.5px solid var(--sh-line); opacity: .75; pointer-events: none; }
/* the island stays as it is; only the foot of the picture is a little darker, for the words there */
.cl-backdrop.sheet::before { content: ''; position: absolute; inset: auto 0 0; height: 82px; background: linear-gradient(0deg, rgba(20, 24, 34, .58), rgba(20, 24, 34, .34) 55%, rgba(20, 24, 34, 0)); pointer-events: none; }
/* the black bars of a talk's picture (plugins/cutscene) step aside for a page of a window */
.cl-ui:has(.cl-sheet-stand:not([data-align])) { --cl-bars: 0px; }
.cl-ui:has(.cl-sheet-stand:not([data-align])) .cl-bars > * { height: 0 !important; }
.cl-sheet-stand { position: absolute; inset: max(26px, calc(var(--cl-bars, 0px) + 20px)) 28px 14px; display: flex; flex-direction: column; align-items: center; gap: 24px; animation: cl-sheet-in .38s cubic-bezier(.2, 1.25, .4, 1); pointer-events: none; }
.cl-sheet-stand > * { pointer-events: auto; }
@keyframes cl-sheet-in { from { opacity: 0; transform: translateY(22px) scale(.975); } }
.cl-sheet { flex: 1; min-height: 0; width: 100%; max-width: 1320px; border-radius: 46px; display: flex; gap: 26px; padding: 18px; font-weight: 800; }
[data-size='narrow'] > .cl-sheet { max-width: 600px; }
.cl-sheet:has(> :is(.cl-heading, .cl-top)) { flex-direction: column; gap: 10px; }
.cl-heading { flex: none; margin: 0; padding: 8px 14px 0; font: 900 28px/1.15 var(--ui-font); letter-spacing: -.01em; }
/* parts one under another in a sheet laid out by its component (a talk over a list) */
.cl-column { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; }
.cl-sheet .cl-column > .cl-frame { flex: 1 1 0; }
.cl-top { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 18px; padding-right: 10px; }
.cl-top > .cl-heading { flex: 1; padding-block: 4px; }
.cl-top .cl-coins { font: 900 20px/1 var(--ui-font); }
.cl-columns { flex: 1; min-height: 0; display: flex; gap: 26px; }

/* as much as its content needs, in the middle, under its title; what can be done stays at the foot of the screen, where the picture is dark for it */
[data-size='card'] > .cl-sheet { flex: 0 1 auto; margin: auto 0; width: max-content; min-width: min(340px, 100%); max-width: min(100%, 780px); border-radius: 40px; gap: 2px; padding: 0; }
[data-size='card'] > .cl-sheet::after { border-radius: 49px; }
[data-size='card'][data-wide] > .cl-sheet { max-width: min(100%, 1100px); }
[data-size='card'] .cl-heading { padding: 24px 32px 6px; }
.cl-sheet-body { min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 8px 32px 32px; border-radius: 0 0 40px 40px; font-weight: 700; font-size: 15px; line-height: 1.4; }
.cl-sheet-body > * { max-width: 100%; }
/* beside the island (the atelier), at its foot (a talk) */
[data-align='left'] { align-items: flex-start; }
[data-align='right'] { align-items: flex-end; }
[data-align='bottom'] > .cl-sheet { margin-bottom: 0; }
[data-align='left'] > .cl-acts, [data-align='right'] > .cl-acts { align-self: auto; padding: 0 8px; }
/* what scrolls fades at the edge it goes on past, and has no bar */
@property --cl-fade-t { syntax: '<length>'; inherits: false; initial-value: 0px; }
@property --cl-fade-b { syntax: '<length>'; inherits: false; initial-value: 0px; }
@keyframes cl-fade-top { from { --cl-fade-t: 0px; } to { --cl-fade-t: 26px; } }
@keyframes cl-fade-bottom { from { --cl-fade-b: 26px; } to { --cl-fade-b: 0px; } }
.cl-fades, .cl-sheet [style*='overflow-y: auto'], .cl-sheet [style*='overflow: auto'] { scrollbar-width: none; overscroll-behavior: contain;
  -webkit-mask: linear-gradient(180deg, transparent, #000 var(--cl-fade-t), #000 calc(100% - var(--cl-fade-b)), transparent);
  mask: linear-gradient(180deg, transparent, #000 var(--cl-fade-t), #000 calc(100% - var(--cl-fade-b)), transparent);
  animation: cl-fade-top linear both, cl-fade-bottom linear both; animation-timeline: scroll(self), scroll(self); animation-range: 0px 34px, calc(100% - 34px) 100%; }
:is(.cl-fades, .cl-sheet [style*='overflow-y: auto'], .cl-sheet [style*='overflow: auto'])::-webkit-scrollbar { display: none; }
/* (Safari never lets go of a page that is taken away with such an animation on it: a window on its way out has none) */
.cl-backdrop.leaving :is(.cl-fades, .cl-read, [style*='overflow-y: auto'], [style*='overflow: auto']) { animation: none; }
/* (room for the ring and the shadow of what is chosen at the edge of a window's own scrolled part) */
.cl-sheet-body [style*='overflow-y: auto'] { box-sizing: border-box; margin: -8px; padding: 8px; max-width: calc(100% + 16px); }
.cl-sheet-body:has(.cl-scroll) { display: flex; flex-direction: column; overflow: hidden; padding-bottom: 22px; }
.cl-sheet :has(> .cl-scroll) { display: flex; flex-direction: column; min-height: 0; }
.cl-scroll { flex: 0 1 auto; min-height: 0; overflow: auto; margin: 0 -8px; padding: 4px 8px 14px; display: flex; flex-direction: column; gap: 12px; }
.cl-scroll > * { flex: none; }
.cl-foot { flex: none; display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 10px; padding-top: 14px; }
/* a small screen has no height to keep a form's head and foot in sight: the whole of it scrolls */
@media (max-width: 760px), (max-height: 540px) {
  .cl-frame :has(> .cl-scroll) { overflow: auto; scrollbar-width: none; }
  .cl-frame :has(> .cl-scroll) > * { flex: none; }
  .cl-frame .cl-scroll { overflow: visible; }
}

.cl-frame { flex: 1 1 0; min-width: 0; min-height: 0; border: 1.5px solid var(--sh-line); border-radius: 32px; padding: 6px; }
.cl-frame-in { position: relative; height: 100%; border-radius: 25px; overflow: hidden; display: flex; flex-direction: column; }
.cl-frame[data-sunk] > .cl-frame-in { background: var(--sh-well); }
.cl-list { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 8px; padding: 10px; }
.cl-sheet h3 { margin: 10px 4px 0; font: 800 14px var(--ui-font); color: var(--sh-soft); }
.cl-sheet h3:first-child { margin-top: 2px; }

/* a row: cells side by side; the chosen one filled with light, and rounder */
.cl-cells { flex: none; display: flex; align-items: stretch; gap: 8px; width: 100%; height: 58px; padding: 0; border: 0; background: none; color: inherit; font: 800 17px/1.2 var(--ui-font); text-align: left; cursor: pointer; outline: none; }
.cl-cells > * { border-radius: 18px; background: var(--sh-well); transition: border-radius var(--sh-morph), background .14s ease-out, transform var(--sh-morph); }
.cl-list > .cl-cells { scroll-margin-block: 34px; }
.cl-cells-icon { flex: none; width: 58px; display: grid; place-items: center; font-size: 24px; }
.cl-cells-icon > * { transition: transform var(--sh-morph); }
.cl-cells-icon img { width: 44px; height: 44px; }
.cl-cells-name { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 0 14px 0 18px; }
.cl-cells-name > span:first-child:not(.cl-cells-top) { flex: 1; min-width: 0; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.cl-cells small { display: block; font-size: 13px; font-weight: 700; color: var(--sh-soft); }
.cl-cells-name > small { flex: none; }
/* (a grid, not a flex row: in one Safari counts its cells by their words alone, and the coin stood outside) */
.cl-cells-end { flex: none; display: grid; grid-auto-flow: column; grid-auto-columns: max-content; align-items: stretch; gap: 6px; padding: 6px; font-variant-numeric: tabular-nums; }
.cl-cells-end > :not(.cl-go) { display: grid; place-items: center end; border-radius: 13px; padding: 0 12px; background: var(--sh-well); transition: border-radius var(--sh-morph); }
.cl-cells-end > .cl-go { align-self: center; padding-left: 4px; }
.cl-cells-end > .coin { width: 46px; padding: 0; place-items: center; }
.cl-cells-end > .num { min-width: 104px; }
.cl-cells-end > .num[data-short] { color: #a3361b; }
.cl-cells[data-dim] > * { opacity: .5; }
.cl-cells[aria-current] > * { background: var(--sh-lit); border-radius: 29px; box-shadow: var(--sh-lit-shadow); }
.cl-cells[aria-current] .cl-cells-end > :not(.cl-go) { background: #ece8e6; border-radius: 23px; }
.cl-cells[aria-current] .cl-cells-icon > * { transform: scale(1.14) rotate(-5deg); }
.cl-cells[data-dim][aria-current] > * { opacity: 1; }
.cl-cells[data-dim][aria-current] > * > * { opacity: .62; }
.cl-cells:active > * { transform: scale(.975); }
/* …with how far along it is */
.cl-cells[data-tall] { height: auto; min-height: 78px; }
.cl-cells[data-tall] .cl-cells-icon { width: 78px; }
.cl-cells[data-tall] .cl-cells-icon img { width: 56px; height: 56px; }
.cl-cells[data-tall] .cl-cells-name { flex-direction: column; align-items: stretch; justify-content: center; gap: 6px; padding-block: 9px; }
.cl-cells[data-tall][aria-current] > .cl-cells-icon { border-radius: 39px; }
.cl-cells-top, .cl-cells-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 0; }
.cl-cells-top { flex: none; min-height: 24px; }
.cl-cells-foot { align-items: flex-start; }
:is(.cl-cells-top > :first-child, .cl-cells-foot small:first-child) { flex: 1; min-width: 0; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.cl-cells-foot small:last-child { flex: none; }

/* big pictures with their names */
.cl-tiles { flex: 1; min-height: 0; overflow: auto; display: grid; align-content: start; grid-auto-rows: max-content; gap: 10px; padding: 8px 10px 14px; }
.cl-tile { position: relative; min-width: 0; min-height: 118px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 14px 12px 12px; border: 0; border-radius: 22px; background: var(--sh-well); color: inherit; font: 800 16px/1.2 var(--ui-font); text-align: center; cursor: pointer; outline: none;
  transition: border-radius var(--sh-morph), background .14s ease-out, transform var(--sh-morph); }
.cl-tile-icon { flex: none; max-width: 100%; display: grid; grid-template-columns: minmax(0, 1fr); place-items: center; min-height: 52px; transition: transform var(--sh-morph); }
.cl-tile-icon img { max-width: 100%; object-fit: contain; }
.cl-tile-name { max-width: 100%; overflow-wrap: anywhere; }
.cl-tile small { font-size: 13px; font-weight: 700; color: var(--sh-soft); }
.cl-tile .cl-meter { align-self: stretch; margin: 2px 6px; }
.cl-tile-mark { position: absolute; left: 10px; top: 10px; }
.cl-tile .cl-go { position: absolute; right: 10px; top: 10px; }
.cl-tile[data-dim] { opacity: .5; }
.cl-tile[aria-current] { background: var(--sh-lit); border-radius: 32px; box-shadow: var(--sh-lit-shadow); transform: scale(1.03); z-index: 1; }
.cl-tile[data-dim][aria-current] { opacity: 1; }
.cl-tile[data-dim][aria-current] > * { opacity: .62; }
.cl-tile[aria-current] .cl-tile-icon { transform: scale(1.14) rotate(-4deg); }
.cl-tile:active { transform: scale(.96); }

/* a way in steps: a star for each, a line from one to the next (Steps.tsx) */
.cl-steps { flex: none; display: flex; margin: 0; padding: 10px 14px 18px; list-style: none; }
.cl-steps li { position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; }
.cl-steps li + li::before { content: ''; position: absolute; top: 22px; right: calc(50% + 27px); left: calc(-50% + 27px); height: 5px; border-radius: 3px; background: rgba(255, 255, 255, .75); }
.cl-steps li[data-state] + li[data-state]::before { background: var(--sh-accent); }
.cl-steps li > .cl-ic { box-sizing: border-box; width: 48px; height: 48px; padding: 9px; border-radius: 50%; background: var(--sh-well); }
.cl-steps li[data-state='done'] > .cl-ic { background: #fff; }
.cl-steps li[data-state='now'] > .cl-ic { box-shadow: 0 0 0 3px var(--sh-accent); background: #fff; }
.cl-steps b { max-width: 100%; padding: 0 3px; overflow-wrap: break-word; font: 900 15px/1.2 var(--ui-font); }
.cl-steps small { font: 700 13px/1.25 var(--ui-font); color: var(--sh-soft); }

/* how far a whole thing has come, and a line one should know (Progress.tsx) */
.cl-progress { flex: none; display: grid; grid-template-columns: 1fr auto; gap: 7px 14px; padding: 16px 20px 12px; }
.cl-progress b { font: 900 18px/1.2 var(--ui-font); font-variant-numeric: tabular-nums; }
.cl-progress :is(.cl-meter, small) { grid-column: 1 / -1; }
.cl-progress small { font: 700 14px/1.35 var(--ui-font); color: var(--sh-soft); }
.cl-aside { flex: none; display: flex; align-items: center; gap: 12px; margin: 0; padding: 12px 20px; font: 800 16px/1.35 var(--ui-font); }
.cl-aside > :first-child { flex: none; }

/* the chosen thing, large */
.cl-look { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; padding: 18px 26px 24px; }
.cl-look-thing { flex: 1; min-height: 0; width: 100%; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; }
.cl-look-thing > * { animation: cl-look-in .34s cubic-bezier(.2, 1.5, .4, 1); }
.cl-look-thing img { width: min(100%, 460px); height: auto; max-height: 100%; object-fit: contain; filter: drop-shadow(0 16px 14px rgba(40, 30, 40, .28)); }
/* an icon on a field of its colour, for what has no picture (Sign.tsx) */
.cl-sign { display: grid; place-items: center; width: var(--sign-size); max-width: 100%; aspect-ratio: 1; border-radius: 36%; background: color-mix(in srgb, var(--sign-tone) 20%, #fff); }
.cl-sign > .cl-ic { width: 64%; height: 64%; }
.cl-look .cl-sign { width: auto; height: min(100%, var(--sign-size)); box-shadow: var(--sh-lit-shadow); }
@keyframes cl-look-in { from { opacity: 0; transform: scale(.82) rotate(-7deg); } }
.cl-frame:has(> .cl-frame-in > .cl-look[data-beside]) { flex: none; }
.cl-look[data-beside] { display: grid; grid-template-columns: 150px 1fr; grid-auto-rows: max-content; align-content: center; justify-items: start; gap: 4px 20px; padding: 14px 20px; text-align: left; }
.cl-look[data-beside] .cl-look-thing { grid-row: 1 / span 5; align-self: center; height: 150px; }
.cl-look h2 { margin: 0; font: 900 26px/1.15 var(--ui-font); }
.cl-look p { margin: 4px 0 0; max-width: 40ch; font: 700 15px/1.45 var(--ui-font); color: var(--sh-soft); }

.cl-meter { flex: none; display: block; height: 8px; border-radius: 8px; background: rgba(255, 255, 255, .75); overflow: hidden; }
[aria-current] .cl-meter { background: #e9e5e3; }
.cl-meter i { display: block; height: 100%; border-radius: inherit; background: var(--sh-accent); transition: width .5s cubic-bezier(.2, 1.2, .4, 1); }

/* what can be done, under the sheet */
.cl-acts { flex: none; min-height: 44px; align-self: stretch; display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px 34px; padding: 0 26px; pointer-events: none; }
[data-size='full'] > .cl-acts { align-self: center; box-sizing: border-box; width: 100%; max-width: 1320px; justify-content: flex-start; }
.cl-act { display: flex; align-items: center; gap: 10px; border: 0; padding: 4px 0; background: none; color: #fff; font: 800 21px var(--ui-font); cursor: pointer; pointer-events: auto; text-shadow: 0 1px 3px rgba(16, 20, 32, .55), 0 0 14px rgba(16, 20, 32, .3); transition: transform var(--sh-morph); }
button.cl-act:hover { transform: translateY(-2px); }
button.cl-act:active { transform: scale(.94); }
.cl-act[data-hint] { display: none; cursor: default; }
.cl-ui[data-device='gamepad'] .cl-act[data-hint] { display: flex; }
.cl-act-arrow { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: rgba(255, 255, 255, .25); color: #fff; cursor: pointer; transition: transform var(--sh-morph); }
.cl-act-arrow:active { transform: scale(.88); }
.cl-ui[data-device='gamepad'] .cl-act-arrow { display: none; }
.cl-act b, .cl-go b { display: none; place-items: center; min-width: 30px; height: 30px; border-radius: 15px; font-size: 17px; font-weight: 900; line-height: 1; text-shadow: none; }
.cl-act b { box-shadow: 0 2px 6px rgba(16, 20, 32, .25); }
.cl-go { flex: none; display: flex; animation: cl-pop .22s var(--ui-spring); }
.cl-go b { min-width: 24px; height: 24px; font-size: 14px; }
.cl-ui[data-device='keyboard'] :is(.cl-act, .cl-go) b.key { display: grid; padding: 0 9px; border-radius: 10px; background: #fff; color: var(--sh-ink); font-size: 14px; }
.cl-ui[data-device='keyboard'] .cl-go b.key { padding: 0 6px; border-radius: 8px; background: #ece8e6; }
.cl-ui[data-device='gamepad'] :is(.cl-act, .cl-go) b.pad { display: grid; }
.cl-ui[data-device='touch'] button.cl-act { padding: 10px clamp(12px, 4vw, 20px); border-radius: 999px; background: rgba(20, 24, 34, .46); }
.cl-ui[data-device='touch'] .cl-act-arrow { width: 44px; height: 44px; background: rgba(20, 24, 34, .46); }
.cl-act[data-of='back'] b.pad { background: #2fb457; color: #fff; }
.cl-act[data-of='go'] b.pad, .cl-go b.pad { background: #f03a3e; color: #fff; }
.cl-act[data-of='y'] b.pad { background: #ffcb1f; color: #30260a; }
.cl-act[data-of='x'] b.pad { background: #12b5e6; color: #06303f; }
/* where there is little room, a picture for its words */
.cl-act > .cl-ic { display: none; }
@media (max-width: 560px) {
  .cl-ui[data-device='touch'] .cl-act > .cl-ic { display: block; }
  .cl-ui[data-device='touch'] .cl-acts { gap: 6px 10px; }
  .cl-ui[data-device='touch'] button.cl-act { padding: 10px 16px; }
  .cl-ui[data-device='touch'] button.cl-act:has(> .cl-ic) { gap: 0; padding: 0; width: 48px; height: 48px; justify-content: center; font-size: 0; background: rgba(255, 255, 255, .88); color: var(--sh-ink); }
}
/* what ends it all: the one white button among them */
.cl-act[data-of='start'] { padding: 10px 26px; border-radius: 999px; background: #fff; color: var(--sh-ink); font-weight: 900; text-shadow: none; box-shadow: 0 6px 20px rgba(16, 20, 32, .3); }
.cl-ui .cl-act[data-of='start'] b.key { background: #ece8e6; }
.cl-act[data-of='start'] b.pad { padding: 0 6px; background: var(--sh-ink); color: #fff; font-size: 15px; }
.cl-ui[data-device='touch'] button.cl-act[data-of='start'] { background: #fff; padding: 12px 26px; }
.cl-act:is([data-of='pad'], [data-of='tabs'], [data-of='rt']) b.pad { padding: 0 8px; background: rgba(255, 255, 255, .92); color: var(--sh-ink); font-size: 14px; }

@media (max-width: 560px), (max-width: 760px) and (min-height: 541px) {
  /* what is told over a page of a window goes to its title: below are the things a finger is at */
  .cl-ui:has(.cl-sheet-stand:not([data-align])) .cl-toasts { top: max(20px, env(safe-area-inset-top)); bottom: auto; flex-direction: column; }
  .cl-sheet-stand { inset: max(18px, env(safe-area-inset-top)) 14px max(8px, env(safe-area-inset-bottom)); gap: 14px; }
  .cl-sheet { flex-direction: column; gap: 14px; padding: 12px; border-radius: 34px; }
  .cl-sheet::after, .cl-dialogue::after { inset: -6px; border-radius: 40px; }
  .cl-top { padding-right: 14px; }
  .cl-top > .cl-tabs { order: 1; margin-inline: 4px; }
  .cl-columns { flex-direction: column; gap: 14px; }
  .cl-heading { padding: 6px 10px 0; font-size: 23px; }
  [data-size='card'] > .cl-sheet { width: 100%; border-radius: 30px; }
  [data-size='card'] > .cl-sheet::after { border-radius: 36px; }
  [data-size='card'] .cl-heading { padding: 18px 20px 4px; }
  .cl-sheet-body { padding: 6px 20px 20px; border-radius: 0 0 30px 30px; }
  .cl-sheet-body > * { width: auto !important; }
  .cl-acts { gap: 6px 10px; padding: 0 6px; min-height: max(44px, calc(var(--cl-bars, 0px) - 4px)); }
  [data-size='full'] > .cl-acts { justify-content: center; }
  .cl-act { font-size: 16px; }
  /* what is looked at lies along the top, its words beside it */
  .cl-frame:has(> .cl-frame-in > .cl-look) { flex: none !important; }
  .cl-frame:has(> .cl-frame-in > .cl-look:not([data-beside])) { order: -1; }
  .cl-look, .cl-look[data-beside] { display: grid; grid-template-columns: 112px 1fr; align-content: center; justify-items: start; gap: 2px 14px; padding: 12px 14px; text-align: left; }
  .cl-look-thing, .cl-look[data-beside] .cl-look-thing { grid-row: 1 / span 5; height: 112px; }
  .cl-look h2 { font-size: 18px; }
  .cl-look p { margin: 0; font-size: 13px; }
  .cl-list { padding: 8px; }
  .cl-cells { font-size: 15px; }
  .cl-cells[data-tall] .cl-cells-icon { width: 66px; }
  .cl-steps { padding: 6px 6px 12px; }
  .cl-steps b { font-size: 12.5px; }
  .cl-cells-name { padding: 0 12px; }
  .cl-cells-end > :not(.cl-go) { padding: 0 8px; }
  .cl-cells-end > .num { min-width: 54px; }
  .cl-cells-end > .coin { width: 34px; }
  .cl-tile { min-height: 104px; font-size: 14px; }
}
/* a phone on its side: little height, so everything is lower */
@media (max-height: 540px) and (min-width: 561px) {
  .cl-sheet-stand { inset: 14px max(20px, env(safe-area-inset-right)) max(6px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left)); gap: 12px; }
  .cl-sheet { padding: 12px 14px; }
  .cl-columns { gap: 14px; }
  .cl-heading { padding: 2px 10px 0; font-size: 22px; }
  /* (tabs say what it is: their row is the heading) */
  .cl-heading:has(+ .cl-sheet-body > :first-child > .cl-tabs:first-child) { display: none; }
  .cl-heading + .cl-sheet-body:has(> :first-child > .cl-tabs:first-child) { padding-top: 14px; }
  .cl-top { flex-wrap: nowrap; }
  .cl-top > .cl-heading { flex: 1 0 auto; font-size: 22px; }
  .cl-top > .cl-tabs { flex: 0 1 auto; min-width: 0; }
  .cl-look { padding: 10px 16px; }
  .cl-look h2 { font-size: 18px; }
  .cl-look p { margin-top: 2px; font-size: 13px; line-height: 1.3; }
  /* (with more under it, or at the top of a window, it lies: the picture beside its words) */
  .cl-look:is([data-beside], :not(:only-child)) { flex: none; display: grid; grid-template-columns: 72px 1fr; grid-auto-rows: max-content; justify-items: start; gap: 0 14px; padding: 8px 14px; text-align: left; }
  .cl-look:is([data-beside], :not(:only-child)) .cl-look-thing { grid-row: 1 / span 5; align-self: center; height: 72px; }
  .cl-steps { margin-top: auto; padding: 4px 6px 8px; }
  .cl-steps li > .cl-ic { width: 32px; height: 32px; padding: 6px; }
  .cl-steps li + li::before { top: 14px; right: calc(50% + 19px); left: calc(-50% + 19px); height: 4px; }
  .cl-steps b { font-size: 12px; }
  .cl-steps small { font-size: 11.5px; }
  .cl-progress { padding: 8px 16px 6px; }
  .cl-progress b { font-size: 15px; }
  .cl-progress small { display: none; }
  .cl-aside { padding: 6px 16px; font-size: 14px; }
  .cl-acts { min-height: 36px; }
  .cl-ui[data-device='touch'] .cl-acts { gap: 6px 12px; }
  .cl-act { font-size: 16px; }
  [data-size='card'] .cl-heading { padding-top: 14px; font-size: 22px; }
  [data-size='narrow']:is([data-align='left'], [data-align='right']) > .cl-sheet { max-width: 58%; }
}
/* a tall screen: a window beside the picture (the atelier) becomes a sheet at its bottom, the picture above it */
@media (max-aspect-ratio: 11/10) {
  :is([data-align='left'], [data-align='right']) { align-items: center; justify-content: flex-end; }
  :is([data-align='left'], [data-align='right']) > .cl-sheet { margin-bottom: 0; max-height: 52%; }
}
@media (prefers-reduced-motion: reduce) {
  .cl-sheet-stand, .cl-look-thing > *, .cl-go { animation: none; }
  .cl-sheet *, .cl-act, .cl-act-arrow { transition-duration: .01ms !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .cl-ui :is(.cl-sheet, .cl-dialogue), .cl-ui[data-lglass] :is(.cl-sheet, .cl-dialogue)[data-glass] { background: #e9e4e0; }
}
`
