import { signal } from '@preact/signals'
import { useEffect, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { Button, Empty, Field, Icon, Press, useActions, type IconName } from '../ui/components'
import { downloadFile, pickFile } from '../ui/files'
import { t } from '../i18n/i18n'
import type { Game } from '../Game'
import type { SaveMeta } from '../save/format'
import { BACKUP_SLOT, backupName, plainName } from './oneIsland'

export const fmtTime = (s: number) => {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? t('island.hours', { h, m }) : t('island.minutes', { m })
}
export const fmtDate = (ms: number) =>
  new Date(ms).toLocaleString(t('island.dateLocale'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** A question that has to be answered first. */
const asked = signal<{ question: string; yes: () => void } | null>(null)

/** A or Esc while something is asked is a no: true = it was. */
export function unask(): boolean {
  const was = !!asked.value
  asked.value = null
  return was
}

/** The answer that harms nothing has the focus from the start. */
const focusOn = (e: HTMLElement | null) => e?.querySelector('button')?.focus()

/**
 * Menu tab «Мой остров»: the one island — save, download a copy, replace it from a file, start a
 * new one; and, once, the islands left in the slots of older versions (download / play instead /
 * delete). On the title screen (`onTitle`) nothing is being played: play instead of save. `children`: more rows of the menu.
 */
export function SavesTab({ game, onTitle = false, children }: { game: Game; onTitle?: boolean; children?: ComponentChildren }) {
  const sm = game.sessions
  const [island, setIsland] = useState<SaveMeta | null | undefined>(undefined)
  const [extras, setExtras] = useState<SaveMeta[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const refresh = () => {
    // (a storage that can't be read has nothing to show; the rest of the tab is still needed)
    void sm.island().then(setIsland, () => setIsland(null))
    void sm.extras().then(setExtras, () => setExtras([]))
  }
  useEffect(refresh, [])
  useEffect(() => () => void unask(), [])
  useActions([!!asked.value && { button: 'back', label: t('island.no') }])

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true)
    unask()
    try {
      await fn()
      setNote(label)
    } catch (e) {
      setNote(t('island.error', { msg: e instanceof Error ? e.message : String(e) }))
    } finally {
      setBusy(false)
      refresh()
    }
  }

  const download = (m: SaveMeta) => run(t('island.downloaded'), async () => downloadFile(backupName(m), await sm.exportSlot(m.slot), 'application/json'))

  /** The island that is in its place now is played: under the title, which says it is on its way and what went wrong if it did not come. */
  const bring = () => {
    if (!onTitle) game.title.show()
    return game.title.load()
  }

  const replaceFromFile = async () => {
    unask()
    const file = await pickFile('.json,application/json')
    if (!file) return
    void run(t('island.replaced'), async () => {
      await sm.replaceFromFile(await file.text())
      await bring()
    })
  }

  /** Asks first, the question in the place of everything else. */
  const ask = (question: string, yes: () => void) => () => void (asked.value = { question, yes })
  const row = (icon: IconName, name: string, onPress: () => void) => (
    <Press icon={<Icon name={icon} size={30} />} name={name} disabled={busy} onPress={onPress} />
  )
  const missing = (m: SaveMeta) =>
    sm.missingMods(m).length > 0 && <p class="cl-island-missing">{t('island.missingMods', { mods: sm.missingMods(m).join(', ') })}</p>
  const about = (m: SaveMeta) => [m.player, fmtDate(m.savedAt), fmtTime(m.playTime), t('island.seed', { seed: m.seed })].filter(Boolean).join(' · ')

  const playing = !onTitle && !sm.session.demo
  const now = island && playing ? { ...island, name: sm.session.name, player: sm.session.player, playTime: sm.session.playTime } : island
  // (what can be done depends on it: rows coming in above the first would leave the choice in their middle)
  if (now === undefined) return null
  if (asked.value)
    return (
      <div class="cl-ask">
        <Icon name="island" size={72} />
        <p>{asked.value.question}</p>
        <div class="cl-foot" ref={focusOn}>
          <Button secondary onClick={unask}>
            {t('island.no')}
          </Button>
          <Button onClick={asked.value.yes}>{t('island.yes')}</Button>
        </div>
      </div>
    )
  return (
    <>
      {now && island ? (
        <div class="cl-island">
          <span class="cl-island-picture">
            <Icon name="island" size={58} />
          </span>
          <div>
            <h2>{now.name}</h2>
            <p>{about(now)}</p>
            {missing(now)}
          </div>
        </div>
      ) : (
        <Empty icon="island">{t('island.none')}</Empty>
      )}
      <div class="cl-press-grid">
        {island && playing && row('disk', t('island.save'), () => void run(t('island.saved'), () => sm.save()))}
        {island && !playing && row('boat', t('island.play'), () => void run('', () => game.title.load()))}
        {island && row('download', t('island.download'), () => void download(island))}
        {island
          ? row(
              'upload',
              t('island.replace'),
              ask(t('island.replaceAsk', { name: island.name }), () => void replaceFromFile()),
            )
          : row('upload', t('island.fromFile'), () => void replaceFromFile())}
        {playing && row('sprout', t('menu.newIsland'), () => void game.title.leaveGame('new'))}
        {children}
      </div>
      {(note || playing) && <p class="cl-note-line">{note || t('island.autosave')}</p>}

      {extras.length > 0 && (
        <>
          <h3>{t('island.extras')}</h3>
          <p class="cl-note-line">{t('island.extrasHint')}</p>
          {extras.map((m) => (
            <Field
              key={m.slot}
              group
              stack
              label={m.slot === BACKUP_SLOT ? t('island.copyName', { name: plainName(m.name) }) : m.name}
              hint={
                <>
                  {about(m)}
                  {missing(m)}
                </>
              }
            >
              <div class="cl-island-does">
                <Button
                  secondary
                  disabled={busy}
                  onClick={ask(t('island.swapAsk', { name: island?.name ?? '' }), () =>
                    run(t('island.swapped', { name: plainName(m.name) }), async () => {
                      await sm.swapIn(m.slot)
                      await bring()
                    }),
                  )}
                >
                  {t('island.swap')}
                </Button>
                <Button secondary disabled={busy} onClick={() => download(m)}>
                  {t('island.download')}
                </Button>
                <Button secondary danger disabled={busy} onClick={ask(t('island.deleteAsk'), () => run(t('island.deleted'), () => sm.removeExtra(m)))}>
                  {t('island.delete')}
                </Button>
              </div>
            </Field>
          ))}
        </>
      )}
    </>
  )
}
