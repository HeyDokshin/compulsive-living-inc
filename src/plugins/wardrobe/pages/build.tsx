/** How tall one is, how large the head, how stout. */
import { t, ui } from '@sdk'
import type { Desk } from '../desk'
import { BUILD, MADE } from '../own'
import { Slide } from '../slide'

/** The step of each slider; the body of another girth takes long to work out: in few steps, and seldom (ms). */
const SLIDES = {
  height: { name: 'Рост', step: 0.02 },
  head: { name: 'Голова', step: 0.01 },
  girth: { name: 'Ширина', step: 0.03, pace: 260 },
} as const

export function Build({ desk }: { desk: Desk }) {
  const { limits } = desk.body
  const { build } = desk.now
  return (
    <ui.Scroll>
      <div class="cl-own" role="group" aria-label={t('Сложение')}>
        {limits &&
          BUILD.filter((of) => limits[of].most > limits[of].least).map((of) => (
            <Slide
              key={of}
              {...SLIDES[of]}
              {...limits[of]}
              value={build?.[of] ?? MADE[of]}
              pending={desk.pending}
              onChange={(value, go) => desk.apply({ build: { [of]: value } }, { go })}
            />
          ))}
      </div>
      <div>
        <ui.Button secondary disabled={!build} onClick={() => desk.apply({ build: { height: null, head: null, girth: null } })}>
          {t('Как было')}
        </ui.Button>
      </div>
    </ui.Scroll>
  )
}
