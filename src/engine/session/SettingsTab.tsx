import { useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import type { Game } from '../Game'
import { LOCALES, t } from '../i18n/i18n'
import { keyCodeOf } from '../input/Input'
import { isPadCode, keyName, withKey, withPadKey } from '../input/keyNames'
import { Button, Key } from '../ui/components'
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

function Row({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', minHeight: '38px', flexWrap: 'wrap' }}>
      <span style={{ fontWeight: 700 }}>{label}</span>
      {children}
    </div>
  )
}

/** Menu tab «Настройки»: picture, sound, interface, keys — stored per device, not in saves. */
export function SettingsTab({ game }: { game: Game }) {
  const [s, setS] = useState<UserSettings>(loadUserSettings)
  const [page, setPage] = useState<(typeof PAGE_IDS)[number]>('picture')
  const set = (patch: Partial<UserSettings>) => setS(updateUserSettings(game, patch))
  const slider = (key: 'master' | 'sfx' | 'ui' | 'ambient' | 'music', label: string) => (
    <input
      type="range"
      min={0}
      max={1}
      step={0.05}
      value={s[key]}
      aria-label={label}
      style={{ width: '220px', accentColor: 'var(--ui-accent)' }}
      onInput={(e) => set({ [key]: Number((e.target as HTMLInputElement).value) })}
    />
  )
  const check = (key: 'muted' | 'showFps' | 'cameraShake' | 'instantText', label: string) => (
    <input
      type="checkbox"
      checked={s[key]}
      aria-label={label}
      style={{ width: '20px', height: '20px', accentColor: 'var(--ui-accent)' }}
      onChange={(e) => set({ [key]: (e.target as HTMLInputElement).checked })}
    />
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '520px', maxWidth: '100%' }}>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '4px' }}>
        {PAGE_IDS.map((id) => (
          <Button key={id} tab secondary={page !== id} onClick={() => setPage(id)}>
            {t(`settings.${id}`)}
          </Button>
        ))}
      </div>
      {page === 'picture' && (
        <>
          <Row label={t('settings.quality')}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {QUALITY_IDS.map((qid) => (
                <Button key={qid} option secondary={s.quality !== qid} onClick={() => set({ quality: qid, graphics: {} })}>
                  {t(`settings.quality.${qid}`)}
                </Button>
              ))}
            </div>
          </Row>
          <div style={{ color: 'var(--ui-text-soft)', fontSize: '13px', textAlign: 'right', marginTop: '-4px' }}>
            {t(`settings.quality.${s.quality}.hint`)}
            {s.quality === 'auto' && ` · ${t('settings.quality.now', { label: t(`settings.quality.${resolveQuality(s, deviceInfo(game))}`) })}`}
          </div>
          <Row label={t('settings.cameraShake')}>{check('cameraShake', t('settings.cameraShake'))}</Row>
          <Row label={t('settings.showFps')}>{check('showFps', t('settings.showFps'))}</Row>
        </>
      )}
      {page === 'graphics' && <Graphics game={game} s={s} set={set} />}
      {page === 'sound' && (
        <>
          <Row label={t('settings.master')}>{slider('master', t('settings.master'))}</Row>
          <Row label={t('settings.sfx')}>{slider('sfx', t('settings.sfx'))}</Row>
          <Row label={t('settings.music')}>{slider('music', t('settings.music'))}</Row>
          <Row label={t('settings.ambient')}>{slider('ambient', t('settings.ambient'))}</Row>
          <Row label={t('settings.uiSound')}>{slider('ui', t('settings.uiSound'))}</Row>
          <Row label={t('settings.muted')}>{check('muted', t('settings.muted'))}</Row>
        </>
      )}
      {page === 'interface' && (
        <>
          <Row label={t('settings.language')}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {LOCALES.map((loc) => (
                <Button key={loc.id} option secondary={s.locale !== loc.id} onClick={() => set({ locale: loc.id })}>
                  {loc.label}
                </Button>
              ))}
            </div>
          </Row>
          <Row label={t('settings.uiScale')}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {UI_SCALES.map((k) => (
                <Button key={k} option secondary={s.uiScale !== k} onClick={() => set({ uiScale: k })}>
                  {k === 'auto' ? t('settings.uiScale.auto') : `${Math.round(k * 100)}%`}
                </Button>
              ))}
            </div>
          </Row>
          <Row label={t('settings.instantText')}>{check('instantText', t('settings.instantText'))}</Row>
        </>
      )}
      {page === 'island' && !game.title.visible.value && <IslandDate game={game} />}
      {page === 'island' &&
        game.optionDefs
          .all()
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          .map((o) => {
            const value = s.options[o.id] ?? o.default
            const hint = typeof o.hint === 'function' ? o.hint() : o.hint
            return (
              <div key={o.id}>
                <Row label={t(o.label)}>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {o.choices.map(([v, label]) => (
                      <Button key={label} option secondary={v !== value} onClick={() => set({ options: { ...s.options, [o.id]: v } })}>
                        {t(label)}
                      </Button>
                    ))}
                  </div>
                </Row>
                {hint && <div style={{ color: 'var(--ui-text-soft)', fontSize: '12px', lineHeight: 1.45 }}>{t(hint)}</div>}
              </div>
            )
          })}
      {page === 'keys' && <Keys game={game} bindings={s.bindings} set={(bindings) => set({ bindings })} />}
      <div style={{ color: 'var(--ui-text-soft)', fontSize: '12px', marginTop: '6px' }}>{t('settings.kept')}</div>
    </div>
  )
}

