/**
 * The pockets on a sheet of glass: large cells — the pockets, under them the quick bar — and the chosen thing beside
 * them, with what can be done with it. What plugins show of one's means (`items:pocket-info`: the wallet) stands by the title.
 *
 * A thing is dragged onto another cell to move it (onto the same thing — to top the stack up, onto another — to swap)
 * or off the sheet, to the ground; a click takes it into the hands or puts it away; a double click does what it is for
 * (eats it). Without a pointer it is picked first (X, a right click) and then put: on a cell, half of it, or on the ground.
 */
import { registerStrings, t, tn, ui, useEffect, useMemo, useRef, useState, type Signal } from '@sdk'
import { pageStyle } from '@shared/pageStyle'
import { BOX, type PocketsProps } from './pockets'

registerStrings('ru', {
  'items.free.one': 'Свободна {n} ячейка.',
  'items.free.few': 'Свободны {n} ячейки.',
  'items.free.other': 'Свободно {n} ячеек.',
})
registerStrings('en', {
  'items.free.one': '{n} free cell.',
  'items.free.other': '{n} free cells.',
  'Под рукой': 'At hand',
  'В руки': 'Take in hand',
  Убрать: 'Put away',
  Переложить: 'Move',
  'Положить сюда': 'Put here',
  'Взять половину': 'Take half',
  'Взять всё': 'Take all',
  'На землю': 'On the ground',
  Разделить: 'Split',
  'Навести порядок': 'Tidy up',
  'Пустая ячейка': 'Empty cell',
  'Всего с собой: {n}': 'With you in all: {n}',
  'Некуда отложить: карманы полны': 'There is nowhere to put it: your pockets are full',
})

/** A thing picked to be put elsewhere: its slot, and whether only half of it. */
export interface Carried {
  slot: number
  half?: boolean
}

const halfOf = (count: number) => Math.floor(count / 2)

