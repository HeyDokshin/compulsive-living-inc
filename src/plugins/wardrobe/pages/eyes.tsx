/** The eyes: how large, how many lashes. The brows: their shape, how thick, their colour. */
import { MOST_LASHES, t, ui, useState } from '@sdk'
import type { Desk } from '../desk'
import { browOf, BROW_SHAPES, MADE } from '../own'
import { OwnColor, OwnDab } from '../ownColor'
import { Slide } from '../slide'

const numberOf = (face: Desk['now']['face'], key: string, made: number): number => {
  const value = face?.[key]
  return typeof value === 'number' ? value : made
}

export function Eyes({ desk }: { desk: Desk }) {
  const { limits, allows, lashes } = desk.body
  const { face } = desk.now
  return (
    <ui.Scroll>
      <div class="cl-own" role="group" aria-label={t('Глаза')}>
        {limits && allows?.eyes && (
          <Slide
            name="Размер"
            {...limits.eyes}
            step={0.05}
            value={numberOf(face, 'eyes', MADE.eyes)}
            pending={desk.pending}
            onChange={(eyes, go) => desk.apply({ face: { eyes } }, { go })}
          />
        )}
        {allows?.lashes && (
          <Slide
            name="Ресницы"
            least={0}
            most={MOST_LASHES}
            step={1}
            value={numberOf(face, 'lashes', lashes)}
            pending={desk.pending}
            onChange={(n, go) => desk.apply({ face: { lashes: n } }, { go })}
          />
        )}
      </div>
      {!allows?.eyes && <p class="cl-aside">{t('Размер глаз у этой головы не меняется: они вылеплены вместе с ней.')}</p>}
      <div>
        <ui.Button
          secondary
          disabled={face?.eyes === undefined && face?.lashes === undefined}
          onClick={() => desk.apply({ face: { eyes: null, lashes: null } })}
        >
          {t('Как было')}
        </ui.Button>
      </div>
    </ui.Scroll>
  )
}

const PLAIN = { browThick: null, browArch: null, browTilt: null, browColor: null }

export function Brows({ desk }: { desk: Desk }) {
  const [mixing, setMixing] = useState(false)
  const { body, now } = desk
  const { limits, allows, colors } = body
  const { face, palette } = now
  /** The game draws them, or they are of the picture and only their colour can be another. */
  const drawn = !!allows?.brows && !!limits
  if (!drawn && !('b' in colors))
    return (
      <ui.Scroll>
        <p class="cl-aside">{t('У этой головы брови в шёрстке: их не изменить.')}</p>
      </ui.Scroll>
    )
  const color = browOf(now)
  /** Those nobody gave a colour are of the hair. */
  const hair = palette?.h ?? colors.h ?? colors.b ?? colors.s ?? ''
  const put = (to: string | null, go?: string) => desk.apply(drawn ? { face: { browColor: to } } : { palette: { b: to } }, { go })
  const [arch, tilt] = [numberOf(face, 'browArch', MADE.browArch), numberOf(face, 'browTilt', MADE.browTilt)]
  return (
    <ui.Scroll>
      {drawn ? (
        <>
          <ui.Modes
            label={t('Форма бровей')}
            items={BROW_SHAPES.map(({ id, name }) => ({ id, label: t(name) }))}
            value={BROW_SHAPES.find((s) => s.arch === arch && s.tilt === tilt)?.id ?? ''}
            onPick={(id) => {
              const shape = BROW_SHAPES.find((s) => s.id === id)!
              desk.apply({ face: { browArch: shape.arch, browTilt: shape.tilt } })
            }}
          />
          <div class="cl-own" role="group" aria-label={t('Брови')}>
            <Slide
              name="Толщина"
              {...limits.browThick}
              step={0.1}
              value={numberOf(face, 'browThick', MADE.browThick)}
              pending={desk.pending}
              onChange={(browThick, go) => desk.apply({ face: { browThick } }, { go })}
            />
          </div>
        </>
      ) : (
        <p class="cl-aside">{t('Форму этих бровей не изменить, только цвет: они вылеплены вместе с головой.')}</p>
      )}
      <div class="cl-atelier-row">
        <h3>{t('Цвет бровей')}</h3>
        <ui.Dabs
          label={t('Цвет бровей')}
          colors={desk.colorsOf({ own: hair }, 'h', color).map((one) => ({ color: one, name: one }))}
          value={color}
          lead={<OwnDab of="dab" open={mixing} onPress={() => setMixing(!mixing)} />}
          onTake={put}
        />
        {mixing && <OwnColor value={color ?? hair} onChange={put} onMixed={desk.closet.mix} pending={desk.pending} />}
      </div>
      <div>
        <ui.Button
          secondary
          disabled={!color && !Object.keys(PLAIN).some((key) => face?.[key] !== undefined)}
          onClick={() => desk.apply({ face: PLAIN, palette: { b: null } })}
        >
          {t('Как было')}
        </ui.Button>
      </div>
    </ui.Scroll>
  )
}
