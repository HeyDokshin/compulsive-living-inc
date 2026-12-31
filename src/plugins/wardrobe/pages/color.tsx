/** A channel of the body in dabs of colour. */
import { t, ui, useState } from '@sdk'
import type { Desk } from '../desk'
import { finish } from '../dress'
import { OwnColor, OwnDab } from '../ownColor'
import type { SectionOf } from '../pages'

export function Color({ desk, section }: { desk: Desk; section: SectionOf<'color'> }) {
  const [mixing, setMixing] = useState(false)
  const { channel, name } = section
  const d = { color: channel, cloth: channel, own: desk.body.colors[channel]! }
  const now = desk.now.palette?.[channel] ?? d.own
  const put = (color: string, go?: string) => desk.apply(finish(d, { quality: 'normal', color }), { go })
  return (
    <>
      <h3>{t(name)}</h3>
      <ui.Dabs
        label={t(name)}
        colors={desk.colorsOf(d, channel, now).map((color) => ({ color, name: color }))}
        value={now}
        lead={<OwnDab of="dab" open={mixing} onPress={() => setMixing(!mixing)} />}
        onTake={put}
      />
      {mixing && <OwnColor value={now} onChange={(color) => put(color, `mix:${channel}`)} onMixed={desk.closet.mix} />}
    </>
  )
}
