/** The morning's card: hello, what day it is, and the few things that matter today. */
import { t, ui, useState, type PluginApi } from '@sdk'
import type { DailyLine } from './index'
import { dateLabel, greeting, pick } from './words'

/** The season's sign and its colour. */
const SEASONS: Record<string, { icon: string; color: string }> = {
  spring: { icon: 'flower', color: '#d5487f' },
  summer: { icon: 'sun', color: '#e0a01c' },
  autumn: { icon: 'leaf', color: '#c8642a' },
  winter: { icon: 'snow', color: '#3f83c4' },
}

export function Card({ api, lines, short }: { api: PluginApi; lines: readonly DailyLine[]; short: number }) {
  const [all, setAll] = useState(false)
  const now = api.time.now()
  const date = dateLabel(now.ms)
  const { player } = api.session
  const hello = greeting(now.hour)
  const more = lines.length > short
  ui.useActions([
    { button: 'go', label: t('daily.go'), key: 'Enter', run: () => api.ui.close() },
    more && { button: 'x', label: t(all ? 'daily.less' : 'daily.more'), key: 'KeyR', run: () => setAll(!all) },
  ])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: 'min(520px, 86vw)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
        <ui.Sign {...(SEASONS[now.season] ?? SEASONS.summer!)} size={92} />
        <div>
          <div style={{ fontWeight: 900, fontSize: '24px', lineHeight: 1.2 }}>
            {player ? t('daily.hello', { greeting: hello, player }) : t('daily.hello.nobody', { greeting: hello })}
          </div>
          <div style={{ marginTop: '4px', fontSize: '16px', color: 'var(--ui-text-soft)' }}>
            {date[0]!.toUpperCase() + date.slice(1)}, {t(`daily.season.${now.season}`)}
          </div>
        </div>
      </div>
      {lines.length > 0 && (
        <div style={{ borderRadius: '26px', background: 'var(--sh-well)', padding: '6px 0' }}>
          {(all ? lines : pick(lines, short)).map((l) => (
            <ui.Note key={l.text} icon={l.icon}>
              {l.text}
            </ui.Note>
          ))}
        </div>
      )}
    </div>
  )
}
