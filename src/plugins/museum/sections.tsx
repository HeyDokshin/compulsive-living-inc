/**
 * What there is at the museum's desk besides talk — giving finds, the halls, the archive, the research, past festivals —
 * each as a list of things to choose, what is told of the chosen one, and what pressing it does (drawn by section.tsx).
 */
import { t, ui, type ComponentChildren, type Entity } from '@sdk'
import type { CuratorDeps } from './curator'
import type { ThematicExhibitDef } from './exhibits'
import { WINGS } from './halls'
import type { KeepsakeDef } from './keepsakes'
import { activeStepOf, type ResearchStepDef } from './research'

export type SectionId = 'donate' | 'archive' | 'halls' | 'research' | 'festivals'

export interface Entry extends Pick<ui.RowProps, 'name' | 'note' | 'mark' | 'value' | 'count' | 'dim'> {
  id: string
  /** Its picture at such a size. */
  icon: (px: number) => ComponentChildren
  /** What is told of it. */
  about: ComponentChildren
  use?: { label: string; run: () => void }
}
export interface Section {
  title: string
  /** Big pictures instead of rows. */
  tiles?: boolean
  entries: Entry[]
  /** One more thing to do, for all of them or for the chosen one. */
  also?: (chosen: Entry) => { label: string; run: () => void } | undefined
}

interface Desk {
  deps: CuratorDeps
  actor: Entity
  say: (topic: string, vars?: Record<string, string | number>) => string
  /** What the curator says to it. */
  tell: (text: string) => void
  /** Back to the talk, with these words. */
  leave: (text: string) => void
}

const HALL_OF: Record<string, (typeof WINGS)[number]['id']> = {
  fish: 'museum:hall_fish',
  bug: 'museum:hall_insects',
  fossil: 'museum:hall_stones',
  mineral: 'museum:hall_stones',
}
const HALL_ICON = {
  'museum:hall_fish': 'fish',
  'museum:hall_insects': 'butterfly',
  'museum:hall_stones': 'fossil',
  'museum:hall_expeditions': 'compass',
  'museum:hall_memory': 'scroll',
} as const
const hallName = (id: string) => t(WINGS.find((w) => w.id === id)?.name ?? id)

export function sectionOf(id: SectionId, desk: Desk): Section {
  return { donate, archive, halls, research, festivals }[id](desk)
}

/** What the player has on them that the museum has not. */
export function giftsOf({ api, donated }: CuratorDeps, actor: Entity): string[] {
  const catalog = api.services.get('collection:catalog')
  const pocket = api.services.get('items:inventory').of(actor)?.slots ?? []
  return [...new Set(pocket.flatMap((s) => (s && catalog.get(s.id) && !donated(s.id) ? [s.id] : [])))]
}

/** A species as it is, or its outline. */
const pictureOf = ({ api }: CuratorDeps, id: string, px: number, here = true) => {
  const icon = <ui.AsyncIcon src={api.ui.itemIcon(id, px > 128 ? 512 : undefined)} size={px} />
  return here ? icon : <span class="cl-shade">{icon}</span>
}

/** What can be given now, and all of it at once. */
function donate({ deps, actor, say, tell, leave }: Desk): Section {
  const { api } = deps
  const catalog = api.services.get('collection:catalog')
  const gifts = giftsOf(deps, actor)
  const give = (id: string) => {
    const s = catalog.get(id)!
    const res = deps.donate(actor, id)
    if (!res.ok) return null
    const opened = res.unlocked[0]
    const note = opened ? ` ${say('archive_unlocked', { title: t(opened.title) })}` : ''
    return `${say('thanks', { name: t(s.name), description: t(s.description ?? '') })}${note}`
  }
  return {
    title: t('Подарить находку'),
    entries: gifts.map((id) => {
      const s = catalog.get(id)!
      return {
        id,
        name: t(s.name),
        note: hallName(HALL_OF[s.kind]!),
        icon: (px) => pictureOf(deps, id, px),
        about: (
          <ui.Look picture={pictureOf(deps, id, 460)} name={t(s.name)} text={s.description && t(s.description)}>
            <ui.Facts items={[[HALL_ICON[HALL_OF[s.kind]!], hallName(HALL_OF[s.kind]!)]]} />
          </ui.Look>
        ),
        use: {
          label: t('Подарить музею'),
          run: () => {
            const said = give(id)
            if (said) (gifts.length > 1 ? tell : leave)(said)
          },
        },
      }
    }),
    also: () =>
      gifts.length > 1
        ? {
            label: t('Подарить всё'),
            run: () => {
              if (gifts.filter((id) => give(id)).length) leave(say('thanks_all'))
            },
          }
        : undefined,
  }
}

