/** Osya's boat — the islets one may sail to, each as a small model of itself, and what is still to be found there — and Nora's notes. */
import { t, ui, useState, type Entity, type PluginApi, type Signal } from '@sdk'
import type { NoteDef, PlaceDef, PuzzleDef } from './index'
import { layout } from './gen'
import { LOW, paintIslet } from './islet'
import { boarding, goalOpen, type Progress } from './progress'

export interface BoatDeps {
  api: PluginApi
  cfg: { size: number; picture: number; misty: number }
  progress: () => Progress
  version: Signal<number>
  places: () => PlaceDef[]
  puzzlesOf: (place: string) => PuzzleDef[]
  notesOf: (place: string) => NoteDef[]
  fruitsOf: (p: PlaceDef) => string[]
  /** The islet one is on. */
  here: () => PlaceDef | undefined
  sail: (actor: Entity, place: string) => void
  /** The note opened (null: none in particular). */
  reading: Signal<string | null>
}

/** An islet's picture, painted once for each season's look. */
const painted = new Map<string, string>()
function Islet({ place: p, deps: { api, cfg }, width }: { place: PlaceDef; deps: BoatDeps; width: number }) {
  const winter = api.time.season === 'winter'
  const key = `${p.id} ${p.shape} ${p.seed} ${cfg.size} ${cfg.picture} ${winter}`
  let url = painted.get(key)
  if (url === undefined) {
    const c = document.createElement('canvas')
    c.width = cfg.picture
    c.height = Math.round(cfg.picture * LOW)
    const g = c.getContext('2d')
    if (g) paintIslet(g, layout(p.shape, p.seed, cfg.size, cfg.size), p.shape, p.seed, cfg.picture, winter)
    painted.set(key, (url = g ? c.toDataURL() : ''))
  }
  return <img src={url} width={width} height={Math.round(width * LOW)} alt="" />
}

export function expeditionWindows(deps: BoatDeps): void {
  const { api, reading, version } = deps
  const found = () => version.value >= 0 && deps.places().some((p) => deps.notesOf(p.id).some((n) => deps.progress().notes.includes(n.id)))
  api.ui.window({ id: 'expeditions:boat', title: 'exp.title', sheet: 'full', component: () => <Boat {...deps} /> })
  api.ui.window({
    id: 'expeditions:note',
    title: 'exp.journal',
    get sheet() {
      return found() ? 'full' : 'card'
    },
    component: () => <Notes {...deps} />,
  })
  api.events.on('ui:closed', ({ id }) => {
    if (id === 'expeditions:note') reading.value = null
  })
}

