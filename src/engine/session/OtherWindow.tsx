import { useState } from 'preact/hooks'
import type { Game } from '../Game'
import { t } from '../i18n/i18n'
import type { SaveMeta } from '../save/format'
import { Button, Foot, Icon } from '../ui/components'
import { Stand } from '../ui/Sheet'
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
    <div class="cl-title" data-asks="">
      <Stand size="card" role="alertdialog" title={t('otherWindow.title')}>
        <div class="cl-ask">
          <Icon name="island" size={72} />
          <p>{t('otherWindow.stored', { name: other.name, date: fmtDate(other.savedAt), time: fmtTime(other.playTime) })}</p>
          <p>{t('otherWindow.here')}</p>
          {note && <p class="cl-note-line">{note}</p>}
          <Foot>
            <Button secondary onClick={download}>
              {t('otherWindow.download')}
            </Button>
            <Button onClick={take}>{t('otherWindow.load')}</Button>
          </Foot>
        </div>
      </Stand>
    </div>
  )
}
