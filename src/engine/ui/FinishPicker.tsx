import { locale } from '../i18n/i18n'
import { finishBackground, qualities, type Finish } from '../items/finish'
import { UI_PATTERNS, type OwnPattern } from './patterns'
const labels = { ru: ['Обычное', 'Сияние', 'Перелив', 'Узор'], en: ['Normal', 'Whimsical', 'Mythical', 'Patterned'] }
const motifs = {
  ru: ['Горошек', 'Звёзды', 'Сердца', 'Цветы', 'Волны', 'Клетка', 'Посыпка', 'Листья'],
  en: ['Dots', 'Stars', 'Hearts', 'Flowers', 'Waves', 'Checks', 'Sprinkles', 'Leaves'],
}
export function FinishPicker({
  value,
  colors,
  own = [],
  onChange,
}: {
  value: Finish
  colors: readonly string[]
  /** Patterns the player drew (the home computer keeps them), offered after the ready-made ones. */
  own?: ReadonlyArray<{ id: OwnPattern; name: string }>
  onChange: (f: Finish) => void
}) {
  const row = { display: 'flex', flexWrap: 'wrap' as const, gap: '5px' }
  const sample = (f: Finish, name: string, selected: boolean) => (
    <button
      key={name}
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={selected}
      style={{
        background: finishBackground(f),
        width: '34px',
        height: '34px',
        borderRadius: '10px',
        border: selected ? '3px solid var(--ui-text)' : '1px solid #0002',
        cursor: 'pointer',
      }}
      onClick={() => onChange(f)}
    />
  )
  return (
    <div style={{ display: 'grid', gap: '8px' }}>
      <div style={row}>
        {qualities.map((quality, i) => (
          <button
            key={quality}
            type="button"
            class={'cl-btn' + (value.quality === quality ? '' : ' secondary')}
            aria-pressed={value.quality === quality}
            onClick={() =>
              onChange(
                quality === 'patterned'
                  ? { quality, color: value.color, pattern: value.quality === 'patterned' ? value.pattern : UI_PATTERNS[0] }
                  : { quality, color: value.color },
              )
            }
          >
            {labels[locale.value][i]}
          </button>
        ))}
      </div>
      <div style={row}>{colors.map((color) => sample({ ...value, color }, color, color === value.color))}</div>
      {value.quality === 'patterned' && (
        <div style={row}>
          {UI_PATTERNS.map((pattern, i) => sample({ ...value, pattern }, motifs[locale.value][i]!, pattern === value.pattern))}
          {own.map((p) => sample({ ...value, pattern: p.id }, p.name, p.id === value.pattern))}
        </div>
      )}
    </div>
  )
}
