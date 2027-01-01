/**
 * Talking to the curator: her lines (registry `museum:dialogue`) type out with a soft babble, then
 * a few choices — donate, identify a fossil, how's the museum, bye. What there is to look through (finds to give, the
 * halls, the archive…) opens on a whole sheet (`sections.tsx`), the talk goes on after it.
 */
import { signal, t, ui, voiceBlip, type Entity, type PluginApi, type RegistryEntry, type Signal } from '@sdk'
import type { ArchiveEntryDef } from './archive'
import type { ThematicExhibitDef } from './exhibits'
import type { KeepsakeDef } from './keepsakes'
import type { ResearchChainDef, ResearchState } from './research'
import { SectionPage } from './section'
import { giftsOf, sectionOf, type SectionId } from './sections'

export interface DialogueDef extends RegistryEntry {
  lines: string[]
}

export interface CuratorDeps {
  api: PluginApi
  /** She is at the desk (null: out, and whoever comes finds a card on it). */
  curator: () => Entity | null
  /** Has the player talked to her before (on this island)? */
  met: () => boolean
  meet: () => void
  donated: (id: string) => boolean
  donatedCount: () => number
  donate: (actor: Entity, id: string) => { ok: boolean; unlocked: ArchiveEntryDef[] }
  identify: (actor: Entity) => string | null
  archiveEntries: () => ArchiveEntryDef[]
  isArchiveUnlocked: (id: string) => boolean
  isArchiveClaimed: (id: string) => boolean
  claimArchive: (id: string) => { claimed: boolean; bells: number }
  archiveVersion: () => number
  thematicExhibits: () => ThematicExhibitDef[]
  isExhibitComplete: (id: string) => boolean
  isExhibitClaimed: (id: string) => boolean
  claimExhibit: (id: string) => { claimed: boolean; bells: number }
  exhibitVersion: () => number
  researchChains: () => ResearchChainDef[]
  researchState: () => ResearchState
  claimResearch: (stepId: string) => { claimed: boolean; bells: number }
  researchVersion: () => number
  /** Keepsakes earned (given already or waiting). */
  keepsakes: () => KeepsakeDef[]
  /** The keepsake (an item) a hall or a chain of research is finished for. */
  prizeOf: (goal: string) => string | undefined
  hasKeepsake: (id: string) => boolean
  claimKeepsake: (actor: Entity, k: KeepsakeDef) => 'given' | 'had' | 'locked' | 'full'
  enterHall: (actor: Entity, hallId: string) => void
  unknownFossil: string
  /** Seconds per character while typing, and the babble pitch. */
  typeSpeed: number
  voicePitch: number
}

/** Fill {name} style placeholders. */
export function fill(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)).replace(/\s+$/, '')
}

/** Where the talk is: at the foot of the screen, or over one of the desk's pages; and the last thing she said. */
export interface Talk {
  page: SectionId | null
  line: { text: string; said: number } | null
  /** The desk stood empty as one came up to it: nobody speaks, the words are written, but the desk serves. */
  out: boolean
}
/** On an upright screen the camera looks so much higher (blocks): she sits over the one before her desk, and her ears stand clear of the bar. */
const HIGHER = 0.12
const QUIET: Talk = { page: null, line: null, out: false }

function upright(shot: { y: number }, aspect: number): void {
  if (aspect < 1) shot.y += HIGHER
}

/** The desk's window: a talk at the foot of the screen, and a whole sheet for each thing to look through. */
export function deskWindow(deps: CuratorDeps): void {
  const { api } = deps
  const talk = signal<Talk>(QUIET)
  api.events.on('ui:closed', ({ id }) => {
    if (id === 'museum:desk') talk.value = QUIET
  })
  // talking to Mira is a close-up of the two of you (come back to a desk that was found empty, she lets one finish)
  api.services.find('cutscene:talk')?.conversation('museum:desk', () => (talk.peek().out ? null : deps.curator()), upright, 0)
  api.ui.window({
    id: 'museum:desk',
    title: 'Музей острова',
    get align() {
      return talk.value.page ? undefined : 'bottom' // like a conversation: the curator stays in view
    },
    get sheet() {
      return talk.value.page ? 'full' : 'card'
    },
    onBack: () => {
      if (!talk.peek().page) return false
      talk.value = { ...talk.peek(), page: null }
      return true
    },
    component: () => <Curator deps={deps} talk={talk} />,
  })
}

const NAME = 'Мира, смотрительница'

