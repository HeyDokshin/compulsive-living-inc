import { useEffect, useRef, useState } from 'preact/hooks'
import type { Game } from '../Game'
import { GLASS_LOOKS, type GlassChoice } from './glassLooks'
import { LOCALES, t, type Locale } from '../i18n/i18n'
import { keyCodeOf } from '../input/Input'
import { isPadCode, keyName, withKey, withPadKey } from '../input/keyNames'
import { Button, Field, Icon, Key, Modes, Tabs } from '../ui/components'
import {
  GRAPHICS_OPTIONS,
  UI_SCALES,
  activeChoice,
  deviceInfo,
  effectiveValues,
  loadUserSettings,
  resolveQuality,
  updateUserSettings,
  type QualityChoice,
  type UserSettings,
} from './settings'

const QUALITY_IDS: QualityChoice[] = ['auto', 'low', 'medium', 'high', 'ultra']

const PAGE_IDS = ['picture', 'graphics', 'sound', 'interface', 'keys', 'island'] as const

/** A hint longer than this takes the whole width, its control under it. */
const LONG_HINT = 80

/** The volumes, and what they are called. */
const SOUNDS = [
  ['master', 'settings.master'],
  ['sfx', 'settings.sfx'],
  ['music', 'settings.music'],
  ['ambient', 'settings.ambient'],
  ['ui', 'settings.uiSound'],
] as const

/** Menu tab «Настройки»: picture, sound, interface, keys — stored per device, not in saves. */
export function SettingsTab({ game }: { game: Game }) {
  const [s, setS] = useState<UserSettings>(loadUserSettings)
  const [page, setPage] = useState<(typeof PAGE_IDS)[number]>('picture')
  const set = (patch: Partial<UserSettings>) => setS(updateUserSettings(game, patch))
  const slider = (key: (typeof SOUNDS)[number][0], label: string) => (
    <input
      type="range"
      min={0}
      max={1}
      step={0.05}
      value={s[key]}
      aria-label={label}
      style={{ width: '260px' }}
      onInput={(e) => set({ [key]: Number((e.target as HTMLInputElement).value) })}
    />
  )
  const check = (key: 'muted' | 'showFps' | 'cameraShake' | 'instantText', label: string) => (
    <input type="checkbox" checked={s[key]} aria-label={label} onChange={(e) => set({ [key]: (e.target as HTMLInputElement).checked })} />
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '640px', maxWidth: '100%' }}>
      <Tabs label={t('menu.settings')}>
        {PAGE_IDS.map((id) => (
          <Button key={id} tab secondary={page !== id} onClick={() => setPage(id)}>
            {t(`settings.${id}`)}
          </Button>
        ))}
      </Tabs>
      {page === 'picture' && (
        <>
          <Field
            group
            stack
            label={t('settings.quality')}
            hint={
              t(`settings.quality.${s.quality}.hint`) +
              (s.quality === 'auto' ? ` · ${t('settings.quality.now', { label: t(`settings.quality.${resolveQuality(s, deviceInfo(game))}`) })}` : '')
            }
          >
            <Modes
              items={QUALITY_IDS.map((id) => ({ id, label: t(`settings.quality.${id}`) }))}
              value={s.quality}
              onPick={(id) => set({ quality: id as QualityChoice, graphics: {} })}
            />
          </Field>
          <Field label={t('settings.cameraShake')}>{check('cameraShake', t('settings.cameraShake'))}</Field>
          <Field label={t('settings.showFps')}>{check('showFps', t('settings.showFps'))}</Field>
        </>
      )}
      {page === 'graphics' && <Graphics game={game} s={s} set={set} />}
      {page === 'sound' && (
        <>
          {SOUNDS.map(([key, label]) => (
            <Field key={key} label={t(label)}>
              {slider(key, t(label))}
            </Field>
          ))}
          <Field label={t('settings.muted')}>{check('muted', t('settings.muted'))}</Field>
        </>
      )}
      {page === 'interface' && (
        <>
          <Field group label={t('settings.language')}>
            <Modes items={LOCALES} value={s.locale} onPick={(id) => set({ locale: id as Locale })} />
          </Field>
          <Field group stack label={t('settings.uiScale')}>
            <Modes
              items={UI_SCALES.map((k) => ({ id: String(k), label: k === 'auto' ? t('settings.uiScale.auto') : `${Math.round(k * 100)}%` }))}
              value={String(s.uiScale)}
              onPick={(id) => set({ uiScale: UI_SCALES.find((k) => String(k) === id)! })}
            />
          </Field>
          <Field group stack label={t('settings.glass')}>
            <Modes
              items={Object.keys(GLASS_LOOKS).map((id) => ({ id, label: t(`settings.glass.${id}`) }))}
              value={s.glass}
              onPick={(id) => set({ glass: id as GlassChoice })}
            />
          </Field>
          <Field label={t('settings.instantText')}>{check('instantText', t('settings.instantText'))}</Field>
        </>
      )}
      {page === 'island' && !game.title.visible.value && <IslandDate game={game} />}
      {page === 'island' &&
        game.optionDefs
          .all()
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          .map((o) => {
            const hint = typeof o.hint === 'function' ? o.hint() : o.hint
            return (
              <Field key={o.id} group stack={o.choices.length > 2 || (hint?.length ?? 0) > LONG_HINT} label={t(o.label)} hint={hint && t(hint)}>
                <Modes
                  items={o.choices.map(([v, label]) => ({ id: String(v), label: t(label) }))}
                  value={String(s.options[o.id] ?? o.default)}
                  onPick={(id) => set({ options: { ...s.options, [o.id]: o.choices.find(([v]) => String(v) === id)![0] } })}
                />
              </Field>
            )
          })}
      {page === 'keys' && <Keys game={game} bindings={s.bindings} set={(bindings) => set({ bindings })} />}
      <div style={{ color: 'var(--ui-text-soft)', fontSize: '13px', margin: '6px 6px 0' }}>{t('settings.kept')}</div>
    </div>
  )
}