/** One option per effect over the quality level: what is chosen shows lit, the level's own choice when nothing was changed. */
function Graphics({ game, s, set }: { game: Game; s: UserSettings; set(patch: Partial<UserSettings>): void }) {
  const values = effectiveValues(resolveQuality(s, deviceInfo(game)), s.graphics)
  return (
    <div style={{ maxHeight: 'calc(62 * var(--ui-vh))', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', paddingRight: '4px' }}>
      <div style={{ color: 'var(--ui-text-soft)', fontSize: '12px', lineHeight: 1.45 }}>{t('graphics.hint')}</div>
      {GRAPHICS_OPTIONS.map((o) => {
        if (o.requiresHdr && values['fx.pipeline'] !== 'hdr') return null
        const now = activeChoice(o, values)
        return (
          <div key={o.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontWeight: 700 }}>{t(o.label)}</span>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {o.choices.map((c) => (
                <Button key={c.id} option secondary={now !== c.id} onClick={() => set({ graphics: { ...s.graphics, [o.id]: c.id } })}>
                  {t(c.label)}
                </Button>
              ))}
            </div>
          </div>
        )
      })}
      <Row label={t('graphics.dynamic')}>
        <input
          type="checkbox"
          checked={s.dynamicResolution}
          aria-label={t('graphics.dynamic')}
          style={{ width: '20px', height: '20px', accentColor: 'var(--ui-accent)' }}
          onChange={(e) => set({ dynamicResolution: (e.target as HTMLInputElement).checked })}
        />
      </Row>
      <div style={{ color: 'var(--ui-text-soft)', fontSize: '12px', lineHeight: 1.45 }}>{t('graphics.dynamic.hint')}</div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button secondary disabled={!Object.keys(s.graphics).length} onClick={() => set({ graphics: {} })}>
          {t('graphics.reset')}
        </Button>
      </div>
    </div>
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
    <div>
      <Row label={t('settings.date')}>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <input
            type="date"
            value={value}
            min="1970-01-01"
            max="9999-12-31"
            aria-label={t('settings.date')}
            style={{ font: 'inherit', padding: '4px 8px', borderRadius: '10px', border: '1px solid #ccc' }}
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
      </Row>
      <div style={{ color: 'var(--ui-text-soft)', fontSize: '12px', lineHeight: 1.45 }}>{t('settings.date.hint')}</div>
    </div>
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <div style={{ maxHeight: 'calc(46 * var(--ui-vh))', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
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
                    <span style={{ color: '#c96f4a', fontSize: '12px' }}>{t('settings.keys.none')}</span>
                  )}
                  {pad.length > 0 && <span style={{ color: 'var(--ui-text-soft)', fontSize: '12px' }}>🎮 {pad.map(keyName).join(', ')}</span>}
                </>
              )}
            </button>
          )
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
        <span style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>{note || t('settings.keys.hint')}</span>
        <Button secondary disabled={!Object.keys(bindings).length} onClick={() => (set({}), setNote(''))}>
          {t('settings.keys.reset')}
        </Button>
      </div>
    </div>
  )
}
