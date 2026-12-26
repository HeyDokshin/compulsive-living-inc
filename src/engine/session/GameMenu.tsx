import { useState } from 'preact/hooks'
import type { Game } from '../Game'
import { t as tr } from '../i18n/i18n'
import { Button, Tabs } from '../ui/components'
import { SavesTab } from './SavesTab'
import { SettingsTab } from './SettingsTab'

const TABS = [
  { id: 'saves', key: 'menu.islands' },
  { id: 'settings', key: 'menu.settings' },
] as const

/** Esc menu with tabs. */
export function GameMenu({ game }: { game: Game }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('saves')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: 'min(640px, 84vw)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <Tabs label={tr('Меню')}>
          {TABS.map((item) => (
            <Button key={item.id} tab secondary={tab !== item.id} onClick={() => setTab(item.id)}>
              {tr(item.key)}
            </Button>
          ))}
        </Tabs>
        <div data-pad-last style={{ display: 'flex', gap: '6px' }}>
          {game.ui.inSlot('menu').map((e) => (
            <e.component key={e.key} />
          ))}
          <Button secondary onClick={() => void game.title.leaveGame()}>
            {tr('menu.title')}
          </Button>
        </div>
      </div>
      {tab === 'saves' ? <SavesTab game={game} /> : <SettingsTab game={game} />}
    </div>
  )
}
