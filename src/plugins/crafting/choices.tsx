/** What a piece is made of, as swatches: at the bench and when it is repainted. */
import { t, ui, type Services } from '@sdk'

type ChoiceRow = ReturnType<Services['decor:pieces']['choices']>[number]

/** The chosen thing's picture, px. */
export const LARGE = 512

/** A row of swatches for each thing one can choose, with what is chosen now. */
export function Choices({ rows, onPick }: { rows: ChoiceRow[]; onPick: (variant: string) => void }) {
  return (
    <>
      {rows.map((row) => (
        <ui.Swatches key={row.label} label={`${row.label ? `${t(row.label)}: ` : ''}${t(row.options.find((o) => o.active)?.name ?? '')}`}>
          {row.options.map((o) => (
            <ui.Swatch key={o.variant} paint={o.color} name={t(o.name)} chosen={o.active} onPick={() => onPick(o.variant)} />
          ))}
        </ui.Swatches>
      ))}
    </>
  )
}
