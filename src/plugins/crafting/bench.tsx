/** The workbench window: things to make with the chosen one large beside them (its colours, what it takes, how many), or a piece to repaint. */
import { have, plan, t, tally, ui, useMemo, useState, type PluginApi, type Services, type Signal } from '@sdk'
import { readyFirst, timesOver } from '@shared/making'
import type { Crafting, CraftingConfig, RecipeDef } from './index'
import { Paint } from './paint'
import './strings'

type DecorPieces = Services['decor:pieces']
type ChoiceRow = ReturnType<DecorPieces['choices']>[number]

/** The picture of a tile and of the chosen thing, px. */
const TILE = 160
export const LARGE = 512

interface Props {
  /** In a workshop's window: its recipes alone, under its own heading. */
  embedded?: boolean
  /** Takes what doesn't fit the pockets. */
  store?: (id: string, count: number) => void
  api: PluginApi
  cfg: CraftingConfig
  recipes: () => RecipeDef[]
  /** Just learned and not made yet: the bench opens on it. */
  fresh: Signal<string | null>
  book: Crafting
  resultName: (r: RecipeDef) => string
}

export function Bench(props: Props) {
  const { api, cfg, embedded } = props
  const [tab, setTab] = useState<'craft' | 'paint'>('craft')
  api.services.get('items:inventory').version.value // re-render on pocket changes
  const actor = api.entities.player()
  if (!actor) return null
  if (embedded) return <Craft {...props} />
  return (
    <>
      <ui.Head title={t('Верстак')}>
        <ui.Tabs>
          <ui.Button tab secondary={tab !== 'craft'} onClick={() => setTab('craft')}>
            {t('Мастерить')}
          </ui.Button>
          <ui.Button tab secondary={tab !== 'paint'} onClick={() => setTab('paint')}>
            {t('Перекрасить')}
          </ui.Button>
        </ui.Tabs>
        {api.ui.hasWindow('workshops:studio') && (
          <ui.Button secondary onClick={() => api.ui.open('workshops:studio')}>
            {t('Мастерские')}
          </ui.Button>
        )}
      </ui.Head>
      {tab === 'craft' ? <Craft {...props} /> : <Paint api={api} cfg={cfg} actor={actor} />}
    </>
  )
}