/** One option per effect over the quality level: what is chosen shows lit, the level's own choice when nothing was changed. */
function Graphics({ game, s, set }: { game: Game; s: UserSettings; set(patch: Partial<UserSettings>): void }) {
  const values = effectiveValues(resolveQuality(s, deviceInfo(game)), s.graphics)
  return (
    <>
      <div style={{ color: 'var(--ui-text-soft)', fontSize: '13px', margin: '4px 6px' }}>{t('graphics.hint')}</div>
      {GRAPHICS_OPTIONS.map((o) => {
        if (o.requiresHdr && values['fx.pipeline'] !== 'hdr') return null
        return (
          <Field key={o.id} group stack={o.choices.length > 2} label={t(o.label)}>
            <Modes
              items={o.choices.map((c) => ({ id: c.id, label: t(c.label) }))}
              value={activeChoice(o, values) ?? ''}
              onPick={(id) => set({ graphics: { ...s.graphics, [o.id]: id } })}
            />
          </Field>
        )
      })}
      <Field label={t('graphics.dynamic')} hint={t('graphics.dynamic.hint')}>
        <input
          type="checkbox"
          checked={s.dynamicResolution}
          aria-label={t('graphics.dynamic')}
          onChange={(e) => set({ dynamicResolution: (e.target as HTMLInputElement).checked })}
        />
      </Field>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button secondary disabled={!Object.keys(s.graphics).length} onClick={() => set({ graphics: {} })}>
          {t('graphics.reset')}
        </Button>
      </div>
    </>
  )
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const isoDate = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`

/**
 * The island's date (stage 29): moving it either way starts that day; the device clock stays as it is. The field tells
 * of every date on the way to the one being typed (the year 0002, the 1st before the 15th): it is taken on leaving the
 * field or with Enter — if anything was typed: the date shown may be yesterday's by then.
 */
export function IslandDate({ game }: { game: Game }) {
  const current = () => isoDate(new Date(game.time.nowMs()))
  const [value, setValue] = useState(current)
  const edited = useRef(false)
  const go = (y: number, m: number, d: number) => {
    edited.current = false
    game.time.setDate(y, m, d)
    setValue(current())
  }
  const take = (field: HTMLInputElement) => {
    const typed = edited.current
    edited.current = false
    if (!typed || !field.value || !field.validity.valid || field.value === current()) return setValue(current())
    const [y, m, d] = field.value.split('-').map(Number)
    go(y!, m! - 1, d!)
  }
  const today = new Date()
  return (
    <Field group stack label={t('settings.date')} hint={t('settings.date.hint')}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input
          type="date"
          class="cl-input"
          value={value}
          min="1970-01-01"
          max="9999-12-31"
          aria-label={t('settings.date')}
          onInput={(e) => {
            edited.current = true
            setValue(e.currentTarget.value)
          }}
          onBlur={(e) => take(e.currentTarget)}
          onKeyDown={(e) => e.key === 'Enter' && take(e.currentTarget)}
        />
        <Button secondary onClick={() => go(today.getFullYear(), today.getMonth(), today.getDate())}>
          {t('settings.date.today')}
        </Button>
      </div>
    </Field>
  )
}

/** Key bindings: choose an action, press its new key. A key taken from another action leaves that one without it. */
function Keys({ game, bindings, set }: { game: Game; bindings: Record<string, string[]>; set(b: Record<string, string[]>): void }) {
  const [waiting, setWaiting] = useState<string | null>(null)
  const [note, setNote] = useState('')
  // walking and acting first, the engine's own last
  const rank = (owner: string) => (owner === 'player' ? 0 : owner === 'engine' ? 2 : 1)
  const actions = game.input
    .list()
    .filter((a) => a.label)
    .sort((a, b) => rank(a.owner) - rank(b.owner))
  useEffect(() => {
    if (!waiting) return
    game.ui.keyCapture.value = true
    const take = (code: string) => {
      setWaiting(null)
      if (code === 'Escape' || code === 'Pad9') return
      const me = actions.find((a) => a.id === waiting)!
      const next = { ...bindings, [me.id]: isPadCode(code) ? withPadKey(me.keys, code) : withKey(me.keys, code) }
      const loser = actions.find((a) => a.id !== me.id && a.keys.includes(code))
      if (loser) next[loser.id] = loser.keys.filter((k) => k !== code)
      set(next)
      setNote(loser ? t('settings.keys.taken', { key: keyName(code), action: t(loser.label ?? loser.id) }) : '')
    }
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
      take(keyCodeOf(e))
    }
    // a button of the gamepad (its stick and directions stay what they are)
    game.ui.onPadCapture = (code) => {
      if (/^Pad(\d|1[01])$/.test(code)) take(code)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      game.ui.keyCapture.value = false
      game.ui.onPadCapture = undefined
      window.removeEventListener('keydown', onKey, true)
    }
  }, [waiting])
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {actions.map((a) => {
          const keys = [...new Set(a.keys.filter((k) => !isPadCode(k)).map(keyName))]
          const pad = a.keys.filter(isPadCode)
          return (
            <button key={a.id} class="cl-row" aria-pressed={waiting === a.id} onClick={() => (setWaiting(a.id), setNote(''))}>
              <span style={{ flex: 1 }}>{t(a.label ?? a.id)}</span>
              {waiting === a.id ? (
                <span style={{ color: 'var(--ui-accent)' }}>{t('settings.keys.press')}</span>
              ) : (
                <>
                  {keys.length ? (
                    keys.map((k) => <Key key={k}>{k}</Key>)
                  ) : (
                    <span style={{ color: 'var(--ui-bad)', fontSize: '13px' }}>{t('settings.keys.none')}</span>
                  )}
                  {pad.length > 0 && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: 'var(--ui-text-soft)', fontSize: '13px' }}>
                      <Icon name="gamepad" size={20} /> {pad.map(keyName).join(', ')}
                    </span>
                  )}
                </>
              )}
            </button>
          )
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
        <span style={{ fontSize: '13px', color: 'var(--ui-text-soft)' }}>{note || t('settings.keys.hint')}</span>
        <Button secondary disabled={!Object.keys(bindings).length} onClick={() => (set({}), setNote(''))}>
          {t('settings.keys.reset')}
        </Button>
      </div>
    </>
  )
}
