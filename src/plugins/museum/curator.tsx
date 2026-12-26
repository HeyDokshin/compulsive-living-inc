/**
 * Talking to the curator: her lines (registry `museum:dialogue`) type out with a soft babble, then
 * a few choices — donate, identify a fossil, how's the museum, bye. With the festival stories
 * (plugin `festivals`) she also keeps past festivals: one that was missed is played from memory.
 */
import { t, ui, useState, voiceBlip, type Entity, type PluginApi, type RegistryEntry } from '@sdk'
import type { ArchiveEntryDef } from './archive'
import { EXTRA_HALLS, type ThematicExhibitDef } from './exhibits'
import { WINGS } from './halls'
import type { KeepsakeDef } from './keepsakes'
import { activeStepOf, type ResearchChainDef, type ResearchState } from './research'

export interface DialogueDef extends RegistryEntry {
  lines: string[]
}

export interface CuratorDeps {
  api: PluginApi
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
  hasKeepsake: (id: string) => boolean
  claimKeepsake: (actor: Entity, k: KeepsakeDef) => 'given' | 'had' | 'locked' | 'full'
  enterHall: (actor: Entity, hallId: string) => void
  unknownFossil: string
  setTalking: (on: boolean) => void
  /** Seconds per character while typing, and the babble pitch. */
  typeSpeed: number
  voicePitch: number
}

/** Fill {name} style placeholders. */
export function fill(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)).replace(/\s+$/, '')
}

