/** What the player can show: drops of glass in a ring round their character. */
import { t, ui } from '@sdk'
import type { EmoteDef } from './index'

const CSS = `
.cl-wheel { --r: min(190px, calc(50 * var(--ui-vw) - 58px), calc(50 * var(--ui-vh) - 58px)); position: relative; width: calc(var(--r) * 2); height: calc(var(--r) * 2); pointer-events: none; }
.cl-wheel-drop { position: absolute; left: 50%; top: 50%; width: 100px; height: 100px; margin: -50px; padding: 0; border: 0; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  color: var(--lg-ink); font: 900 14px/1.1 var(--ui-font); cursor: pointer; pointer-events: auto; transform: translate(calc(var(--x) * var(--r)), calc(var(--y) * var(--r))); animation: cl-wheel-in .34s var(--ui-spring) both; transition: scale .2s var(--ui-spring); }
.cl-wheel-drop:is(:hover, :focus-visible, [data-chosen]) { scale: 1.12; background: #fff !important; box-shadow: var(--sh-lit-shadow); outline: none; }
.cl-wheel-drop:active { scale: .94; }
@keyframes cl-wheel-in { from { transform: translate(0, 0) scale(.3); opacity: 0; } }
@media (max-width: 560px), (max-height: 540px) { .cl-wheel-drop { width: 86px; height: 86px; margin: -43px; font-size: 13px; } }
@media (max-width: 560px) { .cl-wheel { --r: calc(50 * var(--ui-vw) - 66px); } }
@media (max-height: 540px) { .cl-wheel { --r: calc(50 * var(--ui-vh) - 78px); translate: 0 -22px; } .cl-wheel-drop { width: 78px; height: 78px; margin: -39px; } .cl-wheel-drop .cl-ic { width: 34px; height: 34px; } }
@media (prefers-reduced-motion: reduce) { .cl-wheel-drop { animation: none; transition: none; } }
`

function Drop({ emote, turn, onPick }: { emote: EmoteDef; turn: number; onPick: () => void }) {
  const glass = ui.useGlass()
  return (
    <button
      type="button"
      class="cl-wheel-drop cl-lg"
      ref={glass}
      style={{ '--x': Math.sin(turn).toFixed(3), '--y': (-Math.cos(turn)).toFixed(3), position: 'absolute' }}
      onClick={onPick}
    >
      <ui.AnyIcon value={emote.glyph} size={44} />
      {t(emote.name)}
    </button>
  )
}

export function Wheel({ emotes, onPick }: { emotes: readonly EmoteDef[]; onPick: (e: EmoteDef) => void }) {
  const mine = emotes.filter((e) => e.wheel !== undefined).sort((a, b) => a.wheel! - b.wheel!)
  return (
    <div class="cl-wheel">
      <style>{CSS}</style>
      {mine.map((e, i) => (
        <Drop key={e.id} emote={e} turn={(i / mine.length) * Math.PI * 2} onPick={() => onPick(e)} />
      ))}
    </div>
  )
}
