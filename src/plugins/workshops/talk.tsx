/** A talk with the artisan of a workshop: they stand in full view over it, and teach, ask and show the way to their pages. */
import { t, ui, useEffect, voiceBlip } from '@sdk'
import { ask, tradeOf, type Desk, type Page } from './desk'
import { nextLesson } from './progress'

export function setupTalk(d: Desk): void {
  const { api, at, atHome, line } = d
  api.ui.window({
    id: 'workshops:talk',
    get title() {
      return t('Мастерские')
    },
    align: 'bottom',
    component: () => <Talk {...d} />,
  })
  api.events.on('ui:closed', ({ id }) => id === 'workshops:talk' && (line.value = null))
  // (the close-up is of the one who is here, not of whoever's page is open)
  api.services.find('cutscene:talk')?.conversation(
    'workshops:talk',
    () => {
      const here = atHome()
      return here?.room === at.peek().trade ? here.mentor : null
    },
    (shot) => faceToUs(shot, d.cfg.talk),
  )
}

/**
 * The artisan stands at the back of the room behind the counter: the talk is filmed no further round from its front
 * than `most` degrees, so that their face is in the picture, and what is nearer than the hero is cut away a little later.
 */
export function faceToUs(shot: { yaw: number; clip: number }, { most, room }: { most: number; room: number }): void {
  const from = ((shot.yaw + 540) % 360) - 180
  if (Math.abs(from) <= most) return
  shot.yaw = from < 0 ? 360 - most : most
  shot.clip += room
}

function Talk(d: Desk) {
  const { api, album, line, at } = d
  const b = tradeOf(d)
  const [said, say] = ui.useLine(line.peek() ?? (b ? t(b.intro) : ''))
  const incoming = line.value
  useEffect(() => {
    if (incoming) say(incoming)
  }, [incoming])
  if (!b) return null
  const a = album.value
  const scene = api.services.find('cutscene:talk')
  const lesson = nextLesson(b, a, (id) => api.services.get('crafting:book').knows(id))
  const go = (page: Page) => {
    at.value = { trade: b.id, page }
    api.ui.open('workshops:studio')
  }
  const made = b.recipes.filter((id) => a.works[id]).length
  return (
    <div style={{ width: 'min(620px, 90vw)' }}>
      <ui.Dialogue
        speaker={t(b.speaker)}
        {...said}
        onTyping={(on) => scene?.typing(on)}
        onBlip={(i, s) => (voiceBlip(api, b.pitch, i, s), scene?.letter(i, s))}
        onLine={(text) => scene?.line(text)}
      >
        <ui.Choices
          items={[
            ...(lesson
              ? [
                  [
                    lesson.remaining ? t('Когда следующий урок?') : t('Начать урок'),
                    () => (lesson.remaining ? say(t('Сделай ещё разных работ: ') + lesson.remaining) : teach(d)),
                  ] as [string, () => void],
                ]
              : []),
            [t('Мастерить'), () => go('bench')],
            [t('Заказы'), () => go('orders')],
            [t('Отделка'), () => go('finish')],
            [t('Выставки'), () => go('shows')],
            [t('Пока!'), () => api.ui.close()],
          ]}
        />
        <div class="cl-talk-foot">
          <span>
            {t('Освоено работ')}: {made}/{b.recipes.length}
          </span>
          <ui.Coins value={api.services.get('economy:wallet').bells.value} size={22} />
        </div>
      </ui.Dialogue>
    </div>
  )
}

/** The next lesson: its recipes are known from now on, and the artisan tells about them. */
export function teach(d: Desk): void {
  const b = tradeOf(d)
  const book = d.api.services.get('crafting:book')
  const lesson = b && nextLesson(b, d.album.peek(), (id) => book.knows(id))
  if (!lesson || lesson.remaining) return
  // (the last learned is the one the bench opens on)
  for (const id of [...lesson.recipes].reverse()) book.learn(id)
  ask(d, t(lesson.line))
}