export function Curator({ deps }: { deps: CuratorDeps }) {
  const { api } = deps
  const inv = api.services.get('items:inventory')
  const catalog = api.services.get('collection:catalog')
  inv.version.value
  deps.archiveVersion()
  deps.exhibitVersion()
  deps.researchVersion()
  const actor = api.entities.player()
  const say = (topic: string, vars: Record<string, string | number> = {}) => {
    const lines = api.registry('museum:dialogue').get(`museum:${topic}`)?.lines ?? ['…']
    return fill(t(lines[Math.floor(Math.random() * lines.length)]!), vars)
  }
  const [line, setText] = ui.useLine(() => {
    const first = !deps.met()
    deps.meet()
    return say(first ? 'greet_first' : 'greet')
  })
  const [mode, setMode] = useState<'talk' | 'donate' | 'archive' | 'halls' | 'research' | 'festivals'>('talk')
  const [hall, setHall] = useState<string>(WINGS[0]!.id)

  if (!actor) return null
  const pocket = inv.of(actor)?.slots ?? []
  const candidates = [...new Set(pocket.filter((s) => s && catalog.get(s.id) && !deps.donated(s.id)).map((s) => s!.id))]
  const unknown = inv.count(actor, deps.unknownFossil)
  const total = catalog.all().length
  const archive = deps.archiveEntries()
  const unlockedCount = archive.filter((e) => deps.isArchiveUnlocked(e.id)).length
  const claimableCount = archive.filter((e) => deps.isArchiveUnlocked(e.id) && !deps.isArchiveClaimed(e.id) && e.reward.bells > 0).length
  const exhibits = deps.thematicExhibits()
  const doneExhibits = exhibits.filter((e) => deps.isExhibitComplete(e.id)).length
  const claimableExhibits = exhibits.filter((e) => deps.isExhibitComplete(e.id) && !deps.isExhibitClaimed(e.id) && e.reward.bells > 0).length
  const chains = deps.researchChains()
  const rState = deps.researchState()
  const totalSteps = chains.reduce((n, c) => n + c.steps.length, 0)
  const doneSteps = chains.reduce((n, c) => n + c.steps.filter((s) => s.id in rState.completedSteps).length, 0)
  const claimableSteps = chains.reduce(
    (n, c) => n + c.steps.filter((s) => s.id in rState.completedSteps && !(s.id in rState.claimedRewards) && s.reward.bells > 0).length,
    0,
  )

  const progressOf = (ex: ThematicExhibitDef) => {
    const missing = ex.speciesIds.filter((id) => !deps.donated(id))
    const shown = t('mus.shown', { n: ex.speciesIds.length - missing.length, of: ex.speciesIds.length })
    return missing.length ? `${shown}. ${t('mus.missing', { names: missing.map((id) => t(catalog.get(id)?.name ?? id)).join(', ') })}` : shown
  }
  const keepsakes = deps.keepsakes()
  const waiting = (of: KeepsakeDef[]) => of.filter((k) => !deps.hasKeepsake(k.id)).length
  const isHallKeepsake = (k: KeepsakeDef) => EXTRA_HALLS.some((h) => h.id === k.goal)
  const claimableHalls = claimableExhibits + waiting(keepsakes.filter(isHallKeepsake))
  const claimableResearch = claimableSteps + waiting(keepsakes.filter((k) => !isHallKeepsake(k)))
  const keepsakeRows = (which: (k: KeepsakeDef) => boolean) =>
    keepsakes.filter(which).map((k) => {
      const name = t(api.registry('items').get(k.item)?.name ?? k.item)
      const had = deps.hasKeepsake(k.id)
      const take = () => {
        const res = deps.claimKeepsake(actor, k)
        if (res === 'given') setText(t('mus.keep_given', { name }))
        else if (res === 'full') setText(t('mus.keep_full'))
      }
      return (
        <ui.Field key={k.id} group icon={<ui.AsyncIcon src={api.ui.itemIcon(k.item)} size={44} />} label={t('mus.keep', { name })}>
          <ui.Button secondary={had} disabled={had} onClick={take}>
            {had ? t('mus.keep_had') : t('mus.keep_take')}
          </ui.Button>
        </ui.Field>
      )
    })

  // stories of neighbours who moved away go on by letter: the archive keeps the letters
  const letters = api.services.find('stories:archive')?.waiting() ?? 0

  // past festivals: only with the festival stories, and only when there is one to tell of
  const stories = api.services.find('festivals:arcs') ?? null
  const festivals = stories?.list() ?? []
  const remembered = stories?.active()
  const festivalRows = festivals.map((f) => {
    const def = api.findRegistry('festivals:arcs')?.get(f.id)
    const step = remembered?.arc === f.id && f.state === 'memory' ? remembered.step : null
    const need = step && stories!.wanted(f.id)
    const reads = step?.memory?.track === 'visit' && step.memory.params?.place === 'museum'
    const about =
      f.state === 'finished' && def
        ? [def.parts.prep, def.parts.evening, def.parts.after].map((p) => t(p.title)).join(' → ')
        : step
          ? t(step.memory?.title ?? step.title, { count: step.memory?.count ?? step.count })
          : f.state === 'memory'
            ? t('fest.memory.wait')
            : undefined
    const play = () => setText(stories!.remember(f.id) ? `${t('fest.memory.begin', { name: f.name })} ${def ? t(def.memoryNote) : ''}` : t('fest.memory.no'))
    const give = () => {
      const given = stories!.deliver(f.id)
      setText(given > 0 ? t('fest.memory.given', { what: need!.what, count: given }) : t('fest.memory.short', { what: need!.what, count: need!.left }))
    }
    const read = () => {
      const note = step!.memory?.note
      stories!.track('visit', 1, (p) => p.place === 'museum')
      setText(note ? t(note) : t('fest.memory.read.done'))
    }
    return (
      <ui.Field
        key={f.id}
        group
        icon={<ui.Icon name={f.state === 'finished' ? 'check' : 'lantern'} size={32} />}
        label={t('fest.memory.row', { name: f.name, year: f.year, state: t(`fest.memory.state.${f.state}`) })}
        hint={about}
      >
        {(f.state === 'missed' || f.state === 'never') && <ui.Button onClick={play}>{t('fest.memory.play')}</ui.Button>}
        {need && <ui.Button onClick={give}>{t('fest.memory.give', { what: need.what, count: need.left })}</ui.Button>}
        {reads && <ui.Button onClick={read}>{t('fest.memory.read')}</ui.Button>}
      </ui.Field>
    )
  })

  /** To a page of the desk, with her word about it. */
  const turnTo = (page: typeof mode, words: string) => () => {
    setMode(page)
    setText(words)
  }
  const assess = () => {
    const id = deps.identify(actor)
    const s = id ? catalog.get(id) : undefined
    if (s) setText(`${say('assess', { name: t(s.name), description: t(s.description ?? '') })}${deps.donated(s.id) ? ' ' + say('assess_dup') : ''}`)
  }
  const howIsIt = () => {
    const count = deps.donatedCount()
    if (count >= total) return setText(say('complete'))
    const fresh = (['fish', 'bug'] as const).some((k) => catalog.available(k).some((s) => !deps.donated(s.id)))
    setText(`${say('progress', { count, total })} ${say(fresh ? 'hint_new' : 'hint_none')}`)
  }
  const more = (n: number) => (n ? ` · +${n}` : '')
  const choices: Array<ui.Answer | false> =
    mode !== 'talk'
      ? [[t('Назад'), turnTo('talk', say('greet')), 'left']]
      : [
          [t('Подарить находку'), () => (candidates.length ? turnTo('donate', say('pick'))() : setText(say('nothing'))), 'gift'],
          api.ui.hasWindow('workshops:gallery') && [t('Выставки мастерских'), () => api.ui.open('workshops:gallery'), 'brush'],
          archive.length > 0 && [
            t('Архив памяти ({unlockedCount}/{length}{v})', { unlockedCount, length: archive.length, v: more(claimableCount) }),
            turnTo('archive', say('archive_intro')),
            'scroll',
          ],
          festivals.length > 0 && [t('fest.memory.tab'), turnTo('festivals', t('fest.memory.intro')), 'lantern'],
          exhibits.length > 0 && [
            t('Залы и экспозиции ({doneExhibits}/{length}{v})', { doneExhibits, length: exhibits.length, v: more(claimableHalls) }),
            turnTo('halls', t('Выберите зал для прогулки или заберите награды за готовые экспозиции.')),
            'museum',
          ],
          chains.length > 0 && [
            t('Исследования ({doneSteps}/{totalSteps}{v})', { doneSteps, totalSteps, v: more(claimableResearch) }),
            turnTo('research', t('Три независимые исследовательские цепочки раскрывают прошлое острова и открывают 12 архивных артефактов.')),
            'search',
          ],
          unknown > 0 && [t('Оценить окаменелость ({unknown})', { unknown }), assess, 'fossil'],
          [t('Как дела у музея?'), howIsIt, 'speech'],
          [t('Пока!'), () => api.ui.close(), 'hand'],
        ]

  const scene = api.services.find('cutscene:talk')
  return (
    <ui.Dialogue
      speaker={t('Мира, смотрительница')}
      {...line}
      typeSpeed={deps.typeSpeed}
      onBlip={(i, s) => (voiceBlip(api, deps.voicePitch, i, s), scene?.letter(i, s))}
      onTyping={(on) => (deps.setTalking(on), scene?.typing(on))}
      onLine={(t) => scene?.line(t)}
    >
      {mode === 'donate' && (
        <ui.Under>
          <ui.Grid columns={7}>
            {candidates.map((id) => (
              <ui.ItemSlot
                key={id}
                icon={api.ui.itemIcon(id)}
                title={t(catalog.get(id)?.name ?? id)}
                onClick={() => {
                  const s = catalog.get(id)
                  const res = s ? deps.donate(actor, id) : { ok: false, unlocked: [] }
                  if (!s || !res.ok) return
                  const base = say('thanks', { name: t(s.name), description: t(s.description ?? '') })
                  const note = res.unlocked.length ? ` ${say('archive_unlocked', { title: t(res.unlocked[0]!.title) })}` : ''
                  setText(`${base}${note}`)
                  if (candidates.length <= 1) setMode('talk')
                }}
              />
            ))}
          </ui.Grid>
        </ui.Under>
      )}
      {mode === 'archive' && (
        <ui.Under>
          {letters > 0 && (
            <ui.Field group icon={<ui.Icon name="letter" size={32} />} label={t('museum.letters', { n: letters })}>
              <ui.Button onClick={() => api.services.find('stories:archive')?.open()}>{t('museum.letters.open')}</ui.Button>
            </ui.Field>
          )}
          {archive.map((entry) => {
            const unlocked = deps.isArchiveUnlocked(entry.id)
            const claimed = deps.isArchiveClaimed(entry.id)
            const claim = () => {
              if (deps.claimArchive(entry.id).claimed) setText(say('archive_claimed', { title: t(entry.title) }))
            }
            return (
              <ui.Field
                key={entry.id}
                group
                icon={unlocked ? <ui.AsyncIcon src={api.ui.itemIcon(entry.speciesId)} size={44} /> : <ui.Icon name="lock" size={28} />}
                label={unlocked ? t(entry.title) : t('Неоткрытая страница архива')}
                hint={unlocked ? t(entry.curatorNote) : t('Нужен экспонат: {v}', { v: t(catalog.get(entry.speciesId)?.name ?? entry.speciesId) })}
              >
                {unlocked && entry.reward.bells > 0 && (
                  <ui.Button secondary={claimed} disabled={claimed} onClick={claim}>
                    {claimed ? t('Награда получена') : t('Забрать +{bells} 🪙', { bells: entry.reward.bells })}
                  </ui.Button>
                )}
              </ui.Field>
            )
          })}
        </ui.Under>
      )}
      {mode === 'festivals' && <ui.Under>{festivalRows}</ui.Under>}
      {mode === 'halls' && (
        <ui.Under>
          <ui.Tiles label={t('Залы')} width={150} columns={3}>
            {WINGS.map((h) => (
              <ui.Tile
                key={h.id}
                icon={<ui.AnyIcon value={h.icon} size={44} />}
                name={t(h.name)}
                chosen={hall === h.id}
                dim={api.interiors.current === h.id}
                onChoose={() => setHall(h.id)}
                onUse={() => api.interiors.current !== h.id && deps.enterHall(actor, h.id)}
              />
            ))}
          </ui.Tiles>
          {keepsakeRows(isHallKeepsake)}
          {exhibits.map((ex) => {
            const complete = deps.isExhibitComplete(ex.id)
            const claimed = deps.isExhibitClaimed(ex.id)
            const claim = () => {
              const res = deps.claimExhibit(ex.id)
              if (res.claimed) setText(t('Награда за экспозицию «{title}» выдана (+{bells} 🪙)!', { title: t(ex.title), bells: res.bells }))
            }
            return (
              <ui.Field
                key={ex.id}
                group
                icon={<ui.Icon name={complete ? 'medal' : 'museum'} size={32} />}
                label={t(ex.title)}
                hint={
                  <>
                    {t(ex.curatorText)}
                    <br />
                    {progressOf(ex)}
                  </>
                }
              >
                {complete && ex.reward.bells > 0 && (
                  <ui.Button secondary={claimed} disabled={claimed} onClick={claim}>
                    {claimed ? t('Получено') : `+${ex.reward.bells} 🪙`}
                  </ui.Button>
                )}
              </ui.Field>
            )
          })}
        </ui.Under>
      )}
      {mode === 'research' && (
        <ui.Under>
          {keepsakeRows((k) => !isHallKeepsake(k))}
          {chains.map((chain) => {
            const active = activeStepOf(rState, chain)
            const done = chain.steps.filter((s) => s.id in rState.completedSteps).length
            const found = chain.artifacts.filter((a) => a.id in rState.unlockedArtifacts)
            const claimable = chain.steps.find((s) => s.id in rState.completedSteps && !(s.id in rState.claimedRewards) && s.reward.bells > 0)
            const claim = () => {
              const res = deps.claimResearch(claimable!.id)
              if (res.claimed) setText(t('Награда за этап «{title}» получена (+{bells} 🪙)!', { title: t(claimable!.title), bells: res.bells }))
            }
            return (
              <ui.Field
                key={chain.id}
                group
                icon={<ui.Icon name={active ? 'search' : 'medal'} size={32} />}
                label={`${t(chain.title)} (${done}/${chain.steps.length} ${t('· артефакты')} ${found.length}/${chain.artifacts.length})`}
                hint={
                  <>
                    {active ? `${t(active.title)}: ${t(active.description)}` : t('Цепочка завершена!')}
                    {found.map((a) => (
                      <span key={a.id} style={{ display: 'block', marginTop: '4px' }}>
                        <b>{t(a.title)}.</b> {t(a.lore)}
                      </span>
                    ))}
                  </>
                }
              >
                {claimable && <ui.Button onClick={claim}>+{claimable.reward.bells} 🪙</ui.Button>}
              </ui.Field>
            )
          })}
        </ui.Under>
      )}
      <ui.Choices items={choices} />
    </ui.Dialogue>
  )
}
