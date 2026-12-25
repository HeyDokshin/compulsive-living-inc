import { useEffect, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import type { Game } from '../Game'
import { t as tr } from '../i18n/i18n'
import type { SaveMeta } from '../save/format'
import logo from '../ui/assets/logo.webp'
import { Button } from '../ui/components'
import { waveEdge } from '../ui/waveEdge'
import { GAME_VERSION } from '../version'
import { MAX_NAME, cleanName, parseSeed } from './names'
import { ModsTab } from './ModsTab'
import { SavesTab, fmtTime } from './SavesTab'
import { ISLAND_SLOT, backupName } from './oneIsland'
import { downloadFile } from '../ui/files'
import { install, installOffer } from './install'
import { DEFAULT_ISLAND } from './SessionManager'
import { SettingsTab } from './SettingsTab'

const TITLE_KEYS = { main: '', new: 'menu.newIsland', islands: 'menu.islands', mods: 'menu.mods', settings: 'menu.settings' } as const

/** The title screen: logo and menu on the left, the chosen page as a panel beside it. */
export function TitleScreen({ game }: { game: Game }) {
  const t = game.title
  const view = t.view.value
  const [metas, setMetas] = useState<SaveMeta[] | null>(null)
  useEffect(() => {
    game.sessions.storage.list().then(setMetas, () => setMetas([]))
  }, [view, game])
  const latest = metas?.find((m) => m.slot === ISLAND_SLOT)
  const go = (v: typeof view) => () => (t.view.value = t.view.value === v ? 'main' : v)

  return (
    <div class="cl-title" style={t.busy.value ? { backgroundColor: '#d9ede3' } : undefined}>
      <div class="cl-title-side">
        <h1 class="cl-title-logo">
          <img src={logo} alt="Compulsive Living" width={1200} height={570} draggable={false} />
        </h1>
        {t.busy.value ? (
          <div class="cl-title-busy">
            <span class="cl-title-dots">
              <i />
              <i />
              <i />
            </span>
            {t.busy.value}
          </div>
        ) : (
          <div class="cl-title-menu">
            {latest && (
              <button class="cl-title-btn main" onClick={() => void t.resume()}>
                {tr('menu.continue')}
                <small>{[latest.name, latest.player, fmtTime(latest.playTime)].filter(Boolean).join(' · ')}</small>
              </button>
            )}
            {metas && (
              <button class={`cl-title-btn${latest ? '' : ' main'}${view === 'new' ? ' on' : ''}`} onClick={go('new')}>
                {tr('menu.newIsland')}
              </button>
            )}
            <button class={`cl-title-btn${view === 'islands' ? ' on' : ''}`} onClick={go('islands')}>
              {tr('menu.islands')}
            </button>
            <button class={`cl-title-btn${view === 'mods' ? ' on' : ''}`} onClick={go('mods')}>
              {tr('menu.mods')}
              {game.mods.list().some((m) => m.enabled && m.errors.length) ? ' ⚠️' : ''}
            </button>
            <button class={`cl-title-btn${view === 'settings' ? ' on' : ''}`} onClick={go('settings')}>
              {tr('menu.settings')}
            </button>
            {installOffer.value && (
              <button class="cl-title-btn" onClick={() => void install()}>
                Установить игру
                <small>как приложение, играть и без сети</small>
              </button>
            )}
          </div>
        )}
        {game.mods.safeMode && <div class="cl-pill">Прошлый запуск с модами не завершился — сейчас они выключены. Проверьте раздел «Моды».</div>}
        {t.note.value && <div class="cl-pill">{t.note.value}</div>}
      </div>
      {!t.busy.value && view !== 'main' && (
        <div class="cl-window cl-title-panel" ref={waveEdge} data-pattern="leaves" role="dialog">
          <div class="cl-window-title">
            <span>{TITLE_KEYS[view] ? tr(TITLE_KEYS[view]) : ''}</span>
            <button class="cl-close" aria-label={tr('Закрыть')} onClick={() => (t.view.value = 'main')}>
              ×
            </button>
          </div>
          <div class="cl-window-body">
            {view === 'new' && <NewIsland game={game} metas={metas ?? []} />}
            {view === 'islands' && <SavesTab game={game} onTitle />}
            {view === 'mods' && <ModsTab game={game} />}
            {view === 'settings' && <SettingsTab game={game} />}
          </div>
        </div>
      )}
      <div class="cl-title-version">v{GAME_VERSION}</div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ComponentChildren }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
      <span style={{ fontWeight: 800, fontSize: '14px' }}>{label}</span>
      {children}
      {hint && <span style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>{hint}</span>}
    </label>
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
      class="cl-window-layout cl-title-form"
      onSubmit={(e) => {
        e.preventDefault()
        create()
      }}
    >
      <div class="cl-window-scroll" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Field label="Как назовём остров?">
          <input class="cl-input" maxLength={MAX_NAME} value={island} placeholder={DEFAULT_ISLAND} onInput={(e) => setIsland(value(e))} />
        </Field>
        <Field label="Как вас зовут?" hint="Так вас будут звать соседи.">
          <input class="cl-input" maxLength={MAX_NAME} value={player} placeholder="Ваше имя" onInput={(e) => setPlayer(value(e))} />
        </Field>
        <details>
          <summary tabIndex={0}>Дополнительные настройки</summary>
          <Field label="Код острова" hint="Оставьте пустым для случайного острова. Тот же код создаёт остров той же формы.">
            <input class="cl-input" maxLength={40} value={seed} placeholder="случайный" onInput={(e) => setSeed(value(e))} />
          </Field>
        </details>
        {old && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', color: '#c96f4a', fontWeight: 700 }}>
            <span>{sure ? tr('newIsland.sure', { name: old.name }) : tr('newIsland.replaces', { name: old.name })}</span>
            <span>
              <Button secondary onClick={() => void backup()}>
                {tr('island.download')}
              </Button>
            </span>
          </div>
        )}
      </div>
      <div class="cl-window-actions" style={{ justifyContent: 'flex-end' }}>
        {sure && (
          <Button secondary onClick={() => setSure(false)}>
            Нет
          </Button>
        )}
        <button type="submit" class="cl-btn">
          {sure ? tr('newIsland.yes') : tr('newIsland.go')}
        </button>
      </div>
    </form>
  )
}
