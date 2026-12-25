/**
 * Talking to the curator: her lines (registry `museum:dialogue`) type out with a soft babble, then
 * a few choices — donate, identify a fossil, how's the museum, bye. With the festival stories
 * (plugin `festivals`) she also keeps past festivals: one that was missed is played from memory.
 */
import { t, ui, useState, voiceBlip, type Entity, type PluginApi, type RegistryEntry } from '@sdk'
import type { ArchiveEntryDef } from './archive'
import { EXTRA_HALLS, type ThematicExhibitDef } from './exhibits'
import { HALL_ID } from './interior'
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
      return (
        <div
          key={k.id}
          style={{
            padding: '6px 10px',
            borderRadius: '8px',
            background: 'rgba(255,236,190,0.8)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <div style={{ fontWeight: 700 }}>🎁 {t('mus.keep', { name })}</div>
          <button
            type="button"
            disabled={had}
            onClick={() => {
              const res = deps.claimKeepsake(actor, k)
              if (res === 'given') setText(t('mus.keep_given', { name }))
              else if (res === 'full') setText(t('mus.keep_full'))
            }}
            style={{ whiteSpace: 'nowrap', padding: '5px 9px', borderRadius: '8px', opacity: had ? 0.6 : 1 }}
          >
            {had ? t('mus.keep_had') : t('mus.keep_take')}
          </button>
        </div>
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
    const act = { whiteSpace: 'nowrap', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer' }
    return (
      <div
        key={f.id}
        style={{
          padding: '8px 10px',
          borderRadius: '10px',
          background: 'rgba(255,250,240,0.72)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
        }}
      >
        <div>
          <div style={{ fontWeight: 700 }}>{t('fest.memory.row', { name: f.name, year: f.year, state: t(`fest.memory.state.${f.state}`) })}</div>
          {f.state === 'finished' && def && (
            <div style={{ fontSize: '0.84em', opacity: 0.85 }}>{[def.parts.prep, def.parts.evening, def.parts.after].map((p) => t(p.title)).join(' → ')}</div>
          )}
          {step && <div style={{ fontSize: '0.84em', opacity: 0.85 }}>{t(step.memory?.title ?? step.title, { count: step.memory?.count ?? step.count })}</div>}
          {f.state === 'memory' && !step && <div style={{ fontSize: '0.84em', opacity: 0.85 }}>{t('fest.memory.wait')}</div>}
        </div>
        {(f.state === 'missed' || f.state === 'never') && (
          <button
            type="button"
            onClick={() =>
              setText(stories!.remember(f.id) ? `${t('fest.memory.begin', { name: f.name })} ${def ? t(def.memoryNote) : ''}` : t('fest.memory.no'))
            }
            style={act}
          >
            {t('fest.memory.play')}
          </button>
        )}
        {need && (
          <button
            type="button"
            onClick={() => {
              const given = stories!.deliver(f.id)
              setText(given > 0 ? t('fest.memory.given', { what: need.what, count: given }) : t('fest.memory.short', { what: need.what, count: need.left }))
            }}
            style={act}
          >
            {t('fest.memory.give', { what: need.what, count: need.left })}
          </button>
        )}
        {reads && (
          <button
            type="button"
            onClick={() => {
              const note = step.memory?.note
              stories!.track('visit', 1, (p) => p.place === 'museum')
              setText(note ? t(note) : t('fest.memory.read.done'))
            }}
            style={act}
          >
            {t('fest.memory.read')}
          </button>
        )}
      </div>
    )
  })

  const choices: Array<[string, () => void]> =
    mode === 'donate' || mode === 'archive' || mode === 'halls' || mode === 'research' || mode === 'festivals'
      ? [[t('Назад'), () => (setMode('talk'), setText(say('greet')))]]
      : [
          [
            t('Подарить находку'),
            () => {
              if (!candidates.length) return setText(say('nothing'))
              setMode('donate')
              setText(say('pick'))
            },
          ],
          ...(api.ui.hasWindow('workshops:gallery') ? [[t('Выставки мастерских'), () => api.ui.open('workshops:gallery')] as [string, () => void]] : []),
          ...(archive.length
            ? ([
                [
                  t('Архив памяти ({unlockedCount}/{length}{v})', { unlockedCount, length: archive.length, v: claimableCount ? ` · +${claimableCount}` : '' }),
                  () => {
                    setMode('archive')
                    setText(say('archive_intro'))
                  },
                ],
              ] as Array<[string, () => void]>)
            : []),
          ...(festivals.length
            ? ([
                [
                  t('fest.memory.tab'),
                  () => {
                    setMode('festivals')
                    setText(t('fest.memory.intro'))
                  },
                ],
              ] as Array<[string, () => void]>)
            : []),
          ...(exhibits.length
            ? ([
                [
                  t('Залы и экспозиции ({doneExhibits}/{length}{v})', {
                    doneExhibits,
                    length: exhibits.length,
                    v: claimableHalls ? ` · +${claimableHalls}` : '',
                  }),
                  () => {
                    setMode('halls')
                    setText(t('Выберите зал для прогулки или заберите награды за готовые экспозиции.'))
                  },
                ],
              ] as Array<[string, () => void]>)
            : []),
          ...(chains.length
            ? ([
                [
                  t('Исследования ({doneSteps}/{totalSteps}{v})', { doneSteps, totalSteps, v: claimableResearch ? ` · +${claimableResearch}` : '' }),
                  () => {
                    setMode('research')
                    setText(t('Три независимые исследовательские цепочки раскрывают прошлое острова и открывают 12 архивных артефактов.'))
                  },
                ],
              ] as Array<[string, () => void]>)
            : []),
          ...(unknown
            ? ([
                [
                  t('Оценить окаменелость ({unknown})', { unknown }),
                  () => {
                    const id = deps.identify(actor)
                    const s = id ? catalog.get(id) : undefined
                    if (!s) return
                    setText(`${say('assess', { name: t(s.name), description: t(s.description ?? '') })}${deps.donated(s.id) ? ' ' + say('assess_dup') : ''}`)
                  },
                ],
              ] as Array<[string, () => void]>)
            : []),
          [
            t('Как дела у музея?'),
            () => {
              const count = deps.donatedCount()
              if (count >= total) return setText(say('complete'))
              const fresh = (['fish', 'bug'] as const).some((k) => catalog.available(k).some((s) => !deps.donated(s.id)))
              setText(`${say('progress', { count, total })} ${say(fresh ? 'hint_new' : 'hint_none')}`)
            },
          ],
          [t('Пока!'), () => api.ui.close()],
        ]

  const scene = api.services.find('cutscene:talk')
  return (
    <div style={{ width: 'min(560px, 88vw)' }}>
      <ui.Dialogue
        speaker={t('Мира, смотрительница')}
        {...line}
        typeSpeed={deps.typeSpeed}
        onBlip={(i, s) => (voiceBlip(api, deps.voicePitch, i, s), scene?.letter(i, s))}
        onTyping={(on) => (deps.setTalking(on), scene?.typing(on))}
        onLine={(t) => scene?.line(t)}
      >
        {mode === 'donate' && (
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
        )}
        {mode === 'archive' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '8px 0', maxHeight: '220px', overflowY: 'auto' }}>
            {letters > 0 && (
              <div
                style={{ display: 'flex', gap: '8px', alignItems: 'center', padding: '8px 10px', borderRadius: '10px', background: 'rgba(255,250,240,0.72)' }}
              >
                <div style={{ flex: 1 }}>✉ {t('museum.letters', { n: letters })}</div>
                <button
                  type="button"
                  onClick={() => api.services.find('stories:archive')?.open()}
                  style={{ whiteSpace: 'nowrap', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer' }}
                >
                  {t('museum.letters.open')}
                </button>
              </div>
            )}
            {archive.map((entry) => {
              const unlocked = deps.isArchiveUnlocked(entry.id)
              const claimed = deps.isArchiveClaimed(entry.id)
              const species = catalog.get(entry.speciesId)
              return (
                <div
                  key={entry.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: '10px',
                    background: unlocked ? 'rgba(255,250,240,0.72)' : 'rgba(40,32,24,0.08)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>{unlocked ? t(entry.title) : t('Неоткрытая страница архива')}</div>
                    <div style={{ fontSize: '0.88em', opacity: 0.85 }}>
                      {unlocked ? t(entry.curatorNote) : t('Нужен экспонат: {v}', { v: t(species?.name ?? entry.speciesId) })}
                    </div>
                  </div>
                  {unlocked && entry.reward.bells > 0 && (
                    <button
                      type="button"
                      disabled={claimed}
                      onClick={() => {
                        const res = deps.claimArchive(entry.id)
                        if (res.claimed) setText(say('archive_claimed', { title: t(entry.title) }))
                      }}
                      style={{
                        whiteSpace: 'nowrap',
                        padding: '6px 10px',
                        borderRadius: '8px',
                        cursor: claimed ? 'default' : 'pointer',
                        opacity: claimed ? 0.6 : 1,
                      }}
                    >
                      {claimed ? t('Награда получена') : t('Забрать +{bells} 🪙', { bells: entry.reward.bells })}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {mode === 'festivals' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '8px 0', maxHeight: '220px', overflowY: 'auto' }}>{festivalRows}</div>
        )}
        {mode === 'halls' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '8px 0', maxHeight: '220px', overflowY: 'auto' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {[{ id: HALL_ID, name: 'Главный зал', icon: '🏛️' }, ...EXTRA_HALLS].map((h) => (
                <button
                  key={h.id}
                  type="button"
                  disabled={api.interiors.current === h.id}
                  onClick={() => deps.enterHall(actor, h.id)}
                  style={{ padding: '6px 10px', borderRadius: '8px', cursor: api.interiors.current === h.id ? 'default' : 'pointer' }}
                >
                  {h.icon} {t(h.name)}
                </button>
              ))}
            </div>
            {keepsakeRows(isHallKeepsake)}
            {exhibits.map((ex) => {
              const complete = deps.isExhibitComplete(ex.id)
              const claimed = deps.isExhibitClaimed(ex.id)
              return (
                <div
                  key={ex.id}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '8px',
                    background: complete ? 'rgba(255,250,240,0.72)' : 'rgba(40,32,24,0.08)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>{t(ex.title)}</div>
                    <div style={{ fontSize: '0.84em', opacity: 0.85 }}>{t(ex.curatorText)}</div>
                    <div style={{ fontSize: '0.84em', opacity: 0.85 }}>{progressOf(ex)}</div>
                  </div>
                  {complete && ex.reward.bells > 0 && (
                    <button
                      type="button"
                      disabled={claimed}
                      onClick={() => {
                        const res = deps.claimExhibit(ex.id)
                        if (res.claimed) setText(t('Награда за экспозицию «{title}» выдана (+{bells} 🪙)!', { title: t(ex.title), bells: res.bells }))
                      }}
                      style={{ whiteSpace: 'nowrap', padding: '5px 9px', borderRadius: '8px', opacity: claimed ? 0.6 : 1 }}
                    >
                      {claimed ? t('Получено') : `+${ex.reward.bells} 🪙`}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {mode === 'research' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '8px 0', maxHeight: '220px', overflowY: 'auto' }}>
            {keepsakeRows((k) => !isHallKeepsake(k))}
            {chains.map((chain) => {
              const active = activeStepOf(rState, chain)
              const done = chain.steps.filter((s) => s.id in rState.completedSteps).length
              const arts = chain.artifacts.filter((a) => a.id in rState.unlockedArtifacts).length
              const claimable = chain.steps.find((s) => s.id in rState.completedSteps && !(s.id in rState.claimedRewards) && s.reward.bells > 0)
              return (
                <div
                  key={chain.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: '10px',
                    background: 'rgba(255,250,240,0.72)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {t(chain.title)} ({done}/{chain.steps.length} {t('· артефакты')} {arts}/{chain.artifacts.length})
                    </div>
                    <div style={{ fontSize: '0.84em', opacity: 0.85 }}>{active ? `${t(active.title)}: ${t(active.description)}` : t('Цепочка завершена!')}</div>
                    {chain.artifacts
                      .filter((a) => a.id in rState.unlockedArtifacts)
                      .map((a) => (
                        <div key={a.id} style={{ fontSize: '0.84em', marginTop: '4px' }}>
                          <b>{t(a.title)}.</b> {t(a.lore)}
                        </div>
                      ))}
                  </div>
                  {claimable && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = deps.claimResearch(claimable.id)
                        if (res.claimed) setText(t('Награда за этап «{title}» получена (+{bells} 🪙)!', { title: t(claimable.title), bells: res.bells }))
                      }}
                      style={{ whiteSpace: 'nowrap', padding: '5px 9px', borderRadius: '8px', cursor: 'pointer' }}
                    >
                      +{claimable.reward.bells} 🪙
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <ui.Choices items={choices} />
      </ui.Dialogue>
    </div>
  )
}
