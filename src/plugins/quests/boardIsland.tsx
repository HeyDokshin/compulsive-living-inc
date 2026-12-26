/** The board's tab of the island: its stars, what they are given for, and what may be built for everybody. */
import { formatNumber, t, ui, useState } from '@sdk'
import type { BoardProps } from './board'
import type { ProjectDef } from './index'
import { toMilestones } from './milestones'

/** The most stars an island has. */
const STARS = 10
/** How large the chosen criterion's sign and the chosen building are, and a building in its row (px, twice what is shown). */
const SIGN = 210
const LARGE = 380
const ROW = 96
const GOLD = '#d79a1f'
/** What each criterion of the rating is drawn as; one of a mod's own has the star. */
const PART_ICONS: Record<string, string> = { plants: 'flower', count: 'chair', variety: 'basket', style: 'heart', quality: 'gem' }
const BUILDS: Record<ProjectDef['build'], string> = { fountain: 'quests:fountain', pier: 'projects:pier' }

const Stars = ({ n, size }: { n: number; size: number }) => (
  <span style={{ display: 'flex', gap: '3px' }} role="img" aria-label={`${n}/${STARS}`}>
    {Array.from({ length: STARS }, (_, i) => (
      <ui.Icon key={i} name={i < n ? 'star' : 'starEmpty'} size={size} />
    ))}
  </span>
)

export function Island({ api, state, projects, rating, fund }: BoardProps) {
  const s = state.value
  const island = rating()
  const r = island.now()
  // (it opens at the criterion with the most still to give)
  const weakest = r.parts.reduce((a, b) => (b.max - b.points > a.max - a.points ? b : a), r.parts[0]!)
  const [id, setId] = useState<string | undefined>(weakest?.id)
  const items = api.registry('items')
  const actor = api.entities.player()
  const project = projects.all().find((p) => p.id === id)
  const part = project ? undefined : (r.parts.find((p) => p.id === id) ?? weakest)
  const begun = project && s.projects[project.id]
  const begin = (p: ProjectDef) => {
    if (!actor || s.projects[p.id]) return
    api.ui.toast(fund(p, actor) ?? t('Строители взялись за «{name}» — к утру будет готово!', { name: t(p.name) }), { icon: 'crane' })
  }
  ui.useActions([!!project && !begun && r.stars >= project.stars && { button: 'go', label: t('qb.start') }, toMilestones(api)])
  const stand = (p: ProjectDef) => {
    const st = s.projects[p.id]?.state
    return st === 'built' ? t('qb.built') : st === 'funded' ? t('qb.wait') : r.stars < p.stars ? t('qb.needs', { n: p.stars }) : t(p.description)
  }
  return (
    <>
      <ui.Frame grow={1.6}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 18px', padding: '14px 18px 4px', fontWeight: 800 }}>
          <Stars n={r.stars} size={25} />
          <span>
            {t('rt.score', { score: r.score })} · {r.next === null ? t('rt.full') : t('rt.next', { left: r.next - r.score })}
          </span>
        </div>
        <ui.List label={t('rt.title')}>
          {r.parts.map((p) => (
            <ui.Row
              key={p.id}
              icon={<ui.Sign icon={PART_ICONS[p.id] ?? 'star'} color={GOLD} size={52} />}
              name={island.about(p.id).name}
              value={p.max ? p.points / p.max : 0}
              count={`${Math.round(p.points)}/${p.max}`}
              chosen={p === part}
              onChoose={() => setId(p.id)}
            />
          ))}
          <h3>{t('Проекты')}</h3>
          {projects.all().map((p) => (
            <ui.Row
              key={p.id}
              icon={<ui.AsyncIcon src={api.ui.modelIcon(BUILDS[p.build], ROW)} size={ROW / 2} />}
              name={t(p.name)}
              note={stand(p)}
              mark={s.projects[p.id]?.state === 'built' && <ui.Icon name="check" size={24} />}
              chosen={p === project}
              onChoose={() => setId(p.id)}
              onUse={!s.projects[p.id] && r.stars >= p.stars ? () => begin(p) : undefined}
              end={
                <span class="num">
                  <ui.Coins value={p.bells} />
                </span>
              }
            />
          ))}
        </ui.List>
      </ui.Frame>
      <ui.Frame sunk>
        {project ? (
          <>
            <ui.Look
              picture={<ui.AsyncIcon src={api.ui.modelIcon(BUILDS[project.build], LARGE)} size={LARGE} />}
              name={t(project.name)}
              text={t(project.description)}
            >
              <p>{stand(project)}</p>
            </ui.Look>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', padding: '0 20px 24px' }}>
              <ui.Badge>
                <ui.Coins value={project.bells} />
              </ui.Badge>
              {project.items.map((it) => (
                <ui.Badge key={it.item}>
                  <ui.Picture api={api} item={it.item} icon="basket" size={26} />
                  {t(items.get(it.item)?.name ?? it.item)} ×{formatNumber(it.count)}
                </ui.Badge>
              ))}
            </div>
          </>
        ) : (
          part && (
            <ui.Look
              picture={<ui.Sign icon={PART_ICONS[part.id] ?? 'star'} color={GOLD} size={SIGN} />}
              name={island.about(part.id).name}
              text={island.about(part.id).tip}
            />
          )
        )}
      </ui.Frame>
    </>
  )
}
