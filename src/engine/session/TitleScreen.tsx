import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Game } from '../Game'
import { t as tr } from '../i18n/i18n'
import type { SaveMeta } from '../save/format'
import logo from '../ui/assets/logo.webp'
import { Button, Field, Foot, Icon, Press, Scroll, useGlass, type IconName } from '../ui/components'
import { Stand } from '../ui/Sheet'
import { GAME_VERSION } from '../version'
import './strings'
import { MAX_NAME, cleanName, parseSeed } from './names'
import { ModsTab } from './ModsTab'
import { SavesTab, fmtTime } from './SavesTab'
import { ISLAND_SLOT, backupName } from './oneIsland'
import { downloadFile } from '../ui/files'
import { install, installOffer } from './install'
import { DEFAULT_ISLAND } from './SessionManager'
import { SettingsTab } from './SettingsTab'

const TITLE_KEYS = { main: '', new: 'menu.newIsland', islands: 'menu.islands', mods: 'menu.mods', settings: 'menu.settings' } as const

/** The title screen: the logo and the menu on a sheet of glass, the chosen page on another beside it, the island alive behind. */
export function TitleScreen({ game }: { game: Game }) {
  const t = game.title
  const view = t.view.value
  const [metas, setMetas] = useState<SaveMeta[] | null>(null)
  useEffect(() => {
    game.sessions.storage.list().then(setMetas, () => setMetas([]))
  }, [view, game])
  const latest = metas?.find((m) => m.slot === ISLAND_SLOT)
  const go = (v: typeof view) => () => (t.view.value = t.view.value === v ? 'main' : v)

  const glass = useGlass(true)
  const page = (of: typeof view, icon: IconName, lit = false, end?: ComponentChildren) => (
    <Press icon={<Icon name={icon} size={30} />} name={tr(TITLE_KEYS[of])} lit={lit || view === of} end={end} onPress={go(of)} />
  )
  const brokenMod = game.mods.list().some((m) => m.enabled && m.errors.length)

  return (
    <div class="cl-title">
      <div class="cl-title-side">
        <h1 class="cl-title-logo">
          <img src={logo} alt="Compulsive Living" width={1200} height={570} draggable={false} />
        </h1>
        <div class="cl-title-menu cl-sheet" ref={glass}>
          {game.mods.safeMode && (
            <div class="cl-title-note">{tr('Прошлый запуск с модами не завершился — сейчас они выключены. Проверьте раздел «Моды».')}</div>
          )}
          {t.note.value && <div class="cl-title-note">{t.note.value}</div>}
          {t.busy.value ? (
            <div class="cl-title-busy" role="status">
              {t.busy.value}
              <span class="cl-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
          ) : (
            // (all at once: rows coming in above the first would leave the choice in their middle)
            metas && (
              <>
                {latest && (
                  <Press
                    tall
                    lit={view === 'main'}
                    icon={<Icon name="island" size={46} />}
                    name={tr('menu.continue')}
                    note={[latest.name, latest.player, fmtTime(latest.playTime)].filter(Boolean).join(' · ')}
                    onPress={() => void t.resume()}
                  />
                )}
                {page('new', 'sprout', !latest && view === 'main')}
                {page('islands', latest ? 'house' : 'upload')}
                {page('mods', 'puzzle', false, brokenMod && <Icon name="warning" size={24} />)}
                {page('settings', 'gear')}
                {installOffer.value && (
                  <Press
                    icon={<Icon name="download" size={30} />}
                    name={tr('Установить игру')}
                    note={tr('как приложение, играть и без сети')}
                    onPress={() => void install()}
                  />
                )}
              </>
            )
          )}
        </div>
      </div>
      {!t.busy.value && view !== 'main' && (
        <Stand key={view} size="card" title={tr(TITLE_KEYS[view])} tabs={game.ui.padTabs.value} onBack={() => (t.view.value = 'main')}>
          {view === 'new' && <NewIsland game={game} metas={metas ?? []} />}
          {view === 'islands' && <SavesTab game={game} onTitle />}
          {view === 'mods' && <ModsTab game={game} />}
          {view === 'settings' && <SettingsTab game={game} />}
        </Stand>
      )}
      <div class="cl-title-version">v{GAME_VERSION}</div>
    </div>
  )
}

/** Names and seed of a new island. It takes the place of the island there is: that asks twice and offers a copy first. */
function NewIsland({ game, metas }: { game: Game; metas: SaveMeta[] }) {
  const old = metas.find((m) => m.slot === ISLAND_SLOT)
  const [island, setIsland] = useState('')
  const [player, setPlayer] = useState('')
  const [seed, setSeed] = useState('')
  const [sure, setSure] = useState(false)
  const create = () => {
    if (old && !sure) return setSure(true)
    void game.title.create({ name: cleanName(island), player: cleanName(player), seed: parseSeed(seed) })
  }
  const backup = async () => {
    if (old) downloadFile(backupName(old), await game.sessions.exportSlot(), 'application/json')
  }
  const value = (e: Event) => (e.target as HTMLInputElement).value
  return (
    <form
      style={{ width: '440px', maxWidth: '100%' }}
      onSubmit={(e) => {
        e.preventDefault()
        create()
      }}
    >
      <Scroll>
        <Field stack label={tr('Как назовём остров?')}>
          <input class="cl-input" maxLength={MAX_NAME} value={island} placeholder={tr(DEFAULT_ISLAND)} onInput={(e) => setIsland(value(e))} />
        </Field>
        <Field stack label={tr('Как вас зовут?')} hint={tr('Так вас будут звать соседи.')}>
          <input class="cl-input" maxLength={MAX_NAME} value={player} placeholder={tr('Ваше имя')} onInput={(e) => setPlayer(value(e))} />
        </Field>
        <details>
          <summary tabIndex={0} style={{ padding: '4px 6px 10px' }}>
            {tr('Дополнительные настройки')}
          </summary>
          <Field stack label={tr('Код острова')} hint={tr('Оставьте пустым для случайного острова. Тот же код создаёт остров той же формы.')}>
            <input class="cl-input" maxLength={40} value={seed} placeholder={tr('случайный')} onInput={(e) => setSeed(value(e))} />
          </Field>
        </details>
        {old && (
          <Field group label={tr(sure ? 'newIsland.sure' : 'newIsland.replaces', { name: old.name })}>
            <Button secondary onClick={() => void backup()}>
              {tr('island.download')}
            </Button>
          </Field>
        )}
      </Scroll>
      <Foot>
        {sure && (
          <Button secondary onClick={() => setSure(false)}>
            {tr('island.no')}
          </Button>
        )}
        <button type="submit" class="cl-btn">
          {sure ? tr('newIsland.yes') : tr('newIsland.go')}
        </button>
      </Foot>
    </form>
  )
}
