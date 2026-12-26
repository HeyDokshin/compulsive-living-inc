/** The workbench window: craft known recipes (pick a color for decor), or repaint a piece. */
import { have, plan, t, tally, ui, useState, type ComponentChildren, type Entity, type PluginApi, type Services, type Signal } from '@sdk'
import type { Crafting, CraftingConfig, RecipeDef } from './index'
import { repaint } from './repaint'
import './strings'

type ChoiceRow = ReturnType<DecorPieces['choices']>[number]
type DecorPieces = Services['decor:pieces']

interface Props {
  embedded?: boolean
  store?: (id: string, count: number) => void
  api: PluginApi
  cfg: CraftingConfig
  recipes: () => RecipeDef[]
  /** Just learned and not made yet: the bench opens on it. */
  fresh: Signal<string | null>
  book: Crafting
  resultName: (r: RecipeDef) => string
}

export function Bench({ embedded, store, api, cfg, recipes, fresh, book, resultName }: Props) {
  const inv = api.services.get('items:inventory')
  inv.version.value // re-render on pocket changes
  const decor = api.services.get('decor:pieces')
  const items = api.registry('items')
  const [tab, setTab] = useState<'craft' | 'paint'>('craft')
  const [selected, setSelected] = useState<string | null>(fresh.peek())
  const [variant, setVariant] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const actor = api.entities.player()
  if (!actor) return null
  const pocket = tally(inv.of(actor)?.slots ?? [])
  const hasTag = (id: string, tag: string) => items.isTagged(id, tag)

  const known = recipes().filter((r) => book.knows(r.id))
  const r = known.find((x) => x.id === selected) ?? known[0]
  const piece = r?.piece ? decor.get(r.piece) : undefined
  const v = piece?.variants.find((x) => x.id === variant) ?? piece?.variants[0]
  const resultItem = (rec: RecipeDef, vid?: string) =>
    rec.piece ? decor.itemId(rec.piece, vid ?? decor.get(rec.piece)?.variants[0]?.id ?? '') : (rec.item ?? '')

  const craft = (rec: RecipeDef) => {
    const take = plan(rec.ingredients, pocket, hasTag)
    if (!take) return
    for (const [id, n] of take) inv.remove(actor, id, n)
    const out = resultItem(rec, v?.id)
    if (store) {
      const left = inv.add(actor, out, rec.count, { quiet: true, fresh: true })
      if (left) store(out, left)
    } else inv.give(actor, out, rec.count, { quiet: true, fresh: true }) // the note below says what was made
    api.audio.play('crafting:hammer')
    api.events.emit('crafting:crafted', { actor, recipe: rec.id, item: out, count: rec.count })
    api.deeds.did('craft', { actor, id: out, of: 'items', facts: { recipe: rec.id } })
    setNote(`${t('Готово')}: ${t(items.get(out)?.name ?? out)}${rec.count > 1 ? ` ×${rec.count}` : ''}!`)
  }

  const tabs = embedded ? null : (
    <ui.Tabs>
      <ui.Button tab secondary={tab !== 'craft'} onClick={() => setTab('craft')}>
        🔨 {t('Мастерить')}
      </ui.Button>
      {api.ui.hasWindow('workshops:studio') && (
        <ui.Button secondary onClick={() => api.ui.open('workshops:studio')}>
          {t('Мастерские')}
        </ui.Button>
      )}
      <ui.Button tab secondary={tab !== 'paint'} onClick={() => setTab('paint')}>
        🎨 {t('Перекрасить')} ({inv.count(actor, cfg.paint)})
      </ui.Button>
    </ui.Tabs>
  )

  if (tab === 'paint') return <Paint api={api} cfg={cfg} actor={actor} tabs={tabs} />

  const choices = piece && <Choices rows={decor.choices(piece.id, v?.id ?? '')} onPick={setVariant} />
  const take = r ? plan(r.ingredients, pocket, hasTag) : null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: 'min(580px, 88vw)', maxWidth: '100%' }}>
      {tabs}
      <ui.Grid columns={8}>
        {known.map((rec) => (
          <ui.ItemSlot
            key={rec.id}
            icon={api.ui.itemIcon(resultItem(rec))}
            title={t(resultName(rec))}
            selected={rec.id === r?.id}
            onClick={() => (setSelected(rec.id), setVariant(null), setNote(''))}
          />
        ))}
      </ui.Grid>
      {r && (
        <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
          <ui.ItemSlot icon={api.ui.itemIcon(resultItem(r, v?.id))} count={r.count} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ fontWeight: 800, fontSize: '16px' }}>
              {t(resultName(r))}
              {r.count > 1 ? ` ×${r.count}` : ''}
            </div>
            {piece && !piece.parts && piece.variants.length > 1 && choices}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {r.ingredients.map((ing, i) => {
                const n = have(ing, pocket, hasTag)
                const label = ing.item ? t(items.get(ing.item)?.name ?? ing.item) : t(tagName(ing.tag ?? ''))
                return (
                  <span
                    key={i}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '13px',
                      color: n >= ing.count ? 'var(--ui-text)' : 'var(--ui-bad)',
                    }}
                  >
                    {ing.item && <ui.AsyncIcon src={api.ui.itemIcon(ing.item)} size={24} />}
                    {label} {Math.min(n, ing.count)}/{ing.count}
                  </span>
                )
              })}
            </div>
          </div>
          <ui.Button disabled={!take} onClick={() => craft(r)}>
            {t('Смастерить')}
          </ui.Button>
        </div>
      )}
      {piece?.parts && choices}
      <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)', minHeight: '16px' }}>
        {note || (!embedded && t('Известно рецептов: {n} из {total}. Новые — на открытках в магазине.', { n: known.length, total: recipes().length }))}
      </div>
    </div>
  )
}

