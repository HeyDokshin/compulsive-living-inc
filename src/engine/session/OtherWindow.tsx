import { useState } from 'preact/hooks'
import type { Game } from '../Game'
import { t } from '../i18n/i18n'
import type { SaveMeta } from '../save/format'
import { Button } from '../ui/components'
import { downloadFile } from '../ui/files'
import { fmtDate, fmtTime } from './SavesTab'
import { backupName } from './oneIsland'

/**
 * Over everything, when another window has stored its island in the place of the one played here: this window saves
 * nothing any more. The player takes the stored island, and may keep what was played here as a file first.
 */
export function OtherWindow({ game, other }: { game: Game; other: SaveMeta }) {
  const sm = game.sessions
  const [note, setNote] = useState('')
  const download = () => {
    try {
      downloadFile(backupName({ name: sm.session.name, savedAt: Date.now() }), sm.exportPlayed(), 'application/json')
      setNote(t('island.downloaded'))
    } catch (e) {
      setNote(t('island.error', { msg: e instanceof Error ? e.message : String(e) }))
    }
  }
  const take = () => {
    game.title.show() // it says the island is on its way, and what went wrong if it did not come
    void game.title.load()
  }
  return (
    <div class="cl-title" style={{ background: 'rgba(78, 56, 44, .45)' }}>
      <div class="cl-window" style={{ margin: 'auto', maxWidth: '480px' }} role="alertdialog" aria-label={t('otherWindow.title')}>
        <div class="cl-window-title">{t('otherWindow.title')}</div>
        <div class="cl-window-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>{t('otherWindow.stored', { name: other.name, date: fmtDate(other.savedAt), time: fmtTime(other.playTime) })}</div>
          <div>{t('otherWindow.here')}</div>
          {note && <div style={{ color: 'var(--ui-text-soft)', fontSize: '13px' }}>{note}</div>}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <Button secondary onClick={download}>
              {t('otherWindow.download')}
            </Button>
            <Button onClick={take}>{t('otherWindow.load')}</Button>
          </div>
        </div>
      </div>
    </div>
  )
}
