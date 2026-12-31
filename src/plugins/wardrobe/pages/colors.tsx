/** The hair, the skin, the eyes or the fur in dabs of colour. */
import { t, ui, useState } from '@sdk'
import type { Desk } from '../desk'
import { bodyDyed, finish, ofFace } from '../dress'
import { OwnColor, OwnDab } from '../ownColor'

/** In the order they are offered: the channel, and what it is called on people and as fur. */
const ROWS: ReadonlyArray<{ channel: string; name: string; fur: string }> = [
  { channel: 'h', name: 'Волосы', fur: 'Полоска' },
  { channel: 's', name: 'Кожа', fur: 'Окрас' },
  { channel: 'S', name: 'Кожа', fur: 'Светлый мех' },
  { channel: 'd', name: 'Волосы', fur: 'Отметины' },
  { channel: 'a', name: 'Волосы', fur: 'Загривок' },
  { channel: 'e', name: 'Глаза', fur: 'Глаза' },
]

export function Colors({ desk }: { desk: Desk }) {
  /** The channel for which a colour is mixed. */
  const [mixing, setMixing] = useState<string | null>(null)
  const { body } = desk
  return (
    <ui.Scroll>
      {ROWS.filter(({ channel }) => channel in body.colors && ofFace(channel, body)).map(({ channel, ...names }) => {
        const furry = body.fur.has(channel)
        const name = t(furry ? names.fur : names.name)
        const d = bodyDyed(channel, body)
        const now = desk.now.palette?.[channel] ?? d.file!
        const put = (color: string, go?: string) => desk.apply(finish(d, { quality: 'normal', color }), { go })
        const open = mixing === channel
        return (
          <div class="cl-atelier-row" key={channel}>
            <h3>{name}</h3>
            <ui.Dabs
              label={name}
              colors={desk.colorsOf(d, channel, now, furry).map((color) => ({ color, name: color }))}
              value={now}
              lead={<OwnDab of="dab" open={open} onPress={() => setMixing(open ? null : channel)} />}
              onTake={put}
            />
            {open && <OwnColor value={now} onChange={put} onMixed={desk.closet.mix} pending={desk.pending} />}
          </div>
        )
      })}
    </ui.Scroll>
  )
}