function Craft({ embedded, store, api, cfg, recipes, fresh, book, resultName }: Props) {
  const inv = api.services.get('items:inventory')
  const decor = api.services.get('decor:pieces')
  const items = api.registry('items')
  const actor = api.entities.player()
  const pocket = tally((actor && inv.of(actor)?.slots) ?? [])
  const hasTag = (id: string, tag: string) => items.isTagged(id, tag)
  const times = (r: RecipeDef) => timesOver(r.ingredients, pocket, hasTag, cfg.most)
  // what can be made now first — as it was when one came: nothing jumps about while one works
  const learned = recipes().filter((r) => book.knows(r.id))
  const known = useMemo(() => readyFirst(learned, (r) => !!plan(r.ingredients, pocket, hasTag)), [learned.length])
  const [selected, setSelected] = useState(fresh.peek())
  const [variant, setVariant] = useState<string | null>(null)
  const [wanted, setWanted] = useState(1)
  const r = known.find((x) => x.id === selected) ?? known[0]
  const piece = r?.piece ? decor.get(r.piece) : undefined
  const v = piece?.variants.find((x) => x.id === variant) ?? piece?.variants[0]
  const resultItem = (rec: RecipeDef, vid?: string) =>
    rec.piece ? decor.itemId(rec.piece, vid ?? decor.get(rec.piece)?.variants[0]?.id ?? '') : (rec.item ?? '')
  const most = r ? times(r) : 0
  const count = Math.max(1, Math.min(wanted, most))

  const make = () => {
    if (!r || !actor) return
    const out = resultItem(r, v?.id)
    let made = 0
    for (; made < count; made++) {
      const take = plan(r.ingredients, tally(inv.of(actor)?.slots ?? []), hasTag)
      if (!take) break
      for (const [id, n] of take) inv.remove(actor, id, n)
      if (store) {
        const left = inv.add(actor, out, r.count, { quiet: true, fresh: true })
        if (left) store(out, left)
      } else inv.give(actor, out, r.count, { quiet: true, fresh: true }) // the words below say what was made
      api.events.emit('crafting:crafted', { actor, recipe: r.id, item: out, count: r.count })
      api.deeds.did('craft', { actor, id: out, of: 'items', facts: { recipe: r.id } })
    }
    if (!made) return
    setWanted(1)
    api.audio.play('crafting:hammer')
    const name = t(items.get(out)?.name ?? out)
    void api.ui.itemIcon(out).then((icon) => api.ui.toast(`${t('Готово')}: ${name}${made * r.count > 1 ? ` ×${made * r.count}` : ''}`, { icon }))
  }
  ui.useActions([
    most > 0 && { button: 'go', label: t('Смастерить') },
    most > 1 && {
      button: 'pad',
      label: t('cr.howMany'),
      turn: (dir) => {
        if (dir === 'up' || dir === 'down') return false
        setWanted(Math.max(1, Math.min(most, count + (dir === 'left' ? -1 : 1))))
      },
    },
  ])
  if (!r) return <ui.Empty icon="scroll">{t('cr.none')}</ui.Empty>
  const out = resultItem(r, v?.id)
  const about = items.get(out)?.description
  return (
    <>
      <ui.Columns>
        <ui.Frame grow={1.45}>
          <ui.Tiles label={t('Мастерить')} width={138}>
            {known.map((rec) => (
              <ui.Tile
                key={rec.id}
                icon={<ui.AsyncIcon src={api.ui.itemIcon(resultItem(rec), TILE)} size={76} />}
                name={t(resultName(rec))}
                mark={rec.count > 1 && <ui.Badge>×{rec.count}</ui.Badge>}
                dim={!plan(rec.ingredients, pocket, hasTag)}
                chosen={rec.id === r.id}
                onChoose={() => (setSelected(rec.id), setVariant(null), setWanted(1))}
                onUse={most > 0 ? make : undefined}
              />
            ))}
          </ui.Tiles>
        </ui.Frame>
        <ui.Frame sunk>
          <ui.Look
            picture={<ui.AsyncIcon src={api.ui.itemIcon(out, LARGE)} size={400} />}
            name={`${t(resultName(r))}${r.count > 1 ? ` ×${r.count}` : ''}`}
            text={about && t(about)}
          >
            {piece && (piece.parts || piece.variants.length > 1) && <Choices rows={decor.choices(piece.id, v?.id ?? '')} onPick={setVariant} />}
            <ui.Needs label={t('cr.takes')}>
              {r.ingredients.map((ing, i) => (
                <ui.Need
                  key={i}
                  icon={<ui.AsyncIcon src={api.ui.itemIcon(ing.item ?? items.all().find((d) => hasTag(d.id, ing.tag ?? ''))?.id ?? '')} size={46} />}
                  name={ing.item ? t(items.get(ing.item)?.name ?? ing.item) : t(TAG_NAMES[ing.tag ?? ''] ?? ing.tag ?? '')}
                  have={have(ing, pocket, hasTag)}
                  need={ing.count * count}
                />
              ))}
            </ui.Needs>
            {most > 1 && <ui.Stepper value={count} max={most} label={t('cr.howMany')} onChange={setWanted} />}
          </ui.Look>
        </ui.Frame>
      </ui.Columns>
      {!embedded && (
        <p class="cl-aside">{t('Известно рецептов: {n} из {total}. Новые — на открытках в магазине.', { n: known.length, total: recipes().length })}</p>
      )}
    </>
  )
}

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

const TAG_NAMES: Record<string, string> = { '#garden:flowers': 'Любые цветы', '#core:fruits': 'Любые фрукты', '#core:materials': 'Материалы' }
