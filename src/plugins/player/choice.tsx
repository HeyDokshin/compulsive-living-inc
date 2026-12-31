/** Two things to do with one place: which? White answers over the things in the hand, the usual one first. */
import { ui, type InteractionButton } from '@sdk'

const CSS = `
.cl-which { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; margin-bottom: 118px; padding: 0 16px; }
.cl-which .cl-btn { min-height: 60px; padding: 14px 30px; border-radius: 30px; font-size: 20px; font-weight: 900; box-shadow: 0 8px 24px rgba(24, 28, 44, .26); animation: cl-answer .3s var(--ui-spring) both; }
.cl-which .cl-btn.secondary { background: color-mix(in srgb, #fff 82%, transparent); }
.cl-which .cl-btn:is(:hover, :focus-visible) { background: #fff; transform: scale(1.05); }
@media (prefers-reduced-motion: reduce) { .cl-which .cl-btn { animation: none; } }
`

export function Which({
  options,
  onPick,
}: {
  options: ReadonlyArray<{ button: InteractionButton; label: string }>
  onPick: (button: InteractionButton) => void
}) {
  return (
    <div class="cl-which">
      <style>{CSS}</style>
      {options.map((o, i) => (
        <ui.Button key={o.button} secondary={i > 0} onClick={() => onPick(o.button)}>
          {o.label}
        </ui.Button>
      ))}
    </div>
  )
}