/** Something the museum gives in return, once (`had`: it was given). */
function Keepsake({ deps, k, take }: { deps: CuratorDeps; k: KeepsakeDef; take: (k: KeepsakeDef) => void }) {
  const had = deps.hasKeepsake(k.id)
  const name = t(deps.api.registry('items').get(k.item)?.name ?? k.item)
  return (
    <ui.Gift
      picture={deps.api.ui.itemIcon(k.item, 256)}
      name={name}
      note={t(had ? 'mus.keep_had' : 'mus.keep_take')}
      onTake={had ? undefined : () => take(k)}
    />
  )
}
const takeKeepsake =
  ({ deps, actor, tell }: Desk) =>
  (k: KeepsakeDef) => {
    const name = t(deps.api.registry('items').get(k.item)?.name ?? k.item)
    const res = deps.claimKeepsake(actor, k)
    if (res === 'given') tell(t('mus.keep_given', { name }))
    else if (res === 'full') tell(t('mus.keep_full'))
  }

const reward = (bells: number, had: boolean) => <ui.Facts items={[bells > 0 && [had ? 'check' : 'coin', had ? t('Награда получена') : `+${bells}`]]} />

/** The halls one may walk to; in each, its themed cases and what the museum gives for them. */
function halls(desk: Desk): Section {
  const { deps, actor, tell } = desk
  const { api } = deps
  const catalog = api.services.get('collection:catalog')
  const nameOf = (id: string) => t(catalog.get(id)?.name ?? id)
  const missing = (ex: ThematicExhibitDef) => {
    const names = ex.speciesIds.filter((id) => !deps.donated(id)).map(nameOf)
    return names.length ? t('mus.missing', { names: names.join(', ') }) : t(ex.curatorText)
  }
  const due = (hall: string) =>
    deps.thematicExhibits().filter((e) => e.hallId === hall && deps.isExhibitComplete(e.id) && !deps.isExhibitClaimed(e.id) && e.reward.bells > 0)
  return {
    title: t('Залы музея'),
    tiles: true,
    entries: WINGS.map((w) => {
      const exhibits = deps.thematicExhibits().filter((e) => e.hallId === w.id)
      const kinds = Object.keys(HALL_OF).filter((k) => HALL_OF[k] === w.id)
      const own = exhibits.length
        ? [...new Set(exhibits.flatMap((e) => e.speciesIds))].flatMap((id) => catalog.get(id) ?? [])
        : catalog.all().filter((s) => kinds.includes(s.kind))
      const shown = own.filter((s) => deps.donated(s.id))
      // (the hall is known by the rarest of what stands in it)
      const face = [...(shown.length ? shown : own)].sort((a, b) => b.rarity - a.rarity)[0]
      const here = api.interiors.current === w.id
      return {
        id: w.id,
        name: t(w.name),
        icon: (px) => (face ? pictureOf(deps, face.id, px, shown.length > 0) : <ui.Icon name={HALL_ICON[w.id]} size={px * 0.7} />),
        mark: due(w.id).length > 0 && <ui.Icon name="gift" size={24} label={t('mus.keep_take')} />,
        value: own.length ? shown.length / own.length : 0,
        count: `${shown.length}/${own.length}`,
        note: here ? t('Вы здесь') : undefined,
        about: (
          <ui.Reading picture={<ui.Icon name={HALL_ICON[w.id]} size={64} />} name={t(w.name)} note={t('mus.shown', { n: shown.length, of: own.length })}>
            {deps
              .keepsakes()
              .filter((k) => k.goal === w.id)
              .map((k) => (
                <Keepsake key={k.id} deps={deps} k={k} take={takeKeepsake(desk)} />
              ))}
            {exhibits.map((ex, i) => {
              const n = ex.speciesIds.filter((id) => deps.donated(id)).length
              return (
                <ui.Step
                  key={ex.id}
                  state={n === ex.speciesIds.length ? 'done' : 'now'}
                  mark={i + 1}
                  name={t(ex.title)}
                  note={missing(ex)}
                  count={ex.reward.bells > 0 && !deps.isExhibitClaimed(ex.id) ? <ui.Coins value={ex.reward.bells} size={18} /> : `${n}/${ex.speciesIds.length}`}
                />
              )
            })}
            {!exhibits.length && (
              <ui.Finds
                label={t(w.name)}
                items={own.map((s) => ({ id: s.id, picture: api.ui.itemIcon(s.id), name: deps.donated(s.id) ? t(s.name) : undefined }))}
              />
            )}
          </ui.Reading>
        ),
        use: here ? undefined : { label: t('Пройти в зал'), run: () => deps.enterHall(actor, w.id) },
      }
    }),
    also: ({ id }) => {
      const ready = due(id)
      if (!ready.length) return undefined
      return {
        label: t('Забрать +{bells} 🪙', { bells: ready.reduce((n, e) => n + e.reward.bells, 0) }),
        run: () => {
          const paid = ready.map((e) => deps.claimExhibit(e.id).bells).reduce((a, b) => a + b, 0)
          tell(t('Награда за экспозицию «{title}» выдана (+{bells} 🪙)!', { title: ready.map((e) => t(e.title)).join(', '), bells: paid }))
        },
      }
    },
  }
}

