/** The mailbox window: the house loan, the next house and the basement. */
import { formatNumber, type PluginApi, type ReadonlySignal, t, ui, registerStrings } from '@sdk'
import type { HouseState, LevelDef } from './index'
import { payment } from './room'
import english from './house.en.json'

// English under the Russian text: the levels of the house, its wallpaper and floors
registerStrings('en', english)

export function Mailbox(props: {
  api: PluginApi
  state: ReadonlySignal<HouseState>
  set: (p: Partial<HouseState>) => void
  levelDef: (n?: number) => LevelDef | undefined
}) {
  const { api } = props
  const s = props.state.value
  const wallet = api.services.get('economy:wallet')
  const bells = wallet.bells.value
  const cur = props.levelDef(s.level)
  const next = props.levelDef(s.level + 1)
  const fmt = formatNumber
  const pay = (want: number) => {
    const n = payment(want, s.debt, bells)
    if (!n || !wallet.spend(n)) return
    props.set({ debt: s.debt - n })
    api.audio.play('economy:coins')
    if (s.debt - n === 0) api.ui.notify(t('Кредит выплачен полностью! Теперь дом можно расширить.'), { icon: '🏠' })
  }
  const build = () => {
    if (!next || s.debt > 0 || s.readyDay >= 0) return
    props.set({ debt: next.cost, readyDay: api.time.dayIndex + 1 })
    api.audio.play('ui:pop')
  }
  const cellar = s.basement ? undefined : cur?.basement
  const dig = () => {
    if (!cellar || s.debt > 0 || s.readyDay >= 0) return
    props.set({ debt: cellar.cost, readyDay: api.time.dayIndex + 1, digging: true })
    api.audio.play('ui:pop')
  }
  const mail = api.services.find('mail:box')
  mail?.letters.value // re-render when letters come
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: 'min(460px, 86vw)' }}>
      {mail && (
        <ui.Button secondary onClick={() => api.ui.open('mail:letters')}>
          ✉️ {t('Письма')}
          {mail.waiting() ? ` · ${t('новых')}: ${mail.waiting()}` : ''}
        </ui.Button>
      )}
      <div>
        <div style={{ fontWeight: 800, fontSize: '16px' }}>{t(cur?.name ?? 'Дом')}</div>
        <div style={{ fontSize: '13px', color: 'var(--ui-text-soft)' }}>
          {t('Комната')} {cur?.room.w ?? '?'}×{cur?.room.d ?? '?'} {t('· в кошельке')} {fmt(bells)} 🪙
        </div>
      </div>
      {s.debt > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            {t('Кредит за дом:')} <b>{fmt(s.debt)} 🪙</b>
            {t('. Процентов нет, сроков тоже — платите, когда удобно.')}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[1000, 10000].map((n) => (
              <ui.Button key={n} secondary disabled={bells < 1} onClick={() => pay(n)}>
                {t('Внести')} {fmt(Math.min(n, s.debt))}
              </ui.Button>
            ))}
            <ui.Button disabled={bells < 1} onClick={() => pay(s.debt)}>
              {t('Внести')} {fmt(Math.min(s.debt, bells))}
            </ui.Button>
          </div>
        </div>
      ) : null}
      {s.readyDay >= 0 ? (
        <div style={{ color: 'var(--ui-accent)', fontWeight: 700 }}>
          {t('🏗 Строители работают — к утру будет')} {s.digging ? t('подвал') : t(next?.name ?? '').toLowerCase()}.
        </div>
      ) : next ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ fontSize: '13px' }}>
            {t('Следующий:')} <b>{t(next.name)}</b>
            {t(', комната')} {next.room.w}×{next.room.d}
            {t('. Кредит')} {fmt(next.cost)} 🪙.
            {s.debt > 0 && <div style={{ color: 'var(--ui-text-soft)' }}>{t('Сначала выплатите текущий кредит.')}</div>}
          </div>
          <ui.Button disabled={s.debt > 0} onClick={build}>
            {t('Расширить')}
          </ui.Button>
        </div>
      ) : (
        <div style={{ fontSize: '13px', color: 'var(--ui-text-soft)' }}>{t('Это самый большой дом. Обставляйте!')}</div>
      )}
      {cellar && s.readyDay < 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ fontSize: '13px' }}>
            <b>{t('Подвал')}</b>
            {t(', комната')} {cellar.w}×{cellar.d}
            {t('. Кредит')} {fmt(cellar.cost)} 🪙.
          </div>
          <ui.Button disabled={s.debt > 0} onClick={dig}>
            {t('Выкопать')}
          </ui.Button>
        </div>
      )}
    </div>
  )
}
