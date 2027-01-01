/** Trying on: how one looks in a mood, on the move, in another light. Nothing of it stays when the window closes. */
import { t, ui } from '@sdk'
import type { Desk } from '../desk'
import { MOODS, type Mood } from '../trying'

export function Try({ desk, onNear }: { desk: Desk; onNear: (near: boolean) => void }) {
  const { me, trying } = desk
  const row = (name: string, items: ReadonlyArray<readonly [id: string, name: string]>, value: string, onPick: (id: string) => void) => (
    <ui.Modes label={t(name)} items={items.map(([id, label]) => ({ id, label: t(label) }))} value={value} onPick={onPick} />
  )
  return (
    <ui.Scroll>
      <h3>{t('Настроение')}</h3>
      {row('Настроение', MOODS, trying.mood.value, (id) => {
        trying.mood.value = id as Mood
        onNear(true)
      })}
      <h3>{t('Движение')}</h3>
      <div class="cl-atelier-line">
        {row(
          'Движение',
          [
            ['stand', 'Стоять'],
            ['walk', 'Идти на месте'],
          ],
          trying.walking.value ? 'walk' : 'stand',
          (id) => {
            trying.walking.value = id === 'walk'
            onNear(false)
          },
        )}
        <ui.Button
          secondary
          onClick={() => {
            if (me.biped) me.biped.action = { name: 'wave', t: 0 }
            onNear(false)
          }}
        >
          <ui.Icon name="hand" size={20} />
          {t('Помахать')}
        </ui.Button>
      </div>
      {trying.light && (
        <>
          <h3>{t('Свет')}</h3>
          {row(
            'Свет',
            [
              ['day', trying.light === 'studio' ? 'Днём' : 'Как сейчас'],
              ['evening', 'Вечером'],
            ],
            trying.evening.value ? 'evening' : 'day',
            (id) => void (trying.evening.value = id === 'evening'),
          )}
        </>
      )}
    </ui.Scroll>
  )
}
