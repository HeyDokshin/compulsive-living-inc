import { useState } from 'preact/hooks'
import type { Game } from '../Game'
import { t as tr } from '../i18n/i18n'
import { Button, Icon, Press, Tabs } from '../ui/components'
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
    <div class="cl-menu">
      <Tabs label={tr('Меню')}>
        {TABS.map((item) => (
          <Button key={item.id} tab secondary={tab !== item.id} onClick={() => setTab(item.id)}>
            {tr(item.key)}
          </Button>
        ))}
      </Tabs>
      {tab === 'saves' ? (
        <SavesTab game={game}>
          {game.ui.inSlot('menu').map((e) => (
            <e.component key={e.key} />
          ))}
          <Press icon={<Icon name="door" size={30} />} name={tr('menu.title')} onPress={() => void game.title.leaveGame()} />
        </SavesTab>
      ) : (
        <SettingsTab game={game} />
      )}
    </div>
  )
}
