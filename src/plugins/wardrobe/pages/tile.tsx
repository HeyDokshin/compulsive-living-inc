/** A choice as a picture of the character with it on. */
import { t, ui, useEffect, useMemo, useRef, useState } from '@sdk'
import type { Desk } from '../desk'
import { bodyIn, fitted, pictured, wear, type Change, type Model } from '../dress'
import type { Shot } from '../pages'

/** Pixels across. */
const PX = 180

/** The character as they look so: drawn once it is in sight, and kept. */
export function Portrait({ desk, model, of }: { desk: Desk; model: Model; of: Shot }) {
  const place = useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (seen || !place.current) return
    const watch = new IntersectionObserver((all) => all.some((one) => one.isIntersecting) && setSeen(true))
    watch.observe(place.current)
    return () => watch.disconnect()
  }, [seen])
  const look = pictured(fitted(model, bodyIn(desk.stock, model)), of)
  const src = useMemo(() => (seen ? desk.api.ui.portrait(look, { px: PX, of }) : undefined), [seen, JSON.stringify(look)])
  return seen ? <ui.AsyncIcon src={src} size={PX} /> : <span class="cl-atelier-unseen" ref={place} />
}

export function Tile(props: { desk: Desk; name: string; change: () => Change; taken: boolean; of: Shot; big?: boolean }) {
  const { desk, taken, of, big } = props
  // (what is on already is not put on again: it would take the dyes and things off a body)
  const change = taken ? null : props.change()
  return (
    <ui.Pick
      picture={<Portrait desk={desk} model={change ? wear(desk.now, change) : desk.now} of={of} />}
      name={t(props.name)}
      tall={of === 'whole'}
      taken={taken}
      onTake={() => change && desk.apply(change, { big })}
    />
  )
}
