/** The look of the calendar: days in a grid of thin lines, what goes on in them on coloured chips. */
export const CALENDAR_CSS = `
.cl-cal-head { display: flex; align-items: center; gap: 14px; }
.cl-cal-leaf { flex: none; width: 50px; border-radius: 13px; overflow: hidden; background: #fff; text-align: center; box-shadow: var(--sh-lit-shadow); }
.cl-cal-leaf b { display: block; padding: 3px 0 2px; background: #f03a3e; color: #fff; font: 900 11px/1.1 var(--ui-font); letter-spacing: .06em; text-transform: uppercase; }
.cl-cal-leaf i { display: block; padding: 2px 0 4px; font: 900 22px/1.1 var(--ui-font); letter-spacing: 0; }
.cl-cal-title, .cl-cal h3 { display: block; }
.cl-cal-title::first-letter, .cl-cal h3::first-letter, .cl-cal-date span::first-letter { text-transform: uppercase; }

.cl-cal { flex: 1; min-height: 0; display: flex; gap: 22px; }
.cl-cal-grid { flex: 2.1 1 0; min-width: 0; display: flex; flex-direction: column; }
.cl-cal-week-names { flex: none; display: grid; grid-template-columns: repeat(7, 1fr); padding-bottom: 5px; text-align: center; font: 800 14px/1.2 var(--ui-font); color: var(--sh-soft); }
.cl-cal-weeks { flex: 1; min-height: 0; display: flex; flex-direction: column; border-radius: 26px; box-shadow: 0 0 0 1.5px var(--sh-line); background: var(--sh-well); }
.cl-cal-week { position: relative; flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-template-rows: minmax(0, 1fr); }
.cl-cal-week + .cl-cal-week { border-top: 1.5px solid rgba(255, 255, 255, .55); }
.cl-cal-day { grid-row: 1; position: relative; display: flex; align-items: flex-start; justify-content: space-between; min-width: 0; padding: 4px 6px; border: 0; border-radius: 0; background: none; color: inherit; font: inherit; cursor: pointer; outline: none; transition: border-radius var(--sh-morph), background .14s ease-out; }
.cl-cal-day:nth-child(n + 2)::after { content: ''; position: absolute; inset: 0 auto 0 -1px; width: 1.5px; background: rgba(255, 255, 255, .55); }
.cl-cal-day b { display: grid; place-items: center; min-width: 25px; height: 25px; border-radius: 13px; font: 800 15px/1 var(--ui-font); font-variant-numeric: tabular-nums; }
.cl-cal-day b[data-today] { background: #f03a3e; color: #fff; }
.cl-cal-day[data-away] > * { opacity: .4; }
.cl-cal-day:hover { background: rgba(255, 255, 255, .3); }
.cl-cal-day[data-on], .cl-ui[data-device] .cl-cal-day[data-on] { z-index: 1; margin: -3px; padding: 7px 9px; border-radius: 20px; background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); scale: 1; }
.cl-cal-day[data-on]::after, .cl-cal-day[data-on] + .cl-cal-day::after { opacity: 0; }

.cl-cal-chip, .cl-cal-more { grid-row: 1; align-self: start; z-index: 2; min-width: 0; height: 20px; margin: calc(31px + var(--cal-line) * 23px) 5px 0; pointer-events: none; }
.cl-cal-chip { display: flex; align-items: center; gap: 4px; padding: 0 7px 0 4px; border-radius: 8px; background: color-mix(in srgb, var(--cal-tone) 15%, #fff); color: color-mix(in srgb, var(--cal-tone) 58%, #1d1712); font: 800 12.5px/1 var(--ui-font); box-shadow: 0 1px 3px rgba(40, 32, 44, .12); }
.cl-cal-chip > :first-child { flex: none; }
.cl-cal-chip em { min-width: 0; overflow: hidden; font-style: normal; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
.cl-cal-chip[data-long] { background: color-mix(in srgb, var(--cal-tone) 34%, #fff); color: color-mix(in srgb, var(--cal-tone) 45%, #1d1712); }
.cl-cal-chip[data-before] { margin-left: 0; border-top-left-radius: 0; border-bottom-left-radius: 0; }
.cl-cal-chip[data-after] { margin-right: 0; border-top-right-radius: 0; border-bottom-right-radius: 0; }
.cl-cal-more { padding-left: 7px; font: 800 12px/20px var(--ui-font); color: var(--sh-soft); white-space: nowrap; overflow: hidden; }

.cl-cal-side { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; animation: cl-cal-side-in .3s cubic-bezier(.2, 1.25, .4, 1); }
@keyframes cl-cal-side-in { from { opacity: 0; transform: translateX(18px); } }
.cl-cal-date { flex: none; display: flex; align-items: center; gap: 12px; padding: 14px 18px 4px; }
.cl-cal-date b { font: 900 44px/1 var(--ui-font); letter-spacing: -.02em; }
.cl-cal-date span { flex: 1; min-width: 0; font: 800 18px/1.2 var(--ui-font); }
.cl-cal-date small { display: block; font: 700 13px/1.3 var(--ui-font); color: var(--sh-soft); }
.cl-cal-side .cl-cells { height: auto; min-height: 58px; }
.cl-cal-side .cl-cells-name { padding-block: 9px; }
.cl-cal-side .cl-cells-name > span:first-child { -webkit-line-clamp: 6 !important; }

/* no room for words in a day: a line of colour for each thing, and the day's list under the month (beside it on a phone lying on its side) */
.cl-cal[data-small] { gap: 14px; }
.cl-cal[data-small] .cl-cal-grid { flex: 1.15 1 0; }
.cl-cal[data-small] .cl-cal-weeks { border-radius: 20px; }
.cl-cal[data-small] .cl-cal-week-names { font-size: 12px; padding-bottom: 3px; }
.cl-cal[data-small] .cl-cal-day { padding: 1px 3px; }
.cl-cal[data-small] .cl-cal-day[data-on] { padding: 4px 6px; border-radius: 15px; }
.cl-cal[data-small] .cl-cal-day b { min-width: 21px; height: 21px; font-size: 13px; }
.cl-cal[data-small] .cl-cal-chip { height: 5px; margin-top: calc(24px + var(--cal-line) * 7px); padding: 0; border-radius: 3px; background: var(--cal-tone); }
.cl-cal[data-small] .cl-cal-chip > * { display: none; }
.cl-cal[data-small] .cl-cal-side { animation: none; }
.cl-cal[data-small] .cl-cal-date { padding: 8px 14px 0; }
.cl-cal[data-small] .cl-cal-date b { font-size: 30px; }
.cl-cal[data-small] .cl-cal-date span { font-size: 16px; }
@media (max-width: 560px), (max-width: 760px) and (min-height: 541px) {
  .cl-cal { flex-direction: column; }
  .cl-cal-leaf { width: 42px; }
  .cl-cal-leaf i { font-size: 19px; }
}
@media (max-height: 540px) {
  .cl-cal-leaf { width: 34px; border-radius: 10px; }
  .cl-cal-leaf b { font-size: 8px; padding: 2px 0 1px; }
  .cl-cal-leaf i { font-size: 15px; padding: 1px 0 2px; }
  .cl-cal-title { font-size: 21px; }
}
@media (prefers-reduced-motion: reduce) { .cl-cal-side { animation: none; } }
`
