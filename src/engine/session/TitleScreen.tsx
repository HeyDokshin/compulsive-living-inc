import { t } from '../i18n'
import { useEffect, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import type { Game } from '../Game'
import type { SaveMeta } from '../save/format'
import { Button } from '../ui/components'
import { GAME_VERSION } from '../version'
import { MAX_NAME, cleanName, parseSeed } from './names'
import { ModsTab } from './ModsTab'
import { SavesTab, fmtTime } from './SavesTab'
import { DEFAULT_ISLAND } from './SessionManager'
import { SettingsTab } from './SettingsTab'

const TITLES = { main: '', new: 'Новый остров', islands: 'Острова', mods: 'Моды', settings: 'Настройки' }

/** The title screen: logo and menu on the left, the chosen page as a panel beside it. */
export function TitleScreen({ game }: { game: Game }) {
  const title = game.title
  const view = title.view.value
  const [metas, setMetas] = useState<SaveMeta[] | null>(null)
  useEffect(() => {
    game.sessions.storage.list().then(setMetas, () => setMetas([]))
  }, [view, game])
  const latest = metas?.[0]
  const go = (v: typeof view) => () => (title.view.value = title.view.value === v ? 'main' : v)

  return (
    <div class="cl-title">
      <div class="cl-title-side">
        <h1 class="cl-title-logo">
          Compulsive
          <br />
          Living
        </h1>
        {title.busy.value ? (
          <div class="cl-title-busy">
            <span class="cl-title-dots">
              <i />
              <i />
              <i />
            </span>
            {title.busy.value}
          </div>
        ) : (
          <div class="cl-title-menu">
            {latest && (
              <button class="cl-title-btn main" onClick={() => void title.resume(latest.slot)}>
                {t('Продолжить')}
                <small>{[latest.name, latest.player, fmtTime(latest.playTime)].filter(Boolean).join(' · ')}</small>
              </button>
            )}
            {metas && (
              <button class={`cl-title-btn${latest ? '' : ' main'}${view === 'new' ? ' on' : ''}`} onClick={go('new')}>
                {t('Новый остров')}
              </button>
            )}
            <button class={`cl-title-btn${view === 'islands' ? ' on' : ''}`} onClick={go('islands')}>
              {t('Острова')}
            </button>
            <button class={`cl-title-btn${view === 'mods' ? ' on' : ''}`} onClick={go('mods')}>
              {t('Моды')}
              {game.mods.list().some((m) => m.enabled && m.errors.length) ? ' ⚠️' : ''}
            </button>
            <button class={`cl-title-btn${view === 'settings' ? ' on' : ''}`} onClick={go('settings')}>
              {t('Настройки')}
            </button>
          </div>
        )}
        {game.mods.safeMode && <div class="cl-pill">{t('Прошлый запуск с модами не завершился — сейчас они выключены. Проверьте раздел «Моды».')}</div>}
        {title.note.value && <div class="cl-pill">{title.note.value}</div>}
      </div>
      {!title.busy.value && view !== 'main' && (
        <div class="cl-window cl-title-panel" role="dialog">
          <div class="cl-window-title">
            <span>{t(TITLES[view])}</span>
            <button class="cl-close" aria-label={t('Закрыть')} onClick={() => (title.view.value = 'main')}>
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

/** Names, seed and the slot of a new island; overwriting a slot asks twice. */
function NewIsland({ game, metas }: { game: Game; metas: SaveMeta[] }) {
  const slots = game.sessions.slotIds()
  const taken = (slot: string) => metas.find((m) => m.slot === slot)
  const [island, setIsland] = useState('')
  const [player, setPlayer] = useState('')
  const [seed, setSeed] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [sure, setSure] = useState(false)
  const slot = picked ?? slots.find((s) => !taken(s)) ?? null
  const old = slot ? taken(slot) : undefined
  const create = () => {
    if (!slot) return
    if (old && !sure) return setSure(true)
    void game.title.create({ slot, name: cleanName(island), player: cleanName(player), seed: parseSeed(seed) })
  }
  const value = (e: Event) => (e.target as HTMLInputElement).value
  return (
    <form
      style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: 'min(380px, 84vw)' }}
      onSubmit={(e) => {
        e.preventDefault()
        create()
      }}
    >
      <Field label={t('Как назовём остров?')}>
        <input class="cl-input" maxLength={MAX_NAME} value={island} placeholder={DEFAULT_ISLAND} onInput={(e) => setIsland(value(e))} />
      </Field>
      <Field label={t('Как вас зовут?')} hint={t('Так вас будут звать соседи.')}>
        <input class="cl-input" maxLength={MAX_NAME} value={player} placeholder={t('Ваше имя')} onInput={(e) => setPlayer(value(e))} />
      </Field>
      <Field label={t('Сид')} hint={t('Необязательно: одинаковый сид — одинаковый остров.')}>
        <input class="cl-input" maxLength={40} value={seed} placeholder={t('случайный')} onInput={(e) => setSeed(value(e))} />
      </Field>
      <div>
        <div style={{ fontWeight: 800, fontSize: '14px', marginBottom: '5px' }}>{t('Место для сохранения')}</div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {slots.map((s, i) => {
            const m = taken(s)
            return (
              <button
                key={s}
                type="button"
                class={`cl-btn${s === slot ? '' : ' secondary'}`}
                onClick={() => {
                  setPicked(s)
                  setSure(false)
                }}
              >
                {i + 1} · {m ? m.name : t('пусто')}
              </button>
            )
          })}
        </div>
      </div>
      {(old || !slot) && (
        <div style={{ fontSize: '13px', color: '#c96f4a', fontWeight: 700 }}>
          {!slot
            ? t('Все места заняты. Выберите, какой остров заменить.')
            : sure
              ? t('Остров «{name}» исчезнет навсегда. Точно начать новый на его месте?', { name: old!.name })
              : t('Здесь уже живёт остров «{name}» — новый займёт его место.', { name: old!.name })}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
        {sure && (
          <Button secondary onClick={() => setSure(false)}>
            {t('Нет')}
          </Button>
        )}
        <button type="submit" class="cl-btn" disabled={!slot}>
          {sure ? t('Да, заменить') : t('В путь!')}
        </button>
      </div>
    </form>
  )
}