function Boat(deps: BoatDeps) {
  const { api, version, puzzlesOf, notesOf, progress } = deps
  version.value
  api.services.get('collection:catalog').version.value
  const list = deps.places()
  const here = deps.here()
  const [picked, setPicked] = useState(here?.id)
  const p = list.find((x) => x.id === picked) ?? list[0]
  const actor = api.entities.player()
  const catalog = api.services.get('collection:catalog')
  const inv = api.services.find('items:inventory')
  const tickets = (item: string) => (actor && inv?.count(actor, item)) || 0
  /** Everything there is to find, and how much of it is found. */
  const tally = (x: PlaceDef) => {
    const now = progress()
    const species = catalog.all().filter((s) => s.place.includes(x.id))
    const fruits = deps.fruitsOf(x)
    const notes = notesOf(x.id)
    const puzzles = puzzlesOf(x.id)
    const n =
      species.filter((s) => catalog.has(s.id)).length +
      fruits.filter((id) => now.fruits.includes(id)).length +
      notes.filter((note) => now.notes.includes(note.id)).length +
      puzzles.filter((z) => now.solved.includes(z.id)).length
    return { species, fruits, notes, puzzles, n, of: species.length + fruits.length + notes.length + puzzles.length }
  }
  const may = (x: PlaceDef) => (here || !actor ? 'busy' : boarding(x, tickets))
  const sail = (x: PlaceDef) => () => actor && deps.sail(actor, x.id)
  const can = !!p && ['free', 'ticket'].includes(may(p))
  ui.useActions([
    can && { button: 'go', label: t(p.ticket ? 'exp.go_ticket' : 'exp.go') },
    { button: 'x', label: t('exp.journal'), key: 'KeyF', run: () => api.ui.open('expeditions:note') },
  ])
  if (!p) return null
  const about = tally(p)
  const now = progress()
  const itemName = (id: string) => t(api.registry('items').get(id)?.name ?? id)
  const route = now.goals.includes(p.id) ? 'exp.route' : goalOpen(now, about.puzzles.map((x) => x.id)) ? 'exp.route_open' : 'exp.route_closed' // prettier-ignore
  return (
    <>
      <ui.Head title={t(here ? 'exp.places' : 'exp.where')} />
      <ui.Columns>
        <ui.Frame grow={1.15}>
          <ui.Tiles label={t('exp.places')} width={230}>
            {list.map((x) => {
              const { n, of } = tally(x)
              return (
                <ui.Tile
                  key={x.id}
                  icon={<Islet place={x} deps={deps} width={176} />}
                  name={t(x.name)}
                  mark={
                    x === here ? (
                      <ui.Icon name="pin" size={24} />
                    ) : now.goals.includes(x.id) ? (
                      <ui.Icon name="flag" size={24} />
                    ) : (
                      may(x) === 'none' && <ui.Icon name="lock" size={24} />
                    )
                  }
                  value={of ? n / of : 0}
                  count={`${n}/${of}`}
                  chosen={x === p}
                  onChoose={() => setPicked(x.id)}
                  onUse={can ? sail(x) : undefined}
                />
              )
            })}
          </ui.Tiles>
        </ui.Frame>
        <ui.Frame sunk>
          <ui.Look picture={<Islet place={p} deps={deps} width={460} />} name={t(p.name)} text={about.puzzles.length > 0 ? t(route) : undefined}>
            <ui.Facts
              items={[
                p.look.mist >= deps.cfg.misty ? ['fog', t('exp.misty')] : ['sun', t('exp.clear')],
                about.notes.length > 0 && ['scroll', t('exp.notes', { n: about.notes.filter((x) => now.notes.includes(x.id)).length, of: about.notes.length })],
                about.puzzles.length > 0 && [
                  'gem',
                  t('exp.puzzles', { n: about.puzzles.filter((x) => now.solved.includes(x.id)).length, of: about.puzzles.length }),
                ],
                !!p.ticket && ['letter', t('exp.tickets', { n: tickets(p.ticket) })],
              ]}
            />
            <ui.Finds
              label={t('exp.species', { n: about.species.filter((s) => catalog.has(s.id)).length, of: about.species.length })}
              items={[
                ...about.species.map((s) => ({ id: s.id, picture: api.ui.itemIcon(s.id), name: catalog.has(s.id) ? t(s.name) : undefined })),
                ...about.fruits.map((id) => ({ id, picture: api.ui.itemIcon(id), name: now.fruits.includes(id) ? itemName(id) : undefined })),
              ]}
            />
          </ui.Look>
        </ui.Frame>
      </ui.Columns>
    </>
  )
}

function Notes(deps: BoatDeps) {
  const { reading, progress, version } = deps
  version.value
  const found = deps
    .places()
    .map((p) => ({ p, all: deps.notesOf(p.id), list: deps.notesOf(p.id).filter((n) => progress().notes.includes(n.id)) }))
    .filter((x) => x.list.length)
  const one = found.flatMap((x) => x.list).find((n) => n.id === reading.value) ?? found[0]?.list[0]
  if (!one) return <ui.Empty icon="scroll">{t('exp.no_notes')}</ui.Empty>
  const place = found.find((x) => x.list.includes(one))!.p
  return (
    <>
      <ui.Head title={t('exp.journal')} />
      <ui.Columns>
        <ui.Frame>
          <ui.List label={t('exp.journal')}>
            {found.map(({ p, list, all }) => [
              <h3 key={p.id}>
                {t(p.name)} · {list.length}/{all.length}
              </h3>,
              ...list.map((n) => (
                <ui.Row
                  key={n.id}
                  icon={<ui.Icon name="scroll" size={32} />}
                  name={t(n.title)}
                  chosen={n === one}
                  onChoose={() => void (reading.value = n.id)}
                />
              )),
            ])}
          </ui.List>
        </ui.Frame>
        <ui.Frame sunk grow={1.7}>
          <ui.Reading
            picture={<Islet place={place} deps={deps} width={130} />}
            name={t(one.title)}
            note={t(place.name)}
            text={t(one.text)}
            sign={t('exp.nora')}
          />
        </ui.Frame>
      </ui.Columns>
    </>
  )
}
