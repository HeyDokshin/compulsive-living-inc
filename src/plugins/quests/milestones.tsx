/** The milestones: every achievement as a large picture; the opened one with its steps and what each of them gave. */
import { formatNumber, type PluginApi, signal, t, ui, useState } from '@sdk'
import type { Milestone, QuestProgress } from './index'

/** How large the picture of a tile, and of the opened one, is (px). */
const TILE = 84
const LARGE = 340

export function milestonesWindow(api: PluginApi, progress: QuestProgress) {
  /** The steps of the chosen one are shown. */
  const opened = signal(false)
  api.events.on('ui:closed', ({ id }) => {
    if (id === 'quests:milestones') opened.value = false
  })
  return {
    id: 'quests:milestones',
    title: 'ms.title',
    sheet: 'full' as const,
    onBack: () => {
      const was = opened.value
      opened.value = false
      return was
    },
    component: () => <Milestones api={api} progress={progress} opened={opened} />,
  }
}

/** The way to them from the board. */
export const toMilestones = (api: PluginApi) => ({ button: 'y', label: t('ms.title'), key: 'KeyR', run: () => api.ui.open('quests:milestones') }) as const

const nextOf = (m: Milestone) => m.tiers[m.tier]

function Milestones({ api, progress, opened }: { api: PluginApi; progress: QuestProgress; opened: { value: boolean } }) {
  // (a step may be reached while it is open)
  progress.points.value
  const list = progress.milestones()
  const [id, setId] = useState(list[0]?.id)
  const now = list.find((m) => m.id === id) ?? list[0]
  ui.useActions([!!now && !opened.value && { button: 'go', label: t('ms.steps') }, opened.value && { button: 'back', label: t('ms.back') }])
  if (!now)
    return (
      <>
        <ui.Heading>{t('ms.title')}</ui.Heading>
        <ui.Empty icon="medal">{t('ms.empty')}</ui.Empty>
      </>
    )
  const tiles = (
    <ui.Tiles label={t('ms.title')} columns={4}>
      {list.map((m) => {
        const next = nextOf(m)
        return (
          <ui.Tile
            key={m.id}
            icon={<ui.Picture api={api} item={m.item} icon={m.icon} color={m.color} size={TILE} />}
            name={t(m.name)}
            value={next === undefined ? 1 : m.value / next}
            count={`${formatNumber(m.value)}/${formatNumber(next ?? m.tiers.at(-1)!)}`}
            mark={m.tier > 0 && <Stars n={m.tier} />}
            chosen={m === now}
            onChoose={() => setId(m.id)}
            onUse={opened.value ? undefined : () => (opened.value = true)}
          />
        )
      })}
    </ui.Tiles>
  )
  return (
    <>
      <ui.Heading>{t('ms.title')}</ui.Heading>
      {opened.value ? (
        <ui.Columns>
          <ui.Frame grow={1.35}>{tiles}</ui.Frame>
          <ui.Frame sunk>
            <Opened api={api} of={now} />
          </ui.Frame>
        </ui.Columns>
      ) : (
        tiles
      )}
    </>
  )
}

const Stars = ({ n }: { n: number }) => (
  <ui.Badge>
    <ui.Icon name="star" size={15} />
    {n}
  </ui.Badge>
)

/** The chosen one large, and under it a star for each step: filled when it is reached, with what it takes and what it gives. */
function Opened({ api, of }: { api: PluginApi; of: Milestone }) {
  const next = nextOf(of)
  return (
    <>
      <ui.Look
        picture={<ui.Picture api={api} item={of.item} icon={of.icon} color={of.color} size={LARGE} />}
        name={t(of.name)}
        text={t(of.text, { value: formatNumber(of.value) })}
      >
        <p>{next === undefined ? t('ms.all') : t('ms.next', { left: formatNumber(next - of.value) })}</p>
      </ui.Look>
      <ui.Steps
        of={of.tiers.map((need, i) => ({
          label: formatNumber(need),
          note: `+${formatNumber(of.points[i] ?? 0)} 🍃`,
          state: i < of.tier ? 'done' : i === of.tier ? 'now' : undefined,
        }))}
      />
    </>
  )
}