export function Pockets({
  api,
  service,
  owner,
  columns,
  columnsLow,
  look,
  carried,
}: PocketsProps & { columns: number; columnsLow: number; look: number; carried: Signal<Carried | null> }) {
  useStyle()
  service.version.value
  const a = owner()
  const inv = a?.inventory
  const bar = inv?.hotbar ?? 0
  const [chosen, setChosen] = useState(() => {
    const first = inv ? inv.slots.findIndex((s, i) => s && i >= bar) : 0
    return inv?.equipped ?? (first < 0 ? bar : first)
  })
  const cellsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    cellsRef.current?.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true })
    return () => void (carried.value = null)
  }, [])
  const cell = ui.useSlotDrag({
    onMove: (from, to) => a && from.box === BOX && to.box === BOX && service.move(a, from.index, to.index) && setChosen(to.index),
    onOut: (from) => a && from.box === BOX && service.drop(a, from.index),
  })
  const stack = inv?.slots[chosen] ?? null
  const carry = carried.value && inv?.slots[carried.value.slot] ? carried.value : null
  const load = carry && inv ? inv.slots[carry.slot]! : null
  /** Shown large: what is carried, else what is chosen. */
  const shown = load ?? stack
  const picture = useMemo(() => (shown ? api.ui.itemIcon(shown.id, look) : ''), [shown?.id])
  const items = api.registry('items')
  const nameOf = (id: string) => t(items.get(id)?.name ?? id)

  /** What is carried is put on this cell. */
  const put = (i: number) => {
    if (!a || !carry || !load) return
    if (carry.half) service.split(a, carry.slot, halfOf(load.count), i)
    else service.move(a, carry.slot, i)
    carried.value = null
  }
  const press = (i: number) => {
    if (carry) put(i)
    else if (a && inv?.slots[i]) service.equip(a, inv.equipped === i ? null : i)
  }
  const second = (i: number) => {
    if (carry) put(i)
    else if (inv?.slots[i]) carried.value = { slot: i }
  }
  const drop = (i: number, count?: number) => {
    if (a && service.drop(a, i, count)) carried.value = null
  }
  /** What the thing is for (to be eaten): the first of `items:actions` that fits it. */
  const own = (id: string | undefined) =>
    a && id
      ? api
          .registry('items:actions')
          .all()
          .find((x) => x.when(a, id))
      : undefined
  const action = own(stack?.id)
  const use = (i: number) => {
    const id = inv?.slots[i]?.id
    if (a && id) own(id)?.run(a, id)
  }

  ui.useActions(
    carry && load
      ? [
          { button: 'back', label: t('Отмена') },
          { button: 'go', label: t('Положить сюда') },
          { button: 'y', label: t('На землю'), key: 'KeyG', run: () => drop(carry.slot, carry.half ? halfOf(load.count) : undefined) },
          load.count > 1 && {
            button: 'x',
            label: t(carry.half ? 'Взять всё' : 'Взять половину'),
            key: 'KeyF',
            run: () => (carried.value = { slot: carry.slot, half: !carry.half }),
          },
        ]
      : stack
        ? [
            { button: 'go', label: t(inv?.equipped === chosen ? 'Убрать' : 'В руки') },
            action && { button: 'y', label: action.label(), key: 'KeyE', run: () => use(chosen) },
            { button: 'x', label: t('Переложить'), key: 'KeyF', run: () => second(chosen) },
          ]
        : [],
  )
  if (!a || !inv) return null

  const cells = (from: number, to: number) =>
    inv.slots.slice(from, to).map((s, n) => {
      const i = from + n
      return (
        <ui.Cell
          key={i}
          icon={s ? api.ui.itemIcon(s.id) : undefined}
          finish={s?.finish}
          count={carry?.half && carry.slot === i && s ? halfOf(s.count) : s?.count}
          title={s ? nameOf(s.id) : undefined}
          chosen={i === chosen}
          held={inv.equipped === i}
          carried={carry?.slot === i}
          drag={cell(BOX, i, !!s)}
          onChoose={() => setChosen(i)}
          onClick={() => press(i)}
          onSecond={() => second(i)}
          onDouble={() => use(i)}
        />
      )
    })
  const free = inv.slots.slice(bar).filter((s) => !s).length
  const all = shown ? service.count(a, shown.id) : 0
  const about = shown && items.get(shown.id)?.description
  const rows = (across: number) => Math.ceil((inv.slots.length - bar) / across) + Math.ceil(bar / across)
  const split = () => {
    if (stack && !service.split(a, chosen, halfOf(stack.count))) api.ui.toast(t('Некуда отложить: карманы полны'))
  }
  return (
    <div
      class="cl-bag"
      style={{ '--cl-across': columns, '--cl-down': rows(columns), '--cl-across-low': columnsLow, '--cl-down-low': rows(columnsLow) }}
      data-cl-droparea
    >
      <div class="cl-bag-head">
        <ui.Heading>{t('Карманы')}</ui.Heading>
        {api
          .registry('items:pocket-info')
          .all()
          .map((x) => (
            <x.component key={x.id} />
          ))}
        <ui.Button secondary onClick={() => service.sort(a)}>
          {t('Навести порядок')}
        </ui.Button>
      </div>
      <ui.Columns>
        <ui.Frame grow={1.22}>
          <div class="cl-bag-cells" ref={cellsRef}>
            <div class="cl-bag-grid">{cells(bar, inv.slots.length)}</div>
            {bar > 0 && <h3>{t('Под рукой')}</h3>}
            {bar > 0 && <div class="cl-bag-grid">{cells(0, bar)}</div>}
          </div>
        </ui.Frame>
        <ui.Frame sunk>
          {shown ? (
            <ui.Look picture={<ui.AsyncIcon src={picture} size={look} />} name={nameOf(shown.id)} text={about && t(about)}>
              {all > shown.count && <p>{t('Всего с собой: {n}', { n: all })}</p>}
              {stack && !load && (
                <div class="cl-bag-does">
                  {stack.count > 1 && (
                    <ui.Button secondary onClick={split}>
                      {t('Разделить')}
                    </ui.Button>
                  )}
                  <ui.Button secondary onClick={() => drop(chosen)}>
                    {t('На землю')}
                  </ui.Button>
                </div>
              )}
            </ui.Look>
          ) : (
            <ui.Look picture={<ui.Icon name="bag" size={120} />} name={t('Пустая ячейка')} text={tn('items.free', free)} />
          )}
        </ui.Frame>
      </ui.Columns>
    </div>
  )
}

