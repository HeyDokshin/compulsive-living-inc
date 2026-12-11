import { useState } from 'preact/hooks'
import type { Game } from '../Game'
import { t as tr } from '../i18n/i18n'
import { Button } from '../ui/components'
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: 'min(600px, 84vw)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '6px', background: 'var(--ui-bg-2)', padding: '4px', borderRadius: '999px', alignSelf: 'flex-start' }}>
          {TABS.map((item) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={tab === item.id}
              class={`cl-btn${tab === item.id ? '' : ' secondary'}`}
              style={{ boxShadow: 'none', padding: '6px 16px' }}
              onClick={() => setTab(item.id)}
            >
              {tr(item.key)}
            </button>
          ))}
        </div>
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