export function Curator({ deps, talk }: { deps: CuratorDeps; talk: Signal<Talk> }) {
  const { api } = deps
  const inv = api.services.get('items:inventory')
  const catalog = api.services.get('collection:catalog')
  inv.version.value
  deps.archiveVersion()
  deps.exhibitVersion()
  deps.researchVersion()
  const actor = api.entities.player()
  const say = (topic: string, vars: Record<string, string | number> = {}) => {
    const topics = api.registry('museum:dialogue')
    const lines = ((talk.peek().out && topics.get(`museum:away_${topic}`)) || topics.get(`museum:${topic}`))?.lines ?? ['…']
    return fill(t(lines[Math.floor(Math.random() * lines.length)]!), vars)
  }
  /** She says this, on the page that is open or (null) in the talk. */
  const tell = (text: string, page: SectionId | null = talk.peek().page) => {
    talk.value = { ...talk.peek(), page, line: { text, said: (talk.peek().line?.said ?? 0) + 1 } }
  }
  if (!talk.peek().line) {
    const out = !deps.curator()
    talk.value = { ...talk.peek(), out }
    const first = !deps.met()
    if (!out) deps.meet()
    tell(say(out ? 'away' : first ? 'greet_first' : 'greet'))
  }
  const line = talk.value.line!
  const { page, out } = talk.value
  const speaker = t(out ? 'mus.desk.name' : NAME)
  if (!actor) return null

  if (page) {
    const section = sectionOf(page, { deps, actor, say, tell, leave: (text) => tell(text, null) })
    const model = out ? undefined : api.services.find('visitors:people')?.look('mira')
    return <SectionPage section={section} face={model && api.ui.portrait(model)} name={speaker} said={line.text} />
  }

  const archive = deps.archiveEntries()
  const unlockedCount = archive.filter((e) => deps.isArchiveUnlocked(e.id)).length
  const exhibits = deps.thematicExhibits()
  const chains = deps.researchChains()
  const rState = deps.researchState()
  const steps = chains.flatMap((c) => c.steps)
  const unknown = inv.count(actor, deps.unknownFossil)
  const total = catalog.all().length
  /** What waits to be taken there, for the answer that leads to it. */
  const waits = (n: number) => (n ? ` · +${n}` : '')
  const keepsakes = deps.keepsakes().filter((k) => !deps.hasKeepsake(k.id))
  const ofHalls = keepsakes.filter((k) => exhibits.some((e) => e.hallId === k.goal)).length
  const open = (to: SectionId, text: string) => () => tell(text, to)
  const choices: Array<ui.Answer | false> = [
    [t('Подарить находку'), () => (giftsOf(deps, actor).length ? tell(say('pick'), 'donate') : tell(say('nothing'))), 'gift'],
    api.ui.hasWindow('workshops:gallery') && [t('Выставки мастерских'), () => api.ui.open('workshops:gallery'), 'brush'],
    archive.length > 0 && [
      t('Архив памяти ({unlockedCount}/{length}{v})', {
        unlockedCount,
        length: archive.length,
        v: waits(archive.filter((e) => deps.isArchiveUnlocked(e.id) && !deps.isArchiveClaimed(e.id) && e.reward.bells > 0).length),
      }),
      open('archive', say('archive_intro')),
      'scroll',
    ],
    !!api.services.find('festivals:arcs')?.list().length && [t('fest.memory.tab'), open('festivals', t('fest.memory.intro')), 'lantern'],
    exhibits.length > 0 && [
      t('Залы и экспозиции ({doneExhibits}/{length}{v})', {
        doneExhibits: exhibits.filter((e) => deps.isExhibitComplete(e.id)).length,
        length: exhibits.length,
        v: waits(exhibits.filter((e) => deps.isExhibitComplete(e.id) && !deps.isExhibitClaimed(e.id) && e.reward.bells > 0).length + ofHalls),
      }),
      open('halls', t('Выберите зал для прогулки или заберите награды за готовые экспозиции.')),
      'museum',
    ],
    chains.length > 0 && [
      t('Исследования ({doneSteps}/{totalSteps}{v})', {
        doneSteps: steps.filter((s) => s.id in rState.completedSteps).length,
        totalSteps: steps.length,
        v: waits(
          steps.filter((s) => s.id in rState.completedSteps && !(s.id in rState.claimedRewards) && s.reward.bells > 0).length + keepsakes.length - ofHalls,
        ),
      }),
      open('research', t('Три независимые исследовательские цепочки раскрывают прошлое острова и открывают 12 архивных артефактов.')),
      'search',
    ],
    unknown > 0 && [
      t('Оценить окаменелость ({unknown})', { unknown }),
      () => {
        const id = deps.identify(actor)
        const s = id ? catalog.get(id) : undefined
        if (!s) return
        tell(`${say('assess', { name: t(s.name), description: t(s.description ?? '') })}${deps.donated(s.id) ? ' ' + say('assess_dup') : ''}`)
      },
      'fossil',
    ],
    !out && [
      t('Как дела у музея?'),
      () => {
        const count = deps.donatedCount()
        if (count >= total) return tell(say('complete'))
        const fresh = (['fish', 'bug'] as const).some((k) => catalog.available(k).some((s) => !deps.donated(s.id)))
        tell(`${say('progress', { count, total })} ${say(fresh ? 'hint_new' : 'hint_none')}`)
      },
      'speech',
    ],
    [t(out ? 'Закрыть' : 'Пока!'), () => api.ui.close(), 'hand'],
  ]

  const scene = api.services.find('cutscene:talk')
  return (
    <ui.Dialogue
      speaker={speaker}
      {...line}
      typeSpeed={deps.typeSpeed}
      onBlip={out ? undefined : (i, s) => (voiceBlip(api, deps.voicePitch, i, s), scene?.letter(i, s))}
      onTyping={out ? undefined : (on) => scene?.typing(on)}
      onLine={out ? undefined : (t) => scene?.line(t)}
    >
      <ui.Choices items={choices} />
    </ui.Dialogue>
  )
}