const useStyle = pageStyle(`
.cl-bag { --cl-columns: var(--cl-across); --cl-rows: var(--cl-down); flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 14px; }
.cl-bag-head { flex: none; display: flex; align-items: center; gap: 10px; padding-right: 8px; }
.cl-bag-head .cl-heading { flex: 1; padding: 4px 14px; }
/* the cells are as large as the frame lets all of them be */
.cl-frame-in:has(> .cl-bag-cells) { overflow: visible; container-type: size; }
.cl-bag-cells { --cl-gap: 10px; --cl-cell: clamp(40px, min((100cqw * var(--ui-cq) - 20px - (var(--cl-columns) - 1) * var(--cl-gap)) / var(--cl-columns), (100cqh * var(--ui-cq) - var(--cl-word, 58px) - (var(--cl-rows) - 1) * var(--cl-gap)) / var(--cl-rows)), 124px);
  margin: auto; padding: 10px; }
.cl-bag-grid { display: grid; grid-template-columns: repeat(var(--cl-columns), var(--cl-cell)); gap: var(--cl-gap); justify-content: center; }
.cl-bag-cells h3, .cl-bag-cells h3:first-child { margin: 12px 4px 6px; line-height: 20px; }
.cl-bag-does { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 14px; }
/* a phone, or a tablet upright: the thing with its words beside it, large; upright it lies over its cells, which are under the thumbs */
@media (max-width: 1100px) and (max-aspect-ratio: 11/10), (max-height: 540px) and (min-aspect-ratio: 11/10), (max-width: 760px) and (min-aspect-ratio: 11/10) {
  .cl-bag .cl-look:has(> .cl-look-thing) { position: relative; display: flex; justify-content: center; align-items: flex-start; gap: 2px; padding: 10px 12px 10px 44%; text-align: left; }
  .cl-bag .cl-look > .cl-look-thing.cl-look-thing { position: absolute; inset: 10px auto 10px 10px; align-self: stretch; width: 40%; height: auto; }
  .cl-bag .cl-look:has(> .cl-look-thing) > h2 { font-size: 22px; }
  .cl-bag .cl-look:has(> .cl-look-thing) p { font-size: 14px; }
  .cl-bag-does { justify-content: flex-start; }
}
@media (max-width: 1100px) and (max-aspect-ratio: 11/10) {
  .cl-bag .cl-columns { flex-direction: column; gap: 14px; }
  .cl-bag .cl-frame { flex: none !important; }
  .cl-bag .cl-frame:has(.cl-look) { order: -1; flex: 1 !important; }
  .cl-frame-in:has(> .cl-bag-cells) { container-type: inline-size; height: auto; }
  .cl-bag-cells { --cl-gap: 6px; --cl-cell: min((100cqw * var(--ui-cq) - 8px - (var(--cl-columns) - 1) * var(--cl-gap)) / var(--cl-columns), 9.2 * var(--ui-vh)); padding: 4px; }
  .cl-bag-head .cl-heading { padding: 4px 10px; }
}
/* (a low upright phone: the cells take most of it) */
@media (max-width: 560px) and (max-height: 700px) and (min-height: 541px) {
  .cl-bag { gap: 8px; }
  .cl-bag .cl-columns { gap: 10px; }
  .cl-bag .cl-look:has(> .cl-look-thing) { justify-content: safe center; padding: 6px 8px 6px 38%; }
  .cl-bag .cl-look > .cl-look-thing.cl-look-thing { width: 33%; }
  .cl-bag .cl-look:has(> .cl-look-thing) > h2 { font-size: 18px; }
  .cl-bag .cl-look:has(> .cl-look-thing) p { font-size: 13px; line-height: 1.25; }
  .cl-bag-does { flex-wrap: nowrap; gap: 5px; margin-top: 4px; }
  .cl-ui[data-touch] .cl-bag-does .cl-btn { min-height: 40px; padding: 6px 8px; font-size: 12.5px; white-space: nowrap; }
}
@media (max-width: 560px) { .cl-ui[data-touch] .cl-bag-head > .cl-btn { padding: 9px 14px; font-size: 14.5px; white-space: nowrap; } }
@media (max-width: 560px) { .cl-bag-head > .cl-gpill { display: none; } }
@media (max-height: 540px) and (min-aspect-ratio: 11/10), (max-width: 760px) and (min-aspect-ratio: 11/10) {
  .cl-bag .cl-columns { flex-direction: row; }
  .cl-bag .cl-frame:has(.cl-look) { order: 0; flex: 1 1 0; }
  .cl-bag { gap: 6px; }
  .cl-bag .cl-frame:has(.cl-bag-cells) { flex-grow: 1.5 !important; }
  .cl-bag-head .cl-heading { font-size: 20px; padding: 0 12px; }
  .cl-bag-head .cl-btn { min-height: 0; padding: 7px 16px; font-size: 14px; }
  .cl-bag-cells { --cl-gap: 6px; --cl-word: 26px; padding: 4px 10px; }
  .cl-bag-cells h3, .cl-bag-cells h3:first-child { margin: 2px 4px; font-size: 12px; line-height: 14px; }
  .cl-bag .cl-look:has(> .cl-look-thing) > h2 { font-size: 19px; }
  .cl-bag .cl-look:has(> .cl-look-thing) p { font-size: 13px; line-height: 1.3; }
  .cl-bag-does { margin-top: 8px; gap: 6px; }
}
@media (max-height: 540px) and (max-width: 760px) {
  .cl-bag .cl-frame:has(.cl-bag-cells) { flex-grow: 1.8 !important; }
  .cl-bag-cells { --cl-gap: 3px; padding-inline: 4px; }
  .cl-ui[data-touch] .cl-bag-does .cl-btn { padding-inline: 12px; }
}
@media (max-height: 540px) { .cl-bag { --cl-columns: var(--cl-across-low); --cl-rows: var(--cl-down-low); } }
`)
