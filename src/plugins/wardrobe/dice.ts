/** Somebody at random, but for what is locked. Pure. */
import { WEAR, type Finish } from '@sdk'
import type { Change, Model } from './dress'
import { PLACES, type Stock, type Thing } from './options'
import { partOf, type Part } from './pages'

interface Dice {
  stock: Stock
  random: () => number
  /** How often a thing is on in a place for one (0…1). */
  things: number
  now: Model
  /** What stays as it is; for the face and the clothes that is their colours and cloths. */
  locked?: ReadonlySet<Part>
}

/** A body, a colour for each of its channels, now and then a thing. What is locked stays, so only a body with a place for all of it comes. */
export function anyone({ stock: { options, bodyOf }, random, things, now, locked = new Set() }: Dice): Change {
  const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)]
  const before = bodyOf(now.skin ?? '')
  const worn = before.slots.filter((slot) => now.wear?.[slot])
  const dyed = Object.keys(before.colors).filter((c) => locked.has(partOf(c)) && (now.palette?.[c] || now.clothing?.[c]))
  const holds = (skin: string) => {
    const { colors, slots } = bodyOf(skin)
    return dyed.every((c) => c in colors) && (!locked.has('things') || worn.every((slot) => slots.includes(slot)))
  }
  const skin = locked.has('me') ? now.skin : (pick(options.flatMap((o) => (o.kind === 'look' && holds(o.skin) ? [o.skin] : []))) ?? now.skin)
  if (!skin) return {}
  const { colors, slots } = bodyOf(skin)
  const palette: Record<string, string> = {}
  const clothing: Record<string, Finish> = {}
  const wear: Record<string, string> = {}
  for (const [channel, own] of Object.entries(colors)) {
    if (locked.has(partOf(channel))) {
      // (undyed it has the colour of its file: on another body that is a dye)
      const color = now.palette?.[channel] ?? before.colors[channel]
      if (color && color !== own) palette[channel] = color
      const cloth = now.clothing?.[channel]
      if (cloth) clothing[channel] = cloth
      continue
    }
    const o = pick(options.filter((c) => c.kind === 'color' && c.channel === channel))
    if (o) palette[channel] = o.color as string
  }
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
      const o = pick(options.filter((t): t is Thing => t.kind === 'thing' && !!t.model && place.includes(t.slot) && slots.includes(t.slot)))
      if (o) wear[o.slot] = o.model!
    }
  return { skin, palette, clothing, wear }
}
