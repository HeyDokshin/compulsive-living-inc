import { useEffect, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { Button } from '../ui/components'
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

/**
 * Menu tab «Мой остров»: the one island — save, download a copy, replace it from a file, start a
 * new one; and, once, the islands left in the slots of older versions (download / play instead /
 * delete). On the title screen (`onTitle`) nothing is being played: play instead of save.
 */
export function SavesTab({ game, onTitle = false }: { game: Game; onTitle?: boolean }) {
  const sm = game.sessions
  const [island, setIsland] = useState<SaveMeta | null>(null)
  const [extras, setExtras] = useState<SaveMeta[]>([])
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const refresh = () => {
    void sm.island().then(setIsland)
    void sm.extras().then(setExtras)
  }
  useEffect(refresh, [])

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true)
    setConfirm(null)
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

  const replaceFromFile = async () => {
    setConfirm(null)
    const file = await pickFile('.json,application/json')
    if (!file) return
    void run(t('island.replaced'), async () => {
      await sm.replaceFromFile(await file.text())
      if (onTitle) await game.title.load()
      else await sm.load()
    })
  }

  const ask = (key: string, label: string, question: string, action: () => void) =>
    confirm === key ? (
      <span style={{ display: 'inline-flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <span style={{ fontSize: '13px', maxWidth: '260px' }}>{question}</span>
        <Button onClick={action}>{t('island.yes')}</Button>
        <Button secondary onClick={() => setConfirm(null)}>
          {t('island.no')}
        </Button>
      </span>
    ) : (
      <Button secondary disabled={busy} onClick={() => setConfirm(key)}>
        {label}
      </Button>
    )

  const card = (m: SaveMeta, current: boolean, buttons: ComponentChildren) => (
    <div
      key={m.slot}
      style={{
        background: 'var(--ui-bg-2)',
        borderRadius: '16px',
        padding: '10px 14px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '10px',
        border: current ? '2.5px solid var(--ui-accent)' : '2.5px solid transparent',
      }}
    >
      <div>
        <div style={{ fontWeight: 800, fontSize: current ? '16px' : '14px' }}>
          {m.slot === BACKUP_SLOT ? t('island.copyName', { name: plainName(m.name) }) : m.name}
        </div>
        <div style={{ color: 'var(--ui-text-soft)', fontSize: '12px' }}>
          {sm.missingMods(m).length > 0 && <div style={{ color: '#c96f4a' }}>{t('island.missingMods', { mods: sm.missingMods(m).join(', ') })}</div>}
          {[m.player, fmtDate(m.savedAt), fmtTime(m.playTime), t('island.seed', { seed: m.seed })].filter(Boolean).join(' · ')}
        </div>
      </div>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>{buttons}</div>
    </div>
  )

  const playing = !onTitle && !sm.session.demo
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
      {island ? (
        card(
          playing ? { ...island, name: sm.session.name, player: sm.session.player, playTime: sm.session.playTime } : island,
          true,
          <>
            {playing ? (
              <Button disabled={busy} onClick={() => run(t('island.saved'), () => sm.save())}>
                {t('island.save')}
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => run('', () => game.title.load())}>
                {t('island.play')}
              </Button>
            )}
            <Button secondary disabled={busy} onClick={() => download(island)}>
              {t('island.download')}
            </Button>
            {ask('replace', t('island.replace'), t('island.replaceAsk', { name: island.name }), () => void replaceFromFile())}
          </>,
        )
      ) : (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
          <span style={{ color: 'var(--ui-text-soft)', fontSize: '13px' }}>{t('island.none')}</span>
          <Button secondary disabled={busy} onClick={() => void replaceFromFile()}>
            {t('island.fromFile')}
          </Button>
        </div>
      )}

      {extras.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            <div style={{ fontWeight: 800 }}>{t('island.extras')}</div>
            <div style={{ color: 'var(--ui-text-soft)', fontSize: '12px', lineHeight: 1.45 }}>{t('island.extrasHint')}</div>
          </div>
          {extras.map((m) =>
            card(
              m,
              false,
              <>
                <Button secondary disabled={busy} onClick={() => download(m)}>
                  {t('island.download')}
                </Button>
                {ask(`swap:${m.slot}`, t('island.swap'), t('island.swapAsk', { name: island?.name ?? '' }), () =>
                  run(t('island.swapped', { name: plainName(m.name) }), async () => {
                    await sm.swapIn(m.slot)
                    if (onTitle) await game.title.load()
                    else await sm.load()
                  }),
                )}
                {ask(`del:${m.slot}`, t('island.delete'), t('island.deleteAsk'), () => run(t('island.deleted'), () => sm.storage.remove(m.slot)))}
              </>,
            ),
          )}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <span style={{ color: 'var(--ui-text-soft)', fontSize: '13px' }}>{note || (playing ? t('island.autosave') : '')}</span>
        {playing && (
          <Button secondary disabled={busy} onClick={() => void game.title.leaveGame('new')}>
            {t('menu.newIsland')}
          </Button>
        )}
      </div>
    </div>
  )
}