/** Pages of the archive, each opened by a find of the islets; before them, letters of those who moved away. */
function archive({ deps, say, tell }: Desk): Section {
  const { api } = deps
  const catalog = api.services.get('collection:catalog')
  const away = api.services.find('stories:archive')
  const letters = away?.waiting() ?? 0
  const pages = deps.archiveEntries().map((e): Entry => {
    const open = deps.isArchiveUnlocked(e.id)
    const had = deps.isArchiveClaimed(e.id)
    const title = t(open ? e.title : 'Неоткрытая страница архива')
    const wanted = t('Нужен экспонат: {v}', { v: t(catalog.get(e.speciesId)?.name ?? e.speciesId) })
    return {
      id: e.id,
      name: title,
      note: open ? undefined : wanted,
      dim: !open,
      icon: (px) => pictureOf(deps, e.speciesId, px, open),
      mark: open && !had && e.reward.bells > 0 && <ui.Icon name="gift" size={24} />,
      about: (
        <ui.Look picture={pictureOf(deps, e.speciesId, 460, open)} name={title} text={open ? t(e.curatorNote) : wanted}>
          {open && reward(e.reward.bells, had)}
        </ui.Look>
      ),
      use:
        open && !had && e.reward.bells > 0
          ? {
              label: t('Забрать +{bells} 🪙', { bells: e.reward.bells }),
              run: () => deps.claimArchive(e.id).claimed && tell(say('archive_claimed', { title: t(e.title) })),
            }
          : undefined,
    }
  })
  const mail: Entry = {
    id: 'letters',
    name: t('Письма уехавших соседей'),
    note: t('museum.letters', { n: letters }),
    icon: (px) => <ui.Icon name="letter" size={px * 0.75} />,
    about: <ui.Look picture={<ui.Icon name="letter" size={180} />} name={t('Письма уехавших соседей')} text={t('museum.letters', { n: letters })} />,
    use: { label: t('museum.letters.open'), run: () => away?.open() },
  }
  // (what is opened comes first, so there is something to read at once)
  const opened = [...pages.filter((p) => !p.dim), ...pages.filter((p) => p.dim)]
  return { title: t('Архив памяти'), entries: letters ? [mail, ...opened] : opened }
}

