/** The home computer's window: a grid to draw on, how it will look on a thing, and the patterns kept. */
import { decodePattern, dyePalette, encodePattern, finishBackground, PATTERN_GRID, t, ui, useState } from '@sdk'
import type { Desk } from './index'
import { blank, NAME_LENGTH, paint } from './logic'

const column = { display: 'flex', flexDirection: 'column', gap: '8px' } as const
const row = { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } as const
const soft = { fontSize: '12px', color: 'var(--ui-text-soft)' } as const
const CELL = 20

export function Editor({ desk }: { desk: Desk }) {
  const [cells, setCells] = useState<readonly boolean[]>(blank)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [color, setColor] = useState(dyePalette[0]!)
  /** What a drag paints: set by the cell it began on (null: no drag). */
  const [brush, setBrush] = useState<boolean | null>(null)
  const list = desk.saved.value
  const some = cells.some(Boolean)

  return (
    <div
      style={{ ...column, gap: '12px', width: 'min(560px, 92vw)', maxHeight: 'calc(74 * var(--ui-vh))', overflowY: 'auto' }}
      onPointerUp={() => setBrush(null)}
      onPointerLeave={() => setBrush(null)}
    >
      <div style={soft}>{t('pt.hint')}</div>
      <div style={{ ...row, alignItems: 'flex-start', gap: '14px' }}>
        <div
          role="grid"
          aria-label={t('pt.title')}
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${PATTERN_GRID}, ${CELL}px)`,
            gap: '1px',
            padding: '4px',
            borderRadius: '10px',
            background: 'var(--ui-line)',
            touchAction: 'none',
          }}
        >
          {cells.map((on, i) => (
            <button
              key={i}
              type="button"
              role="gridcell"
              aria-label={t('pt.cell', { x: (i % PATTERN_GRID) + 1, y: Math.floor(i / PATTERN_GRID) + 1 })}
              aria-pressed={on}
              data-cell={i}
              style={{
                width: `${CELL}px`,
                height: `${CELL}px`,
                padding: 0,
                border: 0,
                borderRadius: '3px',
                cursor: 'pointer',
                background: on ? 'var(--ui-text)' : '#fff8ea',
              }}
              onPointerDown={(e) => {
                ;(e.currentTarget as Element).releasePointerCapture?.(e.pointerId)
                setBrush(!on)
                setCells(paint(cells, i, !on))
                setNote('')
              }}
              onPointerEnter={() => brush !== null && setCells((now) => paint(now, i, brush))}
              onClick={(e) => e.detail === 0 && setCells(paint(cells, i, !on))}
            />
          ))}
        </div>
        <div style={{ ...column, flex: 1, minWidth: '160px' }}>
          <div style={soft}>{t('pt.preview')}</div>
          <div
            data-preview
            style={{ height: '72px', borderRadius: '12px', background: finishBackground({ quality: 'patterned', color, pattern: encodePattern(cells) }) }}
          />
          <div style={{ ...row, gap: '5px' }}>
            {dyePalette.map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                aria-label={c}
                aria-pressed={c === color}
                style={{
                  width: '22px',
                  height: '22px',
                  borderRadius: '7px',
                  cursor: 'pointer',
                  background: c,
                  border: c === color ? '3px solid var(--ui-text)' : '1px solid #0002',
                }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
          <input
            class="cl-input"
            type="text"
            value={name}
            maxLength={NAME_LENGTH}
            placeholder={t('pt.name')}
            aria-label={t('pt.name')}
            onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <div style={row}>
            <ui.Button disabled={!some} onClick={() => setNote(t(`pt.${desk.keep(cells, name)}`))}>
              {t('pt.save')}
            </ui.Button>
            <ui.Button secondary onClick={() => (setCells(blank()), setNote(''))}>
              {t('pt.clear')}
            </ui.Button>
            <ui.Button secondary onClick={() => setCells(cells.map((on) => !on))}>
              {t('pt.invert')}
            </ui.Button>
          </div>
          {note && <div style={{ fontSize: '13px' }}>{note}</div>}
        </div>
      </div>
      <div style={column}>
        <div style={{ fontWeight: 800 }}>{t('pt.mine', { n: list.length, max: desk.max })}</div>
        {!list.length && <div style={soft}>{t('pt.none')}</div>}
        <div style={row}>
          {list.map((p) => (
            <div key={p.id} data-pattern={p.id} style={{ ...column, gap: '4px', alignItems: 'center' }}>
              <button
                type="button"
                title={p.name}
                aria-label={p.name}
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  border: '1px solid #0002',
                  background: finishBackground({ quality: 'patterned', color, pattern: p.id }),
                }}
                onClick={() => (setCells(decodePattern(p.id) ?? blank()), setName(p.name), setNote(''))}
              />
              <span style={{ ...soft, maxWidth: '72px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
              <ui.Button secondary onClick={() => desk.drop(p.id)}>
                {t('pt.delete')}
              </ui.Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
