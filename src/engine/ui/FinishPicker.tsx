import type { ComponentChildren } from 'preact'
import { locale } from '../i18n/i18n'
import { finishBackground, qualities, type Finish } from '../items/finish'
import { Modes } from './Modes'
import { Swatch } from './parts'
import { UI_PATTERNS, type OwnPattern } from './patterns'

const labels = { ru: ['Обычное', 'Сияние', 'Перелив', 'Узор'], en: ['Normal', 'Whimsical', 'Mythical', 'Patterned'] }
const motifs = {
  ru: ['Горошек', 'Звёзды', 'Сердца', 'Цветы', 'Волны', 'Клетка', 'Посыпка', 'Листья'],
  en: ['Dots', 'Stars', 'Hearts', 'Flowers', 'Waves', 'Checks', 'Sprinkles', 'Leaves'],
}

/** How a thing is finished: its look, its colour, its pattern. */
export function FinishPicker({
  value,
  colors,
  own = [],
  lead,
  only,
  none = false,
  onChange,
}: {
  value: Finish
  colors: readonly string[]
  /** Patterns the player drew (the home computer keeps them), offered after the ready-made ones. */
  own?: ReadonlyArray<{ id: OwnPattern; name: string }>
  /** What stands before the colours. */
  lead?: ComponentChildren
  /** It is always so (a patch is its pattern): nothing else is offered. */
  only?: 'patterned'
  /** Nothing of it is taken yet: `value` is what the first press begins with. */
  none?: boolean
  onChange: (f: Finish) => void
}) {
  const sample = (f: Finish, name: string, selected: boolean) => (
    <Swatch key={name} paint={finishBackground(f)} name={name} chosen={selected && !none} onPick={() => onChange(f)} />
  )
  const pick = (quality: string) =>
    onChange(
      quality === 'patterned'
        ? { quality, color: value.color, pattern: value.quality === 'patterned' ? value.pattern : UI_PATTERNS[0] }
        : { quality: quality as Exclude<Finish['quality'], 'patterned'>, color: value.color },
    )
  return (
    <div style={{ display: 'grid', gap: '12px' }}>
      {!only && <Modes items={qualities.map((id, i) => ({ id, label: labels[locale.value][i]! }))} value={value.quality} onPick={pick} />}
      <div class="cl-swatches">
        {lead}
        {colors.map((color) => sample({ ...value, color }, color, color === value.color))}
      </div>
      {value.quality === 'patterned' && (
        <div class="cl-swatches">
          {UI_PATTERNS.map((pattern, i) => sample({ ...value, pattern }, motifs[locale.value][i]!, pattern === value.pattern))}
          {own.map((p) => sample({ ...value, pattern: p.id }, p.name, p.id === value.pattern))}
        </div>
      )}
    </div>
  )
}