/** The chains of research: how far each is, its steps, and what was found on the way. */
function research(desk: Desk): Section {
  const { deps, tell } = desk
  const { api } = deps
  const now = deps.researchState()
  return {
    title: t('Исследования'),
    entries: deps.researchChains().map((chain) => {
      const done = (s: ResearchStepDef) => s.id in now.completedSteps
      const active = activeStepOf(now, chain)
      const count = chain.steps.filter(done).length
      const due = chain.steps.filter((s) => done(s) && !(s.id in now.claimedRewards) && s.reward.bells > 0)
      const prize = deps.prizeOf(chain.id)
      const sign = (px: number) =>
        prize ? (
          <ui.AsyncIcon src={api.ui.itemIcon(prize, px > 100 ? 256 : undefined)} size={px} />
        ) : (
          <ui.Icon name={active ? 'search' : 'medal'} size={px * 0.8} />
        )
      const found = chain.artifacts.filter((a) => a.id in now.unlockedArtifacts)
      return {
        id: chain.id,
        name: t(chain.title),
        note: active ? t(active.title) : t('Цепочка завершена!'),
        icon: sign,
        mark: due.length > 0 && <ui.Icon name="gift" size={24} />,
        value: count / chain.steps.length,
        count: `${count}/${chain.steps.length}`,
        about: (
          <ui.Reading picture={sign(110)} name={t(chain.title)} note={t(chain.summary)}>
            {deps
              .keepsakes()
              .filter((k) => k.goal === chain.id)
              .map((k) => (
                <Keepsake key={k.id} deps={deps} k={k} take={takeKeepsake(desk)} />
              ))}
            {chain.steps.map((s, i) => {
              const art = found.find((a) => a.id === s.artifactId)
              return (
                <ui.Step
                  key={s.id}
                  state={done(s) ? 'done' : s === active ? 'now' : 'later'}
                  mark={i + 1}
                  name={t(s.title)}
                  note={s === active ? t(s.description) : art && `${t(art.title)}. ${t(art.lore)}`}
                  count={s.id in now.claimedRewards ? undefined : <ui.Coins value={s.reward.bells} size={18} />}
                />
              )
            })}
          </ui.Reading>
        ),
        use: due.length
          ? {
              label: t('Забрать +{bells} 🪙', { bells: due.reduce((n, s) => n + s.reward.bells, 0) }),
              run: () => {
                const bells = due.map((s) => deps.claimResearch(s.id).bells).reduce((a, b) => a + b, 0)
                tell(t('Награда за этап «{title}» получена (+{bells} 🪙)!', { title: due.map((s) => t(s.title)).join(', '), bells }))
              },
            }
          : undefined,
      }
    }),
  }
}

const SEASON_ICON = { winter: 'snow', spring: 'flower', summer: 'sun', autumn: 'leaf' } as const

/** Past festivals: one that was missed is played from memory. */
function festivals({ deps, tell }: Desk): Section {
  const stories = deps.api.services.find('festivals:arcs')
  const remembered = stories?.active()
  return {
    title: t('fest.memory.tab'),
    entries: (stories?.list() ?? []).map((f): Entry => {
      const def = deps.api.findRegistry('festivals:arcs')?.get(f.id)
      const step = remembered?.arc === f.id && f.state === 'memory' ? remembered.step : null
      const need = step && stories!.wanted(f.id)
      const reads = step?.memory?.track === 'visit' && step.memory.params?.place === 'museum'
      const parts = def ? [def.parts.prep, def.parts.evening, def.parts.after] : []
      const state = t(`fest.memory.state.${f.state}`)
      const icon = SEASON_ICON[(def && deps.api.findRegistry('events:calendar')?.get(def.event)?.season) ?? 'winter']
      const use = (): Entry['use'] => {
        if (f.state === 'missed' || f.state === 'never')
          return {
            label: t('fest.memory.play'),
            run: () => tell(stories!.remember(f.id) ? `${t('fest.memory.begin', { name: f.name })} ${def ? t(def.memoryNote) : ''}` : t('fest.memory.no')),
          }
        if (need)
          return {
            label: t('fest.memory.give', { what: need.what, count: need.left }),
            run: () => {
              const given = stories!.deliver(f.id)
              tell(given > 0 ? t('fest.memory.given', { what: need.what, count: given }) : t('fest.memory.short', { what: need.what, count: need.left }))
            },
          }
        if (!reads) return undefined
        return {
          label: t('fest.memory.read'),
          run: () => {
            const note = step.memory?.note
            stories!.track('visit', 1, (p) => p.place === 'museum')
            tell(note ? t(note) : t('fest.memory.read.done'))
          },
        }
      }
      return {
        id: f.id,
        name: f.name,
        note: `${f.year} · ${state}`,
        icon: (px) => <ui.Icon name={icon} size={px * 0.8} />,
        mark: f.state === 'finished' && <ui.Icon name="medal" size={24} />,
        about: (
          <ui.Reading picture={<ui.Icon name={icon} size={64} />} name={f.name} note={`${f.year} · ${state}`}>
            {step && (
              <ui.Step
                state="now"
                mark={<ui.Icon name="star" size={20} />}
                name={t(step.memory?.title ?? step.title, { count: step.memory?.count ?? step.count })}
              />
            )}
            {f.state === 'memory' && !step && <ui.Step state="now" mark={<ui.Icon name="moon" size={20} />} name={t('fest.memory.wait')} />}
            {!step && parts.map((p, i) => <ui.Step key={i} state={f.state === 'finished' ? 'done' : 'later'} mark={i + 1} name={t(p.title)} />)}
          </ui.Reading>
        ),
        use: use(),
      }
    }),
  }
}
