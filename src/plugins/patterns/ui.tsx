/** The home computer's window: a sheet of cells to draw on with its tools, how it will look, and the patterns kept. */
import { decodePattern, dyePalette, encodePattern, finishBackground, type OwnPattern, PATTERN_GRID, t, ui, useRef, useState } from '@sdk'
import type { Desk } from './index'
import { blank, fill, NAME_LENGTH, same, stroke, type Mirror } from './logic'

const TOOLS = ['brush', 'eraser', 'bucket'] as const
type Tool = (typeof TOOLS)[number]

export function Editor({ desk }: { desk: Desk }) {
  const [cells, setCells] = useState<readonly boolean[]>(blank)
  /** Drawings before this one, and those one went back from. */
  const [past, setPast] = useState<ReadonlyArray<readonly boolean[]>>([])
  const [later, setLater] = useState<ReadonlyArray<readonly boolean[]>>([])
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [color, setColor] = useState(dyePalette[0]!)
  const [tool, setTool] = useState<Tool>('brush')
  const [mirror, setMirror] = useState<Mirror>({ across: false, down: false })
  /** What a drag paints: set by the cell it began on (null: no drag). */
  const drag = useRef<boolean | null>(null)
  const list = desk.saved.value
  const some = cells.some(Boolean)
  const pattern = encodePattern(cells)
  const kept = list.find((p) => p.id === pattern)
  const look = (id: OwnPattern) => finishBackground({ quality: 'patterned', color, pattern: id })

  /** A new drawing, with a way back to this one. */
  const change = (next: readonly boolean[]) => {
    setNote('')
    if (same(next, cells)) return
    setPast([...past.slice(1 - desk.steps), cells])
    setLater([])
    setCells(next)
  }
  const undo = () => {
    const last = past.at(-1)
    if (!last) return
    setPast(past.slice(0, -1))
    setLater([...later, cells])
    setCells(last)
  }
  const redo = () => {
    const next = later.at(-1)
    if (!next) return
    setLater(later.slice(0, -1))
    setPast([...past, cells])
    setCells(next)
  }
  /** The first press on a cell: what it does, and what a drag from here goes on doing. */
  const press = (i: number): boolean | null => {
    const on = tool === 'eraser' ? false : !cells[i]
    if (tool === 'bucket') {
      change(fill(cells, i, on))
      return null
    }
    change(stroke(cells, i, on, mirror))
    return on
  }
  const save = () => setNote(t(`pt.${desk.keep(cells, name)}`))
  const end = () => void (drag.current = null)
  ui.useActions([
    some && { button: 'x', label: t('pt.save'), key: 'KeyF', run: save },
    past.length > 0 && { button: 'y', label: t('pt.undo'), key: 'KeyR', run: undo },
  ])
  const icon = (id: 'turnLeft' | 'turnRight' | 'mirrorX' | 'mirrorY', label: string, run: () => void, state: { on?: boolean; off?: boolean }) => (
    <button type="button" class="cl-tool" title={label} aria-label={label} aria-pressed={state.on} disabled={state.off} onClick={run}>
      <ui.Icon name={id} size={26} />
    </button>
  )

  return (
    <>
      <ui.Head title={t('pt.title')}>
        <ui.Modes label={t('pt.tools')} items={TOOLS.map((id) => ({ id, label: t(`pt.${id}`) }))} value={tool} onPick={(id) => setTool(id as Tool)} />
        <span class="cl-pens">
          {icon('mirrorX', t('pt.across'), () => setMirror({ ...mirror, across: !mirror.across }), { on: mirror.across })}
          {icon('mirrorY', t('pt.down'), () => setMirror({ ...mirror, down: !mirror.down }), { on: mirror.down })}
          {icon('turnLeft', t('pt.undo'), undo, { off: !past.length })}
          {icon('turnRight', t('pt.redo'), redo, { off: !later.length })}
        </span>
      </ui.Head>
      <ui.Columns>
        <ui.Frame grow={1.35}>
          <div class="cl-drawing" onPointerUp={end} onPointerLeave={end} onPointerCancel={end}>
            <div role="grid" aria-label={t('pt.title')} style={{ background: color, gridTemplateColumns: `repeat(${PATTERN_GRID}, 1fr)` }}>
              {cells.map((on, i) => (
                <button
                  key={i}
                  type="button"
                  role="gridcell"
                  aria-label={t('pt.cell', { x: (i % PATTERN_GRID) + 1, y: Math.floor(i / PATTERN_GRID) + 1 })}
                  aria-pressed={on}
                  onPointerDown={(e) => {
                    ;(e.currentTarget as Element).releasePointerCapture?.(e.pointerId)
                    drag.current = press(i)
                  }}
                  onPointerEnter={() => {
                    const on = drag.current
                    if (on !== null) setCells((now) => stroke(now, i, on, mirror))
                  }}
                  onClick={(e) => e.detail === 0 && press(i)}
                />
              ))}
            </div>
          </div>
        </ui.Frame>
        <ui.Frame sunk>
          <ui.Scroll>
            <div class="cl-desk">
              <div class="cl-cloth" data-preview role="img" aria-label={t('pt.preview')} style={{ background: look(pattern) }} />
              <ui.Swatches>
                {dyePalette.map((c) => (
                  <ui.Swatch key={c} paint={c} name={c} chosen={c === color} onPick={() => setColor(c)} />
                ))}
              </ui.Swatches>
              {list.length > 0 && (
                <ui.Swatches label={t('pt.mine', { n: list.length, max: desk.max })}>
                  {list.map((p) => (
                    <ui.Swatch
                      key={p.id}
                      paint={look(p.id)}
                      name={p.name}
                      chosen={p === kept}
                      onPick={() => {
                        change(decodePattern(p.id) ?? blank())
                        setName(p.name)
                      }}
                    />
                  ))}
                </ui.Swatches>
              )}
              <input
                class="cl-input"
                type="text"
                value={name}
                maxLength={NAME_LENGTH}
                placeholder={t('pt.name')}
                aria-label={t('pt.name')}
                onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter' && some) save()
                }}
              />
              <span class="cl-purse">
                <ui.Button disabled={!some} onClick={save}>
                  {t('pt.save')}
                </ui.Button>
                {kept && (
                  <ui.Button danger onClick={() => (desk.drop(kept.id), setNote(''))}>
                    {t('pt.delete')}
                  </ui.Button>
                )}
                <ui.Button secondary onClick={() => change(cells.map((on) => !on))}>
                  {t('pt.invert')}
                </ui.Button>
                <ui.Button secondary disabled={!some} onClick={() => change(blank())}>
                  {t('pt.clear')}
                </ui.Button>
              </span>
              {note && <p class="cl-aside">{note}</p>}
              <p class="cl-aside">{t('pt.hint')}</p>
            </div>
          </ui.Scroll>
        </ui.Frame>
      </ui.Columns>
    </>
  )
}