function Paint({ api, cfg, actor, tabs }: { api: PluginApi; cfg: CraftingConfig; actor: Entity; tabs: ComponentChildren }) {
  const inv = api.services.get('items:inventory')
  const decor = api.services.get('decor:pieces')
  const items = api.registry('items')
  const [note, setNote] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const paints = inv.count(actor, cfg.paint)
  const ids = (inv.of(actor)?.slots ?? []).flatMap((s, index) => (s && (decor.of(s.id)?.piece.variants.length ?? 0) > 1 ? [{ ...s, index }] : []))
  const change = (from: string, to: string, index: number) => {
    const finish = inv.of(actor)?.slots[index]?.finish
    const at = actor.transform
    const result = repaint(
      {
        count: (id) => inv.count(actor, id),
        remove: (id, n) => (id === from ? (inv.take(actor, index, n)?.count ?? 0) : inv.remove(actor, id, n)),
        add: (id, n) => {
          const left = inv.add(actor, id, n, { quiet: true, finish })
          if (!left || !at) return left
          inv.spawnDrop(id, left, at.x, at.y, at.z, finish) // full pockets: beside the player
          return 0
        },
      },
      cfg.paint,
      from,
      to,
    )
    if (result === 'full') setNote(t('cr.noRoom'))
    if (result !== 'done') return
    if (open === from) setOpen(to)
    api.audio.play('crafting:hammer')
    setNote(`${t('Перекрашено')}: ${t(items.get(to)?.name ?? to)}`)
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: 'min(580px, 88vw)', maxWidth: '100%' }}>
      {tabs}
      {ids.length ? (
        ids.map(({ id, index, count, finish }) => {
          const d = decor.of(id)!
          const pick = (variant: string) => change(id, decor.itemId(d.piece.id, variant, d.pattern?.id), index)
          const rows = decor.choices(d.piece.id, d.variant.id)
          const parts = !!d.piece.parts
          return (
            <div key={index} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <ui.ItemSlot
                  icon={api.ui.itemIcon(id)}
                  finish={finish}
                  count={count}
                  title={t(items.get(id)?.name ?? id)}
                  selected={id === open}
                  onClick={parts ? () => setOpen(id === open ? null : id) : undefined}
                />
                <span style={{ flex: 1, fontWeight: 700 }}>{t(items.get(id)?.name ?? id)}</span>
                {!parts &&
                  rows[0]?.options.map((o) => <Swatch key={o.variant} color={o.color} title={t(o.name)} active={o.active} onClick={() => pick(o.variant)} />)}
              </div>
              {parts && id === open && <Choices rows={rows} onPick={pick} />}
            </div>
          )
        })
      ) : (
        <div style={{ fontSize: '13px', color: 'var(--ui-text-soft)' }}>{t('В карманах нет поделок, которые можно перекрасить.')}</div>
      )}
      <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
        {ids.some(({ id }) => decor.of(id)?.piece.parts) && <div>{t('cr.pick')}</div>}
        {note || (paints ? t('Одна краска — одна перекраска. Краски: {n}.', { n: paints }) : t('Нужна краска: её делают на верстаке из двух цветов.'))}
      </div>
    </div>
  )
}

/** A row of swatches for each thing one can choose, with what is chosen now. */
function Choices({ rows, onPick }: { rows: ChoiceRow[]; onPick: (variant: string) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {rows.map((row) => (
        <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
            {row.label && `${t(row.label)}: `}
            {t(row.options.find((o) => o.active)?.name ?? '')}
          </span>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {row.options.map((o) => (
              <Swatch key={o.variant} color={o.color} title={t(o.name)} active={o.active} onClick={() => onPick(o.variant)} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Swatch(props: { color: string; title: string; active: boolean; onClick: () => void }) {
  return (
    <button
      title={props.title}
      aria-label={props.title}
      aria-pressed={props.active}
      onClick={props.onClick}
      style={{
        width: '26px',
        height: '26px',
        borderRadius: '50%',
        border: props.active ? '3px solid var(--ui-accent)' : '2px solid var(--ui-line)',
        background: props.color,
        cursor: 'pointer',
        padding: 0,
      }}
    />
  )
}

const TAG_NAMES: Record<string, string> = { '#garden:flowers': 'Любые цветы', '#core:fruits': 'Любые фрукты', '#core:materials': 'Материалы' }
function tagName(tag: string): string {
  return TAG_NAMES[tag] ?? tag
}
