/** Somebody at random, but for what is locked. Pure. */
import { WEAR, type Cloth } from '@sdk'
import { bodyIn, type Change, type Model } from './dress'
import { PLACES, type Body, type Stock, type Thing } from './options'
import { partOf, type Part } from './pages'

interface Dice {
  stock: Stock
  random: () => number
  /** How often a thing is on in a place for one (0…1). */
  things: number
  now: Model
  /** What stays as it is: the face with its head, the clothes with their body, each in its colours. */
  locked?: ReadonlySet<Part>
}

/**
 * A body, a head it takes, a colour for each of their channels, now and then a thing. What is locked stays, so only what
 * goes with it and has a place for all of it comes.
 */
export function anyone({ stock, random, things, now, locked = new Set() }: Dice): Change {
  const { options, looks, headsOf, bodyOf, wears } = stock
  const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)]
  const before = bodyIn(stock, now)
  const worn = before.slots.filter((slot) => now.wear?.[slot])
  const held = Object.keys(before.colors).filter((c) => locked.has(partOf(c, before)))
  const dyed = held.filter((c) => now.palette?.[c] || now.clothing?.[c])
  const stays = (c: string, body: Body) => c in body.colors && partOf(c, body) === partOf(c, before)
  const kept = (locked.has('things') ? worn : []).map((slot) => ({
    slot,
    thing: options.find((o): o is Thing => o.kind === 'thing' && o.slot === slot && o.model === now.wear![slot]),
  }))
  /** Is there a place on it for what is locked, and is it for them? */
  const holds = (body: Body) => dyed.every((c) => stays(c, body)) && kept.every(({ slot, thing }) => (thing ? wears(body, thing) : body.slots.includes(slot)))
  const [ref = '', top = ref] = [now.ref, now.head]
  // (who first, then whose head: each of them comes as often as the others)
  const bodies = locked.has('clothes') ? [ref] : looks.map((o) => o.skin)
  const sets = bodies.flatMap((skin) => {
    const heads = headsOf(skin).filter((head) => (!locked.has('face') || head === top) && holds(bodyOf(skin, head)))
    return heads.length ? [{ skin, heads }] : []
  })
  const set = pick(sets) ?? { skin: ref, heads: [top] }
  const skin = set.skin
  if (!skin) return {}
  const head = pick(set.heads)!
  const body = bodyOf(skin, head)
  const palette: Record<string, string> = {}
  const clothing: Record<string, Cloth> = {}
  const wear: Record<string, string> = {}
  for (const [channel, own] of Object.entries(body.colors)) {
    if (held.includes(channel) && stays(channel, body)) {
      // (undyed it has the colour of its file: on another body that is a dye)
      const color = now.palette?.[channel] ?? before.colors[channel]
      if (color && color !== own) palette[channel] = color
      const cloth = now.clothing?.[channel]
      if (cloth) clothing[channel] = cloth
      continue
    }
    const o = pick(options.filter((c) => c.kind === 'color' && c.channel === channel && c.fur === body.fur.has(channel)))
    const color = o ? (o.color as string) : body.ready[channel]!
    if (color !== own) palette[channel] = color
  }
  // (a patch is sewn on the clothes)
  if (locked.has('clothes')) for (const patch of body.patches) if (now.clothing?.[patch]) clothing[patch] = now.clothing[patch]
  if (locked.has('things')) {
    for (const slot of worn) {
      wear[slot] = now.wear![slot]!
      const { key } = WEAR[slot]
      if (now.palette?.[key]) palette[key] = now.palette[key]
      if (now.clothing?.[slot]) clothing[slot] = now.clothing[slot]
    }
  } else
    for (const place of PLACES) {
      if (random() >= things) continue
      const o = pick(options.filter((t): t is Thing => t.kind === 'thing' && !!t.model && place.includes(t.slot) && wears(body, t)))
      if (o) wear[o.slot] = o.model!
    }
  return { skin, ...(head === skin ? {} : { head }), palette, clothing, wear }
}
